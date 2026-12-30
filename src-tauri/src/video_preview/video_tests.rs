use super::*;
use crate::vault_state::{VaultEntry, VaultIndex};
use crate::vault_storage::encrypt_file;
use std::{collections::HashMap, fs};
fn request(url: &str, method: &str, range: Option<&str>) -> (String, Vec<u8>) {
    request_origin(url, method, range, None)
}
fn request_origin(
    url: &str,
    method: &str,
    range: Option<&str>,
    origin: Option<&str>,
) -> (String, Vec<u8>) {
    let (host, path) = url
        .strip_prefix("http://")
        .unwrap()
        .split_once('/')
        .unwrap();
    let mut socket = TcpStream::connect(host).unwrap();
    socket.set_read_timeout(Some(VIDEO_TIMEOUT)).unwrap();
    write!(socket, "{method} /{path} HTTP/1.1\r\nHost: {host}\r\n").unwrap();
    if let Some(range) = range {
        write!(socket, "rAnGe: {range}\r\n").unwrap();
    }
    if let Some(origin) = origin {
        write!(socket, "Origin: {origin}\r\n").unwrap();
    }
    socket.write_all(b"\r\n").unwrap();
    let mut data = Vec::new();
    socket.read_to_end(&mut data).unwrap();
    let i = data.windows(4).position(|w| w == b"\r\n\r\n").unwrap() + 4;
    (
        String::from_utf8(data[..i].to_owned()).unwrap(),
        data[i..].to_owned(),
    )
}
#[test]
fn loopback_head_seek_full_and_lock() {
    let repo = std::env::temp_dir().join(Uuid::new_v4().to_string());
    fs::create_dir_all(repo.join("data")).unwrap();
    struct Cleanup(PathBuf);
    impl Drop for Cleanup {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
    let _cleanup = Cleanup(repo.clone());
    let id = Uuid::new_v4().to_string();
    let storage = Uuid::new_v4().to_string();
    let source = repo.join("sample.bin");
    let expected: Vec<u8> = (0..(17 * CHUNK_SIZE + 23))
        .map(|n| (n % 251) as u8)
        .collect();
    fs::write(&source, &expected).unwrap();
    let key = Zeroizing::new([42u8; 32]);
    let size = encrypt_file(&source, &repo.join("data").join(&storage), &key).unwrap();
    let app = Backend {
        repository: repo,
        meta: None,
        key: Some(key),
        index: Some(VaultIndex {
            entries: vec![VaultEntry {
                id: id.clone(),
                name: "sample.webm".into(),
                parent: None,
                is_dir: false,
                size,
                created_at: String::new(),
                storage_name: Some(storage),
            }],
        }),
        private_view: false,
        status: None,
        error: None,
        recovery_code: None,
        video_chunks: HashMap::new(),
        active_transfer: Default::default(),
        preview_generation: 0,
        http_tokens: HashMap::new(),
    };
    let state = Arc::new(Mutex::new(app));
    let url = start_video(id.clone(), &state, false).unwrap();
    let (headers, body) = request(&url, "HEAD", None);
    assert!(headers.starts_with("HTTP/1.1 200"));
    assert!(headers.contains("Content-Type: video/webm"));
    assert!(headers.contains(&format!("Content-Length: {size}\r\n")));
    assert!(body.is_empty());
    assert!(state.lock().unwrap().video_chunks.is_empty());
    let start = CHUNK_SIZE - 2;
    let end = CHUNK_SIZE + 3;
    let (headers, body) = request(&url, "GET", Some(&format!("bytes={start}-{end}")));
    assert!(headers.starts_with("HTTP/1.1 206"));
    assert!(headers.contains(&format!("Content-Range: bytes {start}-{end}/{size}\r\n")));
    assert_eq!(body, &expected[start..=end]);
    let (headers, body) = request(&url, "GET", Some("bytes=-13"));
    assert!(headers.starts_with("HTTP/1.1 206"));
    assert_eq!(body, &expected[expected.len() - 13..]);
    let (headers, body) = request(&url, "GET", Some(&format!("bytes={size}-")));
    assert!(headers.starts_with("HTTP/1.1 416"));
    assert!(headers.contains(&format!("Content-Range: bytes */{size}\r\n")));
    assert!(body.is_empty());
    let (headers, body) = request(&url, "GET", None);
    assert!(headers.starts_with("HTTP/1.1 200"));
    assert_eq!(body.len(), expected.len(), "full response truncated");
    assert!(body == expected, "full response differs");
    let thumbnail = start_video(id, &state, true).unwrap();
    let (headers, body) = request_origin(
        &thumbnail,
        "GET",
        Some("bytes=0-1"),
        Some("https://example.test"),
    );
    assert!(headers.starts_with("HTTP/1.1 403"));
    assert!(body.is_empty());
    let (headers, body) = request(&thumbnail, "GET", None);
    assert!(headers.starts_with("HTTP/1.1 403"));
    assert!(body.is_empty());
    for n in 0..THUMBNAIL_VIDEO_BUDGET / THUMBNAIL_VIDEO_RESPONSE {
        let start = n * THUMBNAIL_VIDEO_RESPONSE;
        let end = start + THUMBNAIL_VIDEO_RESPONSE;
        let (headers, body) = request_origin(
            &thumbnail,
            "GET",
            Some(&format!("bytes={start}-")),
            Some("tauri://localhost"),
        );
        assert!(headers.starts_with("HTTP/1.1 206"));
        assert!(headers.contains("Cache-Control: no-store"));
        assert!(headers.contains("Access-Control-Allow-Origin: tauri://localhost"));
        assert!(headers.contains(&format!(
            "Content-Range: bytes {start}-{}/{size}\r\n",
            end - 1
        )));
        assert_eq!(body, expected[start as usize..end as usize]);
    }
    let (headers, body) = request(&thumbnail, "GET", Some("bytes=0-1"));
    assert!(headers.starts_with("HTTP/1.1 403"));
    assert!(body.is_empty());
    state.lock().unwrap().locked();
    let endpoint = url
        .strip_prefix("http://")
        .unwrap()
        .split('/')
        .next()
        .unwrap();
    for _ in 0..100 {
        if TcpStream::connect(endpoint).is_err() {
            return;
        }
        std::thread::sleep(std::time::Duration::from_millis(5));
    }
    panic!("listener still open after locking");
}
