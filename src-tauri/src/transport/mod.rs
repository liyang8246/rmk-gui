pub mod ble;
pub mod tcp;
pub mod usb;

use std::collections::HashMap;
use std::sync::Arc;

use tauri::State;
use tauri::ipc::Channel;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::sync::{mpsc, Mutex, oneshot};
use uuid::Uuid;

pub enum SessionCmd {
    Send(Vec<u8>, oneshot::Sender<()>),
    Close,
}

pub struct Session {
    cmd_tx: mpsc::Sender<SessionCmd>,
    data_rx: Arc<Mutex<mpsc::Receiver<Vec<u8>>>>,
}

pub type Sessions = Mutex<HashMap<String, Session>>;

pub async fn insert_session(sessions: &State<'_, Sessions>, cmd_tx: mpsc::Sender<SessionCmd>, data_rx: mpsc::Receiver<Vec<u8>>) -> String {
    let id = Uuid::new_v4().to_string();
    sessions.lock().await.insert(id.clone(), Session { cmd_tx, data_rx: Arc::new(Mutex::new(data_rx)) });
    id
}

pub async fn spawn_tokio_io<R, W>(sessions: State<'_, Sessions>, read: R, write: W) -> String
where
    R: tokio::io::AsyncRead + Unpin + Send + 'static,
    W: tokio::io::AsyncWrite + Unpin + Send + 'static,
{
    let (cmd_tx, mut cmd_rx) = mpsc::channel::<SessionCmd>(64);
    let (data_tx, data_rx) = mpsc::channel::<Vec<u8>>(64);
    let mut reader = read;
    let mut writer = write;
    tokio::spawn(async move {
        let mut buf = [0u8; 4096];
        loop {
            tokio::select! {
                biased;
                cmd = cmd_rx.recv() => match cmd {
                    Some(SessionCmd::Send(data, ack)) => { let _ = writer.write_all(&data).await; let _ = ack.send(()); }
                    Some(SessionCmd::Close) | None => break,
                },
                result = reader.read(&mut buf) => match result {
                    Ok(0) | Err(_) => { let _ = data_tx.send(Vec::new()).await; break; }
                    Ok(n) => { if data_tx.send(buf[..n].to_vec()).await.is_err() { break; } }
                },
            }
        }
    });
    insert_session(&sessions, cmd_tx, data_rx).await
}

/// Same pump as [`spawn_tokio_io`], over the `embedded-io-async` halves the
/// `rynk` transports hand out. `write` is not guaranteed to take the whole
/// buffer, so the send loop drains it.
///
/// Not spawned here: `Read::read` returns an anonymous future whose `Send`-ness
/// a generic cannot name, and only becomes provable once the half is a concrete
/// type. [`spawn_session`] is what the transports hand this to.
pub async fn rynk_pump<R, W>(
    mut reader: R,
    mut writer: W,
    mut cmd_rx: mpsc::Receiver<SessionCmd>,
    data_tx: mpsc::Sender<Vec<u8>>,
) where
    R: rynk::io::Read,
    W: rynk::io::Write,
{
    let mut buf = [0u8; 4096];
    loop {
        tokio::select! {
            biased;
            cmd = cmd_rx.recv() => match cmd {
                Some(SessionCmd::Send(data, ack)) => {
                    let mut sent = 0;
                    while sent < data.len() {
                        match writer.write(&data[sent..]).await {
                            Ok(0) | Err(_) => break,
                            Ok(n) => sent += n,
                        }
                    }
                    let _ = ack.send(());
                }
                Some(SessionCmd::Close) | None => break,
            },
            result = reader.read(&mut buf) => match result {
                Ok(0) | Err(_) => { let _ = data_tx.send(Vec::new()).await; break; }
                Ok(n) => { if data_tx.send(buf[..n].to_vec()).await.is_err() { break; } }
            },
        }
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
    let (cmd_tx, cmd_rx) = mpsc::channel::<SessionCmd>(64);
    let (data_tx, data_rx) = mpsc::channel::<Vec<u8>>(64);
    tokio::spawn(pump(cmd_rx, data_tx));
    insert_session(&sessions, cmd_tx, data_rx).await
}

#[tauri::command]
pub async fn rynk_send(session: String, data: Vec<u8>, sessions: State<'_, Sessions>) -> Result<(), String> {
    let cmd_tx = { sessions.lock().await.get(&session).map(|s| s.cmd_tx.clone()) };
    match cmd_tx {
        Some(tx) => {
            let (ack, rx) = oneshot::channel();
            tx.send(SessionCmd::Send(data, ack)).await.map_err(|e| e.to_string())?;
            rx.await.map_err(|_| "session task died".to_string())
        }
        None => Ok(()),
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
pub async fn rynk_recv(session: String, sessions: State<'_, Sessions>) -> Result<Vec<u8>, String> {
    let data_rx = { sessions.lock().await.get(&session).map(|s| s.data_rx.clone()) };
    match data_rx {
        Some(rx) => Ok(recv_batch(&mut *rx.lock().await, false).await),
        None => Ok(Vec::new()),
    }
}

#[tauri::command]
pub async fn rynk_stream(
    session: String,
    channel: Channel<Vec<u8>>,
    count: u8,
    sessions: State<'_, Sessions>,
) -> Result<(), String> {
    let rx = sessions.lock().await.get(&session).map(|s| s.data_rx.clone());
    let Some(rx) = rx else {
        return channel.send(Vec::new()).map_err(|e| e.to_string());
    };
    let mut rx = rx.lock().await;
    for _ in 0..count {
        let data = recv_batch(&mut rx, true).await;
        let closed = data.is_empty();
        channel.send(data).map_err(|e| e.to_string())?;
        if closed {
            break;
        }
    }
    Ok(())
}

async fn close_session(s: Session) {
    let _ = s.cmd_tx.send(SessionCmd::Close).await;
}

#[tauri::command]
pub async fn rynk_close(session: String, sessions: State<'_, Sessions>) -> Result<(), String> {
    if let Some(s) = sessions.lock().await.remove(&session) {
        close_session(s).await;
    }
    Ok(())
}

#[tauri::command]
pub async fn rynk_close_all(sessions: State<'_, Sessions>) -> Result<(), String> {
    let drained: Vec<Session> = sessions.lock().await.drain().map(|(_, s)| s).collect();
    for s in drained {
        close_session(s).await;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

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
