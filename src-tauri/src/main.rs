// Prevents additional console window on Windows in release
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod transport;

use std::{
    io::Write,
    sync::atomic::{AtomicBool, Ordering},
    time::Duration,
};
use tauri::{Builder, Emitter, Listener, Manager, RunEvent, WindowEvent};
use transport::{ble, tcp, usb, Sessions};

#[tauri::command]
fn save_backup(app: tauri::AppHandle, contents: String) -> Result<String, String> {
    save_download(&app, "json", contents.as_bytes())
}

#[tauri::command]
fn save_firmware(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<String, String> {
    let Some(file) = request
        .headers()
        .get("x-rmk-filename")
        .and_then(|h| h.to_str().ok())
    else {
        return Err("Missing file name".into());
    };
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Expected firmware bytes".into());
    };
    let name = match file {
        "release.pub" | "keyboard.rmkpack" | "release.rmkkey" => file.to_owned(),
        _ => match file.split_once('.') {
            Some((role, ext @ ("state" | "bin"))) => {
                let index: u8 = role.parse().map_err(|_| "Invalid keyboard role")?;
                format!("{index}.{ext}")
            }
            _ => return Err("Invalid firmware file name".into()),
        },
    };
    save_download(&app, &name, bytes)
}

fn save_download(app: &tauri::AppHandle, suffix: &str, contents: &[u8]) -> Result<String, String> {
    let downloads = app.path().download_dir().map_err(|e| e.to_string())?;
    let name = format!("RMK-{}.{}", uuid::Uuid::new_v4(), suffix);
    let path = downloads.join(&name);
    let mut file = std::fs::File::create_new(&path).map_err(|e| e.to_string())?;
    if let Err(error) = file.write_all(contents) {
        drop(file);
        let _ = std::fs::remove_file(path);
        return Err(error.to_string());
    }
    Ok(name)
}

#[cfg(target_os = "macos")]
fn handle_macos_quit(handle: &tauri::AppHandle) {
    use objc2::{
        ffi::class_addMethod,
        runtime::{AnyObject, Imp, Sel},
        sel, MainThreadMarker,
    };
    use objc2_app_kit::{NSApplication, NSApplicationTerminateReply as Reply};

    static HANDLE: std::sync::OnceLock<tauri::AppHandle> = std::sync::OnceLock::new();
    HANDLE.get_or_init(|| handle.clone());

    // AppKit's Quit command bypasses Tauri's CloseRequested event.
    extern "C" fn quit(_: &AnyObject, _: Sel, _: &NSApplication) -> Reply {
        let Some(app) = HANDLE.get().filter(|app| connected(app)) else {
            return Reply::TerminateNow;
        };
        drain(app, |app, saved| {
            let _ = app.run_on_main_thread(move || {
                NSApplication::sharedApplication(MainThreadMarker::new().unwrap())
                    .replyToApplicationShouldTerminate(saved);
            });
        });
        Reply::TerminateLater
    }

    let app = NSApplication::sharedApplication(MainThreadMarker::new().unwrap());
    if let Some(delegate) = app.delegate() {
        let object: &AnyObject = (*delegate).as_ref();
        // SAFETY: applicationShouldTerminate: returns NSUInteger on 64-bit macOS. Never replace an existing handler.
        unsafe {
            class_addMethod(
                std::ptr::from_ref(object.class()).cast_mut(),
                sel!(applicationShouldTerminate:),
                std::mem::transmute::<extern "C" fn(&AnyObject, Sel, &NSApplication) -> Reply, Imp>(
                    quit,
                ),
                c"Q@:@".as_ptr(),
            );
        }
    }
}

fn connected(app: &tauri::AppHandle) -> bool {
    !app.state::<Sessions>()
        .try_lock()
        .is_ok_and(|s| s.is_empty())
}

fn drain(app: &tauri::AppHandle, finish: impl FnOnce(tauri::AppHandle, bool) + Send + 'static) {
    // The webview owns the command queue and the Rynk lock.
    let (done, mut closed) = tokio::sync::oneshot::channel();
    let listener = app.once("keyboard-closed", move |event| {
        let _ = done.send(event.payload() == "true");
    });
    let _ = app.emit("close-keyboard", ());
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        // A large restore can exceed one command timeout while writes keep succeeding.
        let saved = loop {
            tokio::select! {
                reply = &mut closed => break reply.unwrap_or(false),
                _ = transport::COMMAND_SENT.notified() => continue,
                _ = tokio::time::sleep(Duration::from_secs(15)) => break false,
            }
        };
        app.unlisten(listener);
        finish(app, saved);
    });
}

fn main() {
    static CLOSING: AtomicBool = AtomicBool::new(false);
    Builder::default()
        .manage(Sessions::default())
        .setup(|_app| {
            #[cfg(target_os = "macos")]
            handle_macos_quit(_app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            usb::rynk_discover_usb,
            ble::rynk_discover_ble,
            tcp::rynk_discover_tcp,
            usb::rynk_connect_usb,
            ble::rynk_connect_ble,
            tcp::rynk_connect_tcp,
            transport::rynk_send,
            transport::rynk_recv,
            transport::rynk_stream,
            transport::rynk_close,
            transport::rynk_close_all,
            save_backup,
            save_firmware,
        ])
        .build(tauri::generate_context!())
        .expect("error while running tauri application")
        .run(move |app, event| {
            match event {
                RunEvent::WindowEvent {
                    event: WindowEvent::CloseRequested { api, .. },
                    ..
                } if connected(app) => api.prevent_close(),
                RunEvent::ExitRequested {
                    api, code: None, ..
                } if connected(app) => api.prevent_exit(),
                _ => return,
            }
            if !CLOSING.swap(true, Ordering::Relaxed) {
                drain(app, |app, saved| {
                    if saved {
                        app.exit(0);
                    } else {
                        CLOSING.store(false, Ordering::Relaxed);
                    }
                });
            }
        });
}
