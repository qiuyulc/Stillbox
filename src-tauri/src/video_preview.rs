use crate::{
    preview_formats,
    vault_state::Backend,
    vault_storage::{fill_random, CHUNK_SIZE, FILE_MAGIC},
};
use base64::Engine;
use chacha20poly1305::{
    aead::{Aead, KeyInit},
    Key, XChaCha20Poly1305, XNonce,
};
use std::{
    fs::File,
    io::{self, BufReader, Read, Seek, SeekFrom, Write},
    net::{TcpListener, TcpStream},
    path::PathBuf,
    sync::{Arc, Mutex},
};
use tauri::State;
use uuid::Uuid;
use zeroize::Zeroizing;

const VIDEO_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(5);
pub(crate) type ChunkOffsets = Arc<Vec<(u64, u64, u32)>>;

pub(crate) fn video_meta(app: &Backend, id: &str) -> Option<(u64, &'static str, PathBuf)> {
    if app.key.is_none() {
        return None;
    }
    let entry = app.scoped_entry(id).filter(|entry| !entry.is_dir)?;
    let mime = preview_formats::video_mime(&entry.name)?;
    let storage = Uuid::parse_str(entry.storage_name.as_ref()?)
        .ok()?
        .to_string();
    Some((entry.size, mime, app.repository.join("data").join(storage)))
}

fn video_range(value: &str, total: u64) -> Option<(u64, u64)> {
    let (unit, range) = value.split_once('=')?;
    if !unit.eq_ignore_ascii_case("bytes") || total == 0 {
        return None;
    }
    let (a, b) = range.split_once('-')?;
    let parse = |s: &str| {
        s.bytes()
            .all(|v| v.is_ascii_digit())
            .then(|| s.parse::<u64>().ok())
            .flatten()
    };
    if a.is_empty() {
        let n = parse(b)?;
        return (n > 0).then(|| (total.saturating_sub(n), total - 1));
    }
    let start = parse(a)?;
    let end = if b.is_empty() {
        total - 1
    } else {
        parse(b)?.min(total - 1)
    };
    (start <= end).then_some((start, end))
}

fn video_offsets(file: &mut File, total: u64) -> io::Result<ChunkOffsets> {
    let invalid = || io::Error::new(io::ErrorKind::InvalidData, "invalid video storage");
    let len = file.metadata()?.len();
    let mut magic = [0; 8];
    file.read_exact(&mut magic)?;
    if &magic != FILE_MAGIC {
        return Err(invalid());
    }
    let mut chunks = Vec::new();
    let (mut position, mut plain) = (8u64, 0u64);
    let mut header = [0; 32];
    while position < len {
        file.read_exact(&mut header)?;
        let n = u32::from_le_bytes(header[..4].try_into().unwrap());
        let cipher_len = u32::from_le_bytes(header[28..].try_into().unwrap());
        if n == 0 || n as usize > CHUNK_SIZE || cipher_len != n + 16 {
            return Err(invalid());
        }
        chunks.push((position, plain, n));
        plain = plain
            .checked_add(n as u64)
            .filter(|p| *p <= total)
            .ok_or_else(invalid)?;
        position = position
            .checked_add(32 + cipher_len as u64)
            .filter(|p| *p <= len)
            .ok_or_else(invalid)?;
        file.seek(SeekFrom::Start(position))?;
    }
    if plain != total {
        return Err(invalid());
    }
    Ok(Arc::new(chunks))
}

fn video_reply(stream: &mut TcpStream, status: &str, headers: &str, size: u64) -> io::Result<()> {
    write!(stream, "HTTP/1.1 {status}\r\nConnection: close\r\nCache-Control: no-store\r\nContent-Length: {size}\r\n{headers}\r\n")
}

const THUMBNAIL_VIDEO_BUDGET: u64 = 8 * 1024 * 1024;
const THUMBNAIL_VIDEO_RESPONSE: u64 = 2 * 1024 * 1024;

fn serve_http_video(
    mut stream: TcpStream,
    state: &Arc<Mutex<Backend>>,
    id: &str,
    token: &str,
    port: u16,
    thumbnail_budget: Option<&std::sync::atomic::AtomicU64>,
) -> io::Result<()> {
    use std::io::BufRead;
    stream.set_nonblocking(false)?;
    stream.set_read_timeout(Some(VIDEO_TIMEOUT))?;
    stream.set_write_timeout(Some(VIDEO_TIMEOUT))?;
    let started = std::time::Instant::now();
    let mut head = Vec::new();
    let mut reader = BufReader::new(&stream).take(8192);
    while !head.ends_with(b"\r\n\r\n") {
        if started.elapsed() >= VIDEO_TIMEOUT || reader.read_until(b'\n', &mut head)? == 0 {
            break;
        }
    }
    let mut headers = [httparse::EMPTY_HEADER; 32];
    let mut req = httparse::Request::new(&mut headers);
    if !matches!(req.parse(&head), Ok(httparse::Status::Complete(_))) {
        return video_reply(&mut stream, "400 Bad Request", "", 0);
    }
    let method = req.method.unwrap_or_default();
    if !matches!(method, "GET" | "HEAD") {
        return video_reply(
            &mut stream,
            "405 Method Not Allowed",
            "Allow: GET, HEAD\r\n",
            0,
        );
    }
    let expected = format!("/video/{id}?token={token}");
    let host = format!("127.0.0.1:{port}");
    let request_host = req
        .headers
        .iter()
        .find(|h| h.name.eq_ignore_ascii_case("host"))
        .map(|h| h.value);
    if req.path != Some(expected.as_str()) || request_host != Some(host.as_bytes()) {
        return video_reply(&mut stream, "403 Forbidden", "", 0);
    }
    let (total, mime, path) = {
        let app = state.lock().unwrap();
        if app.http_tokens.get(token).map(String::as_str) != Some(id) {
            return video_reply(&mut stream, "403 Forbidden", "", 0);
        }
        match video_meta(&app, id) {
            Some(meta) => meta,
            None => return video_reply(&mut stream, "404 Not Found", "", 0),
        }
    };
    // Canvas can read the first frame only from Stillbox's WebView, never a wildcard site origin.
    let origin = req
        .headers
        .iter()
        .find(|h| h.name.eq_ignore_ascii_case("origin"))
        .and_then(|h| std::str::from_utf8(h.value).ok());
    let thumbnail_origin = if thumbnail_budget.is_some() {
        match origin {
            Some(
                value
                @ ("tauri://localhost" | "http://tauri.localhost" | "https://tauri.localhost"),
            ) => Some(value),
            Some(value @ "http://localhost:1420") if cfg!(debug_assertions) => Some(value),
            Some(_) => return video_reply(&mut stream, "403 Forbidden", "", 0),
            None => None,
        }
    } else {
        None
    };
    let range = req
        .headers
        .iter()
        .find(|h| h.name.eq_ignore_ascii_case("range"));
    let (start, mut end, partial) = match range {
        Some(h) => match std::str::from_utf8(h.value)
            .ok()
            .and_then(|v| video_range(v, total))
        {
            Some((a, b)) => (a, b, true),
            None => {
                return video_reply(
                    &mut stream,
                    "416 Range Not Satisfiable",
                    &format!("Content-Range: bytes */{total}\r\nAccept-Ranges: bytes\r\n"),
                    0,
                )
            }
        },
        None => (0, total.saturating_sub(1), false),
    };
    if method == "GET" && total != 0 {
        if let Some(budget) = thumbnail_budget {
            use std::sync::atomic::Ordering::Relaxed;
            let requested = end - start + 1;
            let desired = requested.min(THUMBNAIL_VIDEO_RESPONSE);
            // A thumbnail session is disposable. Never hand out a full large response for it.
            let mut remaining = budget.load(Relaxed);
            loop {
                let granted = remaining.min(desired);
                if granted == 0 || (!partial && granted != requested) {
                    return video_reply(&mut stream, "403 Forbidden", "", 0);
                }
                match budget.compare_exchange_weak(remaining, remaining - granted, Relaxed, Relaxed)
                {
                    Ok(_) => {
                        end = start + granted - 1;
                        break;
                    }
                    Err(current) => remaining = current,
                }
            }
        }
    }
    let mut response = format!(
        "Content-Type: {mime}\r\nAccept-Ranges: bytes\r\nX-Content-Type-Options: nosniff\r\n"
    );
    if let Some(origin) = thumbnail_origin {
        response.push_str(&format!(
            "Access-Control-Allow-Origin: {origin}\r\nVary: Origin\r\n"
        ));
    }
    if partial {
        response.push_str(&format!("Content-Range: bytes {start}-{end}/{total}\r\n"));
    }
    let status = if partial {
        "206 Partial Content"
    } else {
        "200 OK"
    };
    let size = if partial { end - start + 1 } else { total };
    if method == "HEAD" || size == 0 {
        return video_reply(&mut stream, status, &response, size);
    }

    let mut file = File::open(path)?;
    let cached = state.lock().unwrap().video_chunks.get(id).cloned();
    let offsets = if let Some(offsets) = cached {
        offsets
    } else {
        let offsets = video_offsets(&mut file, total)?;
        let mut app = state.lock().unwrap();
        if app.http_tokens.get(token).map(String::as_str) != Some(id) {
            return video_reply(&mut stream, "403 Forbidden", "", 0);
        }
        if app.video_chunks.len() >= 8 {
            app.video_chunks.clear();
        }
        app.video_chunks.insert(id.to_owned(), offsets.clone());
        offsets
    };
    video_reply(&mut stream, status, &response, size)?;
    let first = offsets.partition_point(|&(_, offset, n)| offset + u64::from(n) <= start);
    for &(position, offset, n) in &offsets[first..] {
        if offset > end {
            break;
        }
        file.seek(SeekFrom::Start(position))?;
        let mut header = [0u8; 32];
        file.read_exact(&mut header)?;
        let cipher_len = u32::from_le_bytes(header[28..].try_into().unwrap());
        if u32::from_le_bytes(header[..4].try_into().unwrap()) != n || cipher_len != n + 16 {
            return Err(io::Error::new(
                io::ErrorKind::InvalidData,
                "invalid video chunk",
            ));
        }
        let mut encrypted = vec![0; cipher_len as usize];
        file.read_exact(&mut encrypted)?;
        let plain = {
            let app = state.lock().unwrap();
            if app.http_tokens.get(token).map(String::as_str) != Some(id) {
                return Ok(());
            }
            let Some(key) = app.key.as_ref() else {
                return Ok(());
            };
            let cipher = XChaCha20Poly1305::new(Key::from_slice(&**key));
            Zeroizing::new(
                cipher
                    .decrypt(XNonce::from_slice(&header[4..28]), encrypted.as_ref())
                    .map_err(|_| {
                        io::Error::new(io::ErrorKind::InvalidData, "video authentication failed")
                    })?,
            )
        };
        let from = start.saturating_sub(offset) as usize;
        let to = (end.min(offset + u64::from(n) - 1) - offset + 1) as usize;
        if state
            .lock()
            .unwrap()
            .http_tokens
            .get(token)
            .map(String::as_str)
            != Some(id)
        {
            return Ok(());
        }
        stream.write_all(&plain[from..to])?;
    }
    Ok(())
}

fn start_video(
    id: String,
    shared: &Arc<Mutex<Backend>>,
    thumbnail: bool,
) -> Result<String, String> {
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let mut random = [0; 24];
    fill_random(&mut random);
    let token = base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(random);
    {
        let mut app = shared.lock().unwrap();
        if video_meta(&app, &id).is_none() {
            return Err("视频不存在或保险箱未解锁".into());
        }
        if app.http_tokens.len() >= 4 {
            return Err("请关闭其他正在预览的视频".into());
        }
        app.http_tokens.insert(token.clone(), id.clone());
    }
    let url = format!("http://127.0.0.1:{port}/video/{id}?token={token}");
    let state = Arc::downgrade(shared);
    std::thread::spawn(move || {
        use std::sync::atomic::{AtomicUsize, Ordering};
        let workers = Arc::new(AtomicUsize::new(0));
        let thumbnail_budget =
            thumbnail.then(|| Arc::new(std::sync::atomic::AtomicU64::new(THUMBNAIL_VIDEO_BUDGET)));
        let mut last = std::time::Instant::now();
        loop {
            let Some(state) = state.upgrade() else { break };
            if !state.lock().unwrap().http_tokens.contains_key(&token) {
                break;
            }
            if workers.load(Ordering::Relaxed) == 0 && last.elapsed().as_secs() >= 600 {
                state.lock().unwrap().http_tokens.remove(&token);
                break;
            }
            match listener.accept() {
                Ok((stream, _)) => {
                    last = std::time::Instant::now();
                    if workers.load(Ordering::Relaxed) >= 4 {
                        continue;
                    }
                    workers.fetch_add(1, Ordering::Relaxed);
                    let (id, token, workers, budget) = (
                        id.clone(),
                        token.clone(),
                        workers.clone(),
                        thumbnail_budget.clone(),
                    );
                    std::thread::spawn(move || {
                        let _ =
                            serve_http_video(stream, &state, &id, &token, port, budget.as_deref());
                        workers.fetch_sub(1, Ordering::Relaxed);
                    });
                }
                Err(e) if e.kind() == io::ErrorKind::WouldBlock => {
                    std::thread::sleep(std::time::Duration::from_millis(5))
                }
                Err(_) => {
                    state.lock().unwrap().http_tokens.remove(&token);
                    break;
                }
            }
        }
    });
    Ok(url)
}

#[tauri::command]
pub(crate) fn get_video_url(
    id: String,
    thumbnail: Option<bool>,
    state: State<'_, Arc<Mutex<Backend>>>,
) -> Result<String, String> {
    start_video(id, state.inner(), thumbnail.unwrap_or(false))
}

#[tauri::command]
pub(crate) fn close_video_url(url: String, state: State<'_, Arc<Mutex<Backend>>>) {
    if let Some((_, token)) = url.rsplit_once("?token=") {
        state.lock().unwrap().http_tokens.remove(token);
    }
}

#[cfg(test)]
mod video_tests;
