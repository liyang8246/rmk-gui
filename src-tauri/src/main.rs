// Prevents additional console window on Windows in release
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod transport;

use std::collections::HashMap;
use std::io::Write;

use tauri::{Builder, Manager};
use tokio::sync::Mutex;
use transport::{Session, ble, tcp, usb};

#[tauri::command]
fn save_backup(app: tauri::AppHandle, contents: String) -> Result<String, String> {
    let downloads = app.path().download_dir().map_err(|e| e.to_string())?;
    let name = format!("RMK-{}.json", uuid::Uuid::new_v4());
    let path = downloads.join(&name);
    let mut file = std::fs::File::create_new(&path).map_err(|e| e.to_string())?;
    if let Err(error) = file.write_all(contents.as_bytes()) {
        drop(file);
        let _ = std::fs::remove_file(path);
        return Err(error.to_string());
    }
    Ok(name)
}

fn main() {
    Builder::default()
        .manage(Mutex::new(HashMap::<String, Session>::new()))
        .invoke_handler(tauri::generate_handler![
            usb::rynk_discover_usb, ble::rynk_discover_ble, tcp::rynk_discover_tcp,
            usb::rynk_connect_usb, ble::rynk_connect_ble, tcp::rynk_connect_tcp,
            transport::rynk_send, transport::rynk_recv, transport::rynk_stream, transport::rynk_close,
            transport::rynk_close_all, save_backup,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
