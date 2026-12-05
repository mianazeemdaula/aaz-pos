// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
mod backup;
mod printer;
mod licensing;
pub mod thermal;

use base64::{engine::general_purpose::STANDARD, Engine as _};

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[tauri::command]
fn read_file_base64(path: String) -> Result<String, String> {
    let bytes = std::fs::read(&path).map_err(|e| format!("Failed to read file {}: {}", path, e))?;
    Ok(STANDARD.encode(&bytes))
}

#[tauri::command]
fn get_licensing_status(app_handle: tauri::AppHandle) -> Result<licensing::LicenseInfo, String> {
    licensing::check_license_status(&app_handle)
}

#[tauri::command]
fn activate_license(app_handle: tauri::AppHandle, key: String) -> Result<licensing::LicenseInfo, String> {
    licensing::activate_license_key(&app_handle, key)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_thermal_printer::init())
        .invoke_handler(tauri::generate_handler![
            greet,
            read_file_base64,
            get_licensing_status,
            activate_license,
            printer::print_receipt,
            printer::print_invoice,
            printer::print_contract,
            printer::print_raw,
            printer::list_serial_ports,
            printer::test_printer_connection,
            printer::open_cash_drawer,
            printer::print_thermal_invoice,
            printer::preview_thermal_invoice,
            printer::print_thermal_test_slip,
            printer::open_thermal_cash_drawer,
            backup::pick_backup_dir,
            backup::validate_backup_dir,
            backup::save_backup,
            backup::latest_local_backup
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
