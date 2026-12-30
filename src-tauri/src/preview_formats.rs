use crate::messages::Message;
use crate::vault_state::{Backend, PreviewResult};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use serde::Deserialize;
use std::{collections::HashMap, path::Path, sync::OnceLock};
use zeroize::Zeroizing;

#[derive(Deserialize)]
struct Formats {
    max_in_memory_bytes: u64,
    pdf_max_bytes: u64,
    text: Vec<String>,
    images: HashMap<String, String>,
    videos: HashMap<String, String>,
}

fn formats() -> &'static Formats {
    static FORMATS: OnceLock<Formats> = OnceLock::new();
    FORMATS.get_or_init(|| serde_json::from_str(include_str!("../../src/lib/preview-formats.json"))
        .expect("invalid bundled list of preview formats"))
}

fn extension(name: &str) -> String {
    Path::new(name).extension().and_then(|ext| ext.to_str()).unwrap_or("").to_ascii_lowercase()
}

pub(super) fn video_mime(name: &str) -> Option<&'static str> {
    formats().videos.get(&extension(name)).map(String::as_str)
}

pub(super) fn preview(app: &Backend, id: &str) -> Result<PreviewResult, Message> {
    let entry = app.scoped_entry(id).ok_or(Message::EntryNotFound)?;
    let result = |kind: &str, content: String| PreviewResult { kind: kind.into(), content, name: entry.name.clone(), message: None };
    let notice = |message| PreviewResult { message: Some(message), ..result("message", String::new()) };
    if entry.is_dir { return Ok(result("folder", String::new())); }

    let ext = extension(&entry.name);
    let formats = formats();
    if formats.videos.contains_key(&ext) { return Ok(result("video", String::new())); }
    if ext == "pdf" && cfg!(target_os = "macos") {
        return if entry.size <= formats.pdf_max_bytes {
            Ok(result("pdf", String::new()))
        } else {
            Ok(notice(Message::PreviewTooLarge))
        };
    }
    let mime = formats.images.get(&ext);
    if mime.is_none() && !formats.text.contains(&ext) {
        return Ok(notice(Message::PreviewUnsupported));
    }
    if entry.size > formats.max_in_memory_bytes {
        return Ok(notice(Message::PreviewTooLarge));
    }

    let bytes = read_bytes(app, entry)?;
    Ok(match mime {
        Some(mime) => result("image", format!("data:{mime};base64,{}", BASE64.encode(bytes.as_slice()))),
        None => result("text", String::from_utf8_lossy(&bytes).into_owned()),
    })
}

#[cfg(target_os = "macos")]
pub(crate) fn read_pdf(app: &Backend, id: &str) -> Result<Zeroizing<Vec<u8>>, Message> {
    let entry = app.scoped_entry(id).filter(|entry| !entry.is_dir && extension(&entry.name) == "pdf")
        .ok_or(Message::EntryNotFound)?;
    if entry.size > formats().pdf_max_bytes {
        return Err(Message::PreviewTooLarge);
    }
    read_bytes(app, entry)
}

fn read_bytes(app: &Backend, entry: &crate::vault_state::VaultEntry) -> Result<Zeroizing<Vec<u8>>, Message> {
    let key = app.key.as_ref().ok_or(Message::VaultNotUnlocked)?;
    let storage = entry.storage_name.as_ref().ok_or(Message::StorageMissing)?;
    let mut bytes = Zeroizing::new(Vec::new());
    // The authenticated reader treats actual truncation as a verification error.
    super::file_operations::read_verified_chunks(&app.repository.join("data").join(storage), key, entry.size, |chunk| {
        bytes.extend_from_slice(chunk);
        Ok(())
    })?;
    Ok(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{vault_state::{VaultEntry, VaultIndex}, vault_storage::encrypt_file};
    use std::fs;

    #[test]
    fn unsupported_and_oversized_previews_never_read_the_blob() {
        let temp = tempfile::tempdir().unwrap();
        let make = |id: &str, name: &str, size| VaultEntry {
            id: id.into(), name: name.into(), parent: None, size, is_dir: false,
            created_at: String::new(), storage_name: None,
        };
        let mut app = Backend {
            repository: temp.path().into(), meta: None, key: Some(Zeroizing::new([72u8; 32])),
            index: Some(VaultIndex { entries: vec![
                make("dmg", "Installer.dmg", 557_100_000),
                make("large", "Large.PNG", formats().max_in_memory_bytes + 1),
                make("movie", "Movie.MP4", 557_100_000),
                make("image", "sample.png@1192w.AvIf", 5),
            ] }),
            private_view: false, status: None, error: None, recovery_code: None,
            active_transfer: Default::default(),
            video_chunks: HashMap::new(), http_tokens: HashMap::new(), preview_generation: 0,
        };
        assert_eq!(preview(&app, "dmg").unwrap().message, Some(Message::PreviewUnsupported));
        assert_eq!(preview(&app, "large").unwrap().message, Some(Message::PreviewTooLarge));
        assert_eq!(preview(&app, "movie").unwrap().kind, "video");

        fs::create_dir(temp.path().join("data")).unwrap();
        let fixture = temp.path().join("fixture");
        fs::write(&fixture, b"test!").unwrap();
        let blob = temp.path().join("data").join("opaque");
        encrypt_file(&fixture, &blob, app.key.as_ref().unwrap()).unwrap();
        app.index.as_mut().unwrap().entries[3].storage_name = Some("opaque".into());
        assert!(preview(&app, "image").unwrap().content.starts_with("data:image/avif;base64,"));
        let mut data = fs::read(&blob).unwrap();
        data.pop();
        fs::write(blob, data).unwrap();
        assert!(preview(&app, "image").is_err());
    }
}
