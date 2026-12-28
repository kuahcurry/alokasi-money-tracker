use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, State, WebviewWindow, WindowEvent,
};

struct DesktopPrefsState {
    minimize_to_tray: AtomicBool,
}

#[tauri::command]
fn set_custom_titlebar(window: WebviewWindow, enabled: bool) {
    let _ = window.set_decorations(!enabled);
}

#[tauri::command]
fn set_minimize_to_tray(state: State<'_, DesktopPrefsState>, enabled: bool) {
    state.minimize_to_tray.store(enabled, Ordering::Relaxed);
}

#[tauri::command]
fn set_always_on_top(window: WebviewWindow, enabled: bool) {
    let _ = window.set_always_on_top(enabled);
}

#[tauri::command]
fn window_minimize(window: WebviewWindow) {
    let _ = window.minimize();
}

#[tauri::command]
fn window_toggle_maximize(window: WebviewWindow) {
    if window.is_maximized().unwrap_or(false) {
        let _ = window.unmaximize();
    } else {
        let _ = window.maximize();
    }
}

#[tauri::command]
fn window_close(window: WebviewWindow, state: State<'_, DesktopPrefsState>, app: AppHandle) {
    if state.minimize_to_tray.load(Ordering::Relaxed) {
        let _ = window.hide();
    } else {
        app.exit(0);
    }
}

#[tauri::command]
fn window_start_dragging(window: WebviewWindow) {
    let _ = window.start_dragging();
}

#[tauri::command]
fn app_quit(app: AppHandle) {
    app.exit(0);
}

fn is_allowed_github_exe_url(raw: &str) -> bool {
    let lower = raw.trim().to_ascii_lowercase();
    if !lower.ends_with(".exe") {
        return false;
    }
    lower.starts_with("https://github.com/")
        || lower.starts_with("https://objects.githubusercontent.com/")
        || lower.starts_with("https://release-assets.githubusercontent.com/")
}

#[tauri::command]
async fn download_and_install_windows_update(url: String, app: AppHandle) -> Result<(), String> {
    if !is_allowed_github_exe_url(&url) {
        return Err("Update URL must be an HTTPS .exe on GitHub".to_string());
    }

    let clean_url = url.trim().to_string();
    let installer_path = tauri::async_runtime::spawn_blocking(move || -> Result<std::path::PathBuf, String> {
        let dest = std::env::temp_dir().join("Alokasi-setup-update.exe");
        let _ = std::fs::remove_file(&dest);

        let mut cmd = std::process::Command::new("curl.exe");
        cmd.args(["-L", "--fail", "--silent", "--show-error", "-o"])
            .arg(&dest)
            .arg(&clean_url);

        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x08000000);
        }

        let output = cmd
            .output()
            .map_err(|e| format!("Failed to start updater download: {e}"))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("Download failed: {}", stderr.trim()));
        }

        let meta = std::fs::metadata(&dest)
            .map_err(|e| format!("Downloaded installer not found: {e}"))?;
        if meta.len() < 100_000 {
            let _ = std::fs::remove_file(&dest);
            return Err("Downloaded installer file is incomplete".to_string());
        }

        Ok(dest)
    })
    .await
    .map_err(|e| format!("Updater task failed: {e}"))??;

    std::process::Command::new(&installer_path)
        .spawn()
        .map_err(|e| format!("Failed to launch installer: {e}"))?;

    app.exit(0);
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(DesktopPrefsState {
            minimize_to_tray: AtomicBool::new(true),
        })
        .setup(|app| {
            let show_item = MenuItem::with_id(app, "show", "Open Alokasi", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit Alokasi", true, None::<&str>)?;
            let tray_menu = Menu::with_items(app, &[&show_item, &quit_item])?;

            if let Some(icon) = app.default_window_icon().cloned() {
                let _tray = TrayIconBuilder::with_id("alokasi-tray")
                    .icon(icon)
                    .tooltip("Alokasi — by KuahCurry")
                    .menu(&tray_menu)
                    .show_menu_on_left_click(false)
                    .on_menu_event(|app, event| match event.id().as_ref() {
                        "show" => {
                            if let Some(window) = app.get_webview_window("main") {
                                let _ = window.unminimize();
                                let _ = window.show();
                                let _ = window.set_focus();
                            }
                        }
                        "quit" => {
                            app.exit(0);
                        }
                        _ => {}
                    })
                    .on_tray_icon_event(|tray, event| {
                        if let TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        } = event
                        {
                            let app = tray.app_handle();
                            if let Some(window) = app.get_webview_window("main") {
                                let _ = window.unminimize();
                                let _ = window.show();
                                let _ = window.set_focus();
                            }
                        }
                    })
                    .build(app)?;
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let should_hide = window
                    .state::<DesktopPrefsState>()
                    .minimize_to_tray
                    .load(Ordering::Relaxed);
                if should_hide {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            set_custom_titlebar,
            set_minimize_to_tray,
            set_always_on_top,
            window_minimize,
            window_toggle_maximize,
            window_close,
            window_start_dragging,
            app_quit,
            download_and_install_windows_update
        ])
        .run(tauri::generate_context!())
        .expect("error while running Alokasi desktop application");
}
