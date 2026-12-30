use crate::messages::Message;
use crate::vault_state::Backend;
use serde::Serialize;
use std::sync::{Arc, Mutex};
use tauri::State;

#[derive(Debug, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub(crate) enum PdfPageResult {
    Page { pages: u32, image: String },
    PasswordRequired,
    WrongPassword,
}

#[tauri::command]
pub(crate) async fn preview_pdf_page(
    id: String,
    page: u32,
    pixels: u32,
    password: Option<String>,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<PdfPageResult, Message> {
    #[cfg(target_os = "macos")]
    {
        let state = state.inner().clone();
        let password = password.map(zeroize::Zeroizing::new);
        tauri::async_runtime::spawn_blocking(move || {
            // One raster job at a time; a pending page must not block vault locking.
            static RENDER: Mutex<()> = Mutex::new(());
            let _job = RENDER
                .try_lock()
                .map_err(|_| Message::PdfBusy)?;
            let (bytes, generation) = {
                let app = state.lock().map_err(|_| Message::VaultUnavailable)?;
                (
                    crate::preview_formats::read_pdf(&app, &id)?,
                    app.preview_generation,
                )
            };
            let result = mac::render(
                &bytes,
                password.as_ref().map(|value| value.as_str()),
                page,
                pixels,
            )?;
            let app = state.lock().map_err(|_| Message::VaultUnavailable)?;
            if app.preview_generation != generation || app.scoped_entry(&id).is_none() {
                return Err(Message::PdfClosed);
            }
            Ok(result)
        })
        .await
        .map_err(|_| Message::PdfFailed)?
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (id, page, pixels, password, state);
        Err(Message::PreviewUnavailable)
    }
}

#[cfg(target_os = "macos")]
mod mac {
    use crate::messages::Message;
    use super::PdfPageResult;
    use base64::{engine::general_purpose::STANDARD as BASE64, Engine};

    extern "C" {
        fn stillbox_pdf_page(
            input: *const u8,
            len: usize,
            password: *const u8,
            password_len: usize,
            page: u32,
            pixels: u32,
            pages: *mut u32,
            output: *mut *mut u8,
            len_out: *mut usize,
        ) -> i32;
        fn stillbox_pdf_free(bytes: *mut u8, length: usize);
    }

    struct Image(*mut u8, usize);
    impl Drop for Image {
        fn drop(&mut self) {
            // The native function owns the allocation until it transfers it here.
            unsafe { stillbox_pdf_free(self.0, self.1) }
        }
    }

    pub(super) fn render(
        input: &[u8],
        password: Option<&str>,
        page: u32,
        pixels: u32,
    ) -> Result<PdfPageResult, Message> {
        let phrase = password.map_or((std::ptr::null(), 0), |value| (value.as_ptr(), value.len()));
        let mut pages = 0;
        let mut image = Image(std::ptr::null_mut(), 0);
        // Borrow input and password only for this synchronous call. No pixel buffer
        // crosses the boundary until the native code has allocated and filled it.
        let status = unsafe {
            stillbox_pdf_page(
                input.as_ptr(),
                input.len(),
                phrase.0,
                phrase.1,
                page,
                pixels.clamp(320, 2400),
                &mut pages,
                &mut image.0,
                &mut image.1,
            )
        };
        match status {
            0 if !image.0.is_null() && image.1 > 0 => {
                let raw = unsafe { std::slice::from_raw_parts(image.0, image.1) };
                Ok(PdfPageResult::Page {
                    pages,
                    image: format!("data:image/png;base64,{}", BASE64.encode(raw)),
                })
            }
            1 => Ok(PdfPageResult::PasswordRequired),
            2 => Ok(PdfPageResult::WrongPassword),
            _ => Err(Message::PdfFailed),
        }
    }
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::{mac, PdfPageResult};

    fn fixture() -> Vec<u8> {
        let objects = [
            "<< /Type /Catalog /Pages 2 0 R >>",
            "<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>",
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 320 180] /Contents 5 0 R >>",
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 180 320] /Contents 5 0 R >>",
            "<< /Length 20 >>\nstream\n0 0 60 60 re f\n     \nendstream",
        ];
        let mut pdf = String::from("%PDF-1.4\n");
        let mut offsets = Vec::new();
        for (i, object) in objects.iter().enumerate() {
            offsets.push(pdf.len());
            pdf.push_str(&format!("{} 0 obj\n{}\nendobj\n", i + 1, object));
        }
        let xref = pdf.len();
        pdf.push_str("xref\n0 6\n0000000000 65535 f \n");
        for offset in offsets {
            pdf.push_str(&format!("{offset:010} 00000 n \n"));
        }
        pdf.push_str(&format!(
            "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n"
        ));
        pdf.into_bytes()
    }

    #[test]
    fn renders_pages_as_in_memory_images_and_rejects_invalid_pages() {
        let bytes = fixture();
        for page in 0..2 {
            let PdfPageResult::Page { pages, image } =
                mac::render(&bytes, None, page, 1200).unwrap()
            else {
                panic!("unexpected PDF password prompt")
            };
            assert_eq!(pages, 2);
            assert!(image.starts_with("data:image/png;base64,iVBOR"));
        }
        assert!(mac::render(&bytes, None, 2, 1200).is_err());
        assert!(mac::render(b"malformed pdf", None, 0, 1200).is_err());
    }
}
