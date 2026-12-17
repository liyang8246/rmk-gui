use embedded_io_adapters::tokio_1::FromTokio;
use serde::Serialize;
use tauri::State;

use super::{Sessions, rynk_pump, spawn_session};

#[derive(Serialize)]
pub struct TcpDeviceInfo {
    pub addr: String,
    pub name: String,
}

#[tauri::command]
pub async fn rynk_discover_tcp() -> Vec<TcpDeviceInfo> {
    #[cfg(debug_assertions)]
    {
        use std::time::Duration;
        const QEMU_ADDR: &str = "127.0.0.1:7965";
        match tokio::time::timeout(Duration::from_millis(300), tokio::net::TcpStream::connect(QEMU_ADDR)).await {
            Ok(Ok(_)) => vec![TcpDeviceInfo { addr: QEMU_ADDR.into(), name: "QEMU".into() }],
            _ => vec![],
        }
    }
    #[cfg(not(debug_assertions))]
    { vec![] }
}

#[tauri::command]
pub async fn rynk_connect_tcp(addr: String, sessions: State<'_, Sessions>) -> Result<String, String> {
    let stream = tokio::net::TcpStream::connect(&addr).await.map_err(|e| e.to_string())?;
    let (read, write) = tokio::io::split(stream);
    Ok(spawn_session(sessions, |cmd_rx, data_tx| {
        rynk_pump(FromTokio::new(read), FromTokio::new(write), cmd_rx, data_tx)
    }).await)
}
