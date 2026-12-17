// The whole app is the web UI in ../src. Rust only hosts it and provides
// the native "Save as" dialog and file writing.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .run(tauri::generate_context!())
        .expect("error while running WaterMaker");
}
