pub mod ble;
pub mod tcp;
pub mod usb;

use std::collections::HashMap;
use std::sync::Arc;

use tauri::State;
use tauri::ipc::{Channel, InvokeBody, InvokeResponseBody, Request, Response};
use tokio::sync::{mpsc, Mutex, oneshot};
use uuid::Uuid;

pub struct SessionCmd(Vec<u8>, oneshot::Sender<()>);

pub struct Session {
    cmd_tx: mpsc::Sender<SessionCmd>,
    data_rx: Arc<Mutex<mpsc::Receiver<Vec<u8>>>>,
    pump: tokio::task::JoinHandle<()>,
}

impl Session {
    async fn close(self) {
        // A close queued behind a stalled write can never release the device.
        self.pump.abort();
        let _ = self.pump.await;
    }
}

pub static COMMAND_SENT: tokio::sync::Notify = tokio::sync::Notify::const_new();

pub type Sessions = Mutex<HashMap<String, Session>>;

pub async fn rynk_pump<R, W>(
    mut reader: R,
    mut writer: W,
    mut cmd_rx: mpsc::Receiver<SessionCmd>,
    data_tx: mpsc::Sender<Vec<u8>>,
) where
    R: rynk::io::Read,
    W: rynk::io::Write,
{
    // A slow write or a full UI queue must not stall the other direction.
    let send = async {
        while let Some(SessionCmd(data, ack)) = cmd_rx.recv().await {
            let mut rest = data.as_slice();
            while !rest.is_empty() {
                match writer.write(rest).await {
                    Ok(0) | Err(_) => return,
                    Ok(n) => rest = &rest[n..],
                }
            }
            // The parked topic reader also sends single-byte sync delimiters.
            if data.len() > 1 {
                COMMAND_SENT.notify_waiters();
            }
            let _ = ack.send(());
        }
    };
    let receive = async {
        let mut buf = [0u8; 4096];
        while let Ok(n @ 1..) = reader.read(&mut buf).await {
            if data_tx.send(buf[..n].to_vec()).await.is_err() {
                return;
            }
        }
    };
    tokio::select! {
        _ = send => {}
        _ = receive => {}
    }
}

/// Registers a session around a pump built at the caller's concrete types.
pub async fn spawn_session<F>(
    sessions: State<'_, Sessions>,
    pump: impl FnOnce(mpsc::Receiver<SessionCmd>, mpsc::Sender<Vec<u8>>) -> F,
) -> String
where
    F: std::future::Future<Output = ()> + Send + 'static,
{
    let (cmd_tx, cmd_rx) = mpsc::channel::<SessionCmd>(16);
    let (data_tx, data_rx) = mpsc::channel::<Vec<u8>>(16);
    let id = Uuid::new_v4().to_string();
    let session = Session {
        cmd_tx,
        data_rx: Arc::new(Mutex::new(data_rx)),
        pump: tokio::spawn(pump(cmd_rx, data_tx)),
    };
    sessions.lock().await.insert(id.clone(), session);
    id
}

#[tauri::command]
pub async fn rynk_send(request: Request<'_>, sessions: State<'_, Sessions>) -> Result<(), String> {
    let (session, data) = match request.body() {
        InvokeBody::Raw(bytes) => {
            let id = request
                .headers()
                .get("x-rynk-session")
                .and_then(|v| v.to_str().ok())
                .ok_or_else(|| "missing x-rynk-session header".to_string())?;
            (id.to_owned(), bytes.clone())
        }
        InvokeBody::Json(value) => {
            let id = value
                .get("session")
                .and_then(|v| v.as_str())
                .ok_or_else(|| "missing session".to_string())?;
            let bytes = value
                .get("data")
                .and_then(|v| v.as_array())
                .ok_or_else(|| "missing data".to_string())?
                .iter()
                .map(|b| b.as_u64().and_then(|n| u8::try_from(n).ok()))
                .collect::<Option<Vec<u8>>>()
                .ok_or_else(|| "invalid byte in data".to_string())?;
            (id.to_owned(), bytes)
        }
    };
    let cmd_tx = { sessions.lock().await.get(&session).map(|s| s.cmd_tx.clone()) };
    match cmd_tx {
        Some(tx) => {
            let (ack, rx) = oneshot::channel();
            tx.send(SessionCmd(data, ack)).await.map_err(|e| e.to_string())?;
            rx.await.map_err(|_| "transport closed before send completed".to_string())
        }
        None => Err("transport session is closed".into()),
    }
}

async fn recv_batch(rx: &mut mpsc::Receiver<Vec<u8>>, framed: bool) -> Vec<u8> {
    let mut data = rx.recv().await.unwrap_or_default();
    // The WASM deframer needs a zero delimiter. Keep incomplete COBS fragments off the IPC bridge.
    let mut ready = !framed || data.contains(&0);
    while !data.is_empty() && data.len() < 4096 {
        let next = if ready { rx.try_recv().ok() } else { rx.recv().await };
        let Some(chunk) = next else { break };
        if chunk.is_empty() {
            break;
        }
        ready |= chunk.contains(&0);
        data.extend_from_slice(&chunk);
    }
    data
}

#[tauri::command]
pub async fn rynk_recv(session: String, sessions: State<'_, Sessions>) -> Result<Response, String> {
    let data_rx = { sessions.lock().await.get(&session).map(|s| s.data_rx.clone()) };
    match data_rx {
        Some(rx) => Ok(Response::new(recv_batch(&mut *rx.lock().await, false).await)),
        None => Ok(Response::new(Vec::new())),
    }
}

#[tauri::command]
pub async fn rynk_stream(
    session: String,
    channel: Channel<InvokeResponseBody>,
    count: u8,
    sessions: State<'_, Sessions>,
) -> Result<(), String> {
    let rx = sessions.lock().await.get(&session).map(|s| s.data_rx.clone());
    let Some(rx) = rx else {
        return channel.send(InvokeResponseBody::Raw(Vec::new())).map_err(|e| e.to_string());
    };
    let mut rx = rx.lock().await;
    for _ in 0..count {
        let data = recv_batch(&mut rx, true).await;
        let closed = data.is_empty();
        channel.send(InvokeResponseBody::Raw(data)).map_err(|e| e.to_string())?;
        if closed {
            break;
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn rynk_close(session: String, sessions: State<'_, Sessions>) -> Result<(), String> {
    let removed = sessions.lock().await.remove(&session);
    if let Some(s) = removed {
        s.close().await;
    }
    Ok(())
}

#[tauri::command]
pub async fn rynk_close_all(sessions: State<'_, Sessions>) -> Result<(), String> {
    let drained: Vec<Session> = sessions.lock().await.drain().map(|(_, s)| s).collect();
    for s in drained {
        s.close().await;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use embedded_io_adapters::tokio_1::FromTokio;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    #[tokio::test]
    async fn closing_releases_a_stalled_write() {
        let (app, mut peer) = tokio::io::duplex(1);
        let (read, write) = tokio::io::split(app);
        let (tx, commands) = mpsc::channel(2);
        let (data, rx) = mpsc::channel(1);
        let (ack, sent) = oneshot::channel();
        tx.send(SessionCmd(vec![1, 2, 3], ack)).await.unwrap();
        let pump = tokio::spawn(rynk_pump(FromTokio::new(read), FromTokio::new(write), commands, data));
        assert_eq!(peer.read_u8().await.unwrap(), 1);
        let session = Session { cmd_tx: tx, data_rx: Arc::new(Mutex::new(rx)), pump };
        tokio::time::timeout(std::time::Duration::from_secs(1), async {
            session.close().await;
            assert!(sent.await.is_err());
        })
        .await
        .expect("writer still holds the link");
    }

    #[tokio::test]
    async fn receives_while_a_partial_write_is_pending() {
        let (app, mut peer) = tokio::io::duplex(1);
        let (read, write) = tokio::io::split(app);
        let (tx, commands) = mpsc::channel(2);
        let (data, mut rx) = mpsc::channel(1);
        let (ack, mut sent) = oneshot::channel();
        tx.send(SessionCmd(vec![1, 2, 3], ack)).await.unwrap();
        let pump = rynk_pump(FromTokio::new(read), FromTokio::new(write), commands, data);
        let check = async {
            assert_eq!(peer.read_u8().await.unwrap(), 1);
            peer.write_all(&[9]).await.unwrap();
            assert_eq!(rx.recv().await.unwrap(), [9]);
            assert_eq!(sent.try_recv(), Err(oneshot::error::TryRecvError::Empty));
            let mut frame = [0; 2];
            peer.read_exact(&mut frame).await.unwrap();
            assert_eq!(frame, [2, 3]);
            sent.await.unwrap();
            drop(tx);
        };
        tokio::time::timeout(std::time::Duration::from_secs(1), async {
            tokio::join!(pump, check);
        })
        .await
        .expect("read stalled behind an unfinished write");
    }

    #[tokio::test]
    async fn sends_while_the_receive_queue_is_full() {
        let (app, mut peer) = tokio::io::duplex(1);
        let (read, write) = tokio::io::split(app);
        let (tx, commands) = mpsc::channel(2);
        let (data, mut rx) = mpsc::channel(1);
        data.send(vec![1]).await.unwrap();
        peer.write_all(&[2]).await.unwrap();
        let pump = rynk_pump(FromTokio::new(read), FromTokio::new(write), commands, data);
        let check = async {
            // The second byte fits only after the first has left the transport.
            peer.write_all(&[3]).await.unwrap();
            let (ack, sent) = oneshot::channel();
            tx.send(SessionCmd(vec![4], ack)).await.unwrap();
            sent.await.unwrap();
            assert_eq!(peer.read_u8().await.unwrap(), 4);
            for byte in [1, 2, 3] {
                assert_eq!(rx.recv().await.unwrap(), [byte]);
            }
            drop(tx);
        };
        tokio::time::timeout(std::time::Duration::from_secs(1), async {
            tokio::join!(pump, check);
        })
        .await
        .expect("send stalled behind a full receive queue");
    }

    #[tokio::test]
    async fn a_failed_write_is_not_acknowledged() {
        let (app, peer) = tokio::io::duplex(1);
        let (tx, commands) = mpsc::channel(1);
        let (data, mut rx) = mpsc::channel(1);
        let (ack, sent) = oneshot::channel();
        tx.send(SessionCmd(vec![1], ack)).await.unwrap();
        drop(tx);
        drop(peer);
        let (input, _sender) = tokio::io::duplex(1);
        rynk_pump(FromTokio::new(input), FromTokio::new(app), commands, data).await;
        assert!(sent.await.is_err());
        assert!(recv_batch(&mut rx, true).await.is_empty());
    }

    #[tokio::test]
    async fn drains_received_bytes_before_reporting_disconnect() {
        let (app, mut peer) = tokio::io::duplex(8);
        let (read, write) = tokio::io::split(app);
        let (_tx, commands) = mpsc::channel(1);
        let (data, mut rx) = mpsc::channel(1);
        peer.write_all(&[2, 9, 0]).await.unwrap();
        peer.shutdown().await.unwrap();
        let pump = rynk_pump(FromTokio::new(read), FromTokio::new(write), commands, data);
        let check = async {
            assert_eq!(recv_batch(&mut rx, true).await, [2, 9, 0]);
            assert!(recv_batch(&mut rx, true).await.is_empty());
        };
        tokio::join!(pump, check);
    }

    #[tokio::test]
    async fn combines_queued_packets_in_order_before_eof() {
        let (tx, mut rx) = mpsc::channel(4);
        tx.send(vec![2, 1]).await.unwrap();
        tx.send(vec![0, 2, 2, 0]).await.unwrap();
        tx.send(Vec::new()).await.unwrap();
        drop(tx);
        assert_eq!(recv_batch(&mut rx, true).await, [2, 1, 0, 2, 2, 0]);
        assert!(recv_batch(&mut rx, true).await.is_empty());
    }

    #[tokio::test]
    async fn returns_available_bytes_without_waiting_for_another_packet() {
        let (tx, mut rx) = mpsc::channel(2);
        tx.send(vec![1; 4096]).await.unwrap();
        tx.send(vec![2]).await.unwrap();
        assert_eq!(recv_batch(&mut rx, true).await, vec![1; 4096]);
        assert_eq!(recv_batch(&mut rx, false).await, [2]);
    }

    #[tokio::test]
    async fn collects_delayed_cobs_fragments_until_a_complete_reply() {
        let (tx, mut rx) = mpsc::channel(2);
        tx.send(vec![4, 2]).await.unwrap();
        let mut reply = Box::pin(recv_batch(&mut rx, true));
        tokio::select! {
            biased;
            bytes = &mut reply => panic!("partial reply crossed IPC: {bytes:?}"),
            _ = tokio::task::yield_now() => {}
        }
        tx.send(vec![3, 4, 0]).await.unwrap();
        assert_eq!(reply.await, [4, 2, 3, 4, 0]);
    }

    #[tokio::test]
    async fn keeps_truncated_bytes_at_eof_and_releases_complete_frames_immediately() {
        let (tx, mut rx) = mpsc::channel(2);
        tx.send(vec![2, 9, 0, 5]).await.unwrap();
        assert_eq!(recv_batch(&mut rx, true).await, [2, 9, 0, 5]);
        tx.send(vec![7, 6]).await.unwrap();
        drop(tx);
        assert_eq!(recv_batch(&mut rx, true).await, [7, 6]);
        assert!(recv_batch(&mut rx, true).await.is_empty());
    }
}
