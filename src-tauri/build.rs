fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        // Tauri embeds this plist in the unbundled development executable.
        println!("cargo:rerun-if-changed=Info.plist");
    }
    #[cfg(target_os = "macos")]
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rerun-if-changed=native/pdf_preview.m");
        println!("cargo:rerun-if-changed=native/photo_thumbnail.m");
        cc::Build::new().file("native/photo_thumbnail.m").flag("-fobjc-arc").compile("stillbox_photo_thumbnail");
        println!("cargo:rustc-link-lib=framework=ImageIO");
        println!("cargo:rustc-link-lib=framework=CoreGraphics");
        cc::Build::new().file("native/pdf_preview.m").flag("-fobjc-arc").compile("stillbox_pdf_preview");
        println!("cargo:rustc-link-lib=framework=PDFKit");
        println!("cargo:rustc-link-lib=framework=AppKit");
    }
    tauri_build::build()
}
