// Fenêtre native de bureau (Windows) : l'éditeur web tourne dans WebView2, sans navigateur.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("erreur au lancement d'AfriMotion");
}
