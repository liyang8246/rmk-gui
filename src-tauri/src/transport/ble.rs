use std::time::Duration;

use rynk::RynkDevice;
use rynk_ble::BleDevice;
use serde::Serialize;
use tauri::State;

use super::{Sessions, rynk_pump, spawn_session};

#[derive(Serialize)]
pub struct BleDeviceInfo {
    pub id: String,
    pub name: Option<String>,
}

const DISCOVER_TIMEOUT: Duration = Duration::from_secs(3);

async fn connected_devices() -> Result<Vec<BleDevice>, String> {
    // An adapter can be switched off between listing a device and opening its row.
    match tokio::time::timeout(DISCOVER_TIMEOUT, BleDevice::discover()).await {
        Ok(result) => result.map_err(|e| e.to_string()),
        Err(_) => Err("Bluetooth adapter unavailable".into()),
    }
}

#[tauri::command]
pub async fn rynk_discover_ble() -> Result<Vec<BleDeviceInfo>, String> {
    Ok(connected_devices()
        .await?
        .into_iter()
        .map(|d| BleDeviceInfo {
            id: format!("{:?}", d.id()),
            name: d.name,
        })
        .collect())
}

#[tauri::command]
pub async fn rynk_connect_ble(id: String, sessions: State<'_, Sessions>) -> Result<String, String> {
    let device = connected_devices()
        .await?
        .into_iter()
        .find(|d| format!("{:?}", d.id()) == id)
        .ok_or_else(|| "keyboard is no longer connected".to_string())?;
    let (read, write) = device.open().await.map_err(|e| e.to_string())?;
    Ok(spawn_session(sessions, |cmd_rx, data_tx| rynk_pump(read, write, cmd_rx, data_tx)).await)
}
