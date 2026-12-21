fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        // Tauri embeds this plist in the unbundled development executable.
        println!("cargo:rerun-if-changed=Info.plist");
    }
    tauri_build::build()
}
