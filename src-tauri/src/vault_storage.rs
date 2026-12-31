use crate::messages::Message;
use crate::vault_state::{VaultIndex, VaultMeta};
use chacha20poly1305::{
    aead::{Aead, KeyInit},
    Key, XChaCha20Poly1305, XNonce,
};
use rand::{rngs::OsRng, RngCore};
use std::{
    fs::{self, File, OpenOptions},
    io::{self, BufReader, BufWriter, Read, Write},
    path::Path,
};
use uuid::Uuid;
use zeroize::{Zeroize, Zeroizing};

pub(crate) const CHUNK_SIZE: usize = 1024 * 1024;
pub(crate) const FILE_MAGIC: &[u8; 8] = b"SVLT1\0\0\0";
pub(crate) const INDEX_MAGIC: &[u8; 8] = b"SVIX1\0\0\0";

pub(crate) fn fill_random(buffer: &mut [u8]) {
    let mut rng = OsRng;
    rng.fill_bytes(buffer);
}

pub(crate) fn lock_metadata(repo: &Path) -> Result<File, Message> {
    // Lock a stable sidecar, not the file inode which gets replaced on commit.
    let mut options = OpenOptions::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.custom_flags(rustix::fs::OFlags::NOFOLLOW.bits() as i32);
    }
    let guard = options
        .create(true)
        .read(true)
        .write(true)
        .truncate(false)
        .open(repo.join(".vault-meta.lock"))
        .map_err(Message::system)?;
    guard.lock().map_err(Message::system)?;
    Ok(guard)
}

pub(crate) fn write_meta(repo: &Path, meta: &VaultMeta) -> Result<(), Message> {
    let bytes = serde_json::to_vec_pretty(meta).map_err(Message::system)?;
    atomic_write(&repo.join("vault.meta"), &bytes)
}

pub(crate) fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), Message> {
    let repo = path.parent().ok_or(Message::SavePathInvalid)?;
    let tmp = repo.join(format!(".stillbox-write-{}.tmp", Uuid::new_v4()));
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.open(&tmp).map_err(Message::system)?;
    let result = (|| -> io::Result<()> {
        file.write_all(bytes)?;
        file.sync_all()?;
        drop(file);
        fs::rename(&tmp, path)
    })();
    if let Err(error) = result {
        let _ = fs::remove_file(&tmp);
        return Err(Message::SaveFailed { detail: error.to_string() });
    }
    // Rename is the commit point. Never report an ordinary failure after it:
    // the calling window must still receive the now-active phrase.
    sync_directory(repo);
    Ok(())
}
pub(crate) fn read_meta(repo: &Path) -> Result<VaultMeta, Message> {
    serde_json::from_slice(&fs::read(repo.join("vault.meta")).map_err(Message::system)?)
        .map_err(Message::system)
}
fn encrypt_blob(data: &[u8], key: &[u8; 32], magic: &[u8; 8]) -> Result<Vec<u8>, Message> {
    let mut nonce = [0u8; 24];
    fill_random(&mut nonce);
    let cipher = XChaCha20Poly1305::new(Key::from_slice(key));
    let ciphertext = cipher
        .encrypt(XNonce::from_slice(&nonce), data)
        .map_err(Message::system)?;
    let mut out = Vec::with_capacity(40 + ciphertext.len());
    out.extend_from_slice(magic);
    out.extend_from_slice(&nonce);
    out.extend_from_slice(&(data.len() as u64).to_le_bytes());
    out.extend_from_slice(&ciphertext);
    Ok(out)
}
fn decrypt_blob(data: &[u8], key: &[u8; 32], magic: &[u8; 8]) -> Result<Vec<u8>, Message> {
    if data.len() < 40 || &data[..8] != magic {
        return Err(Message::InvalidIndex);
    }
    let expected = u64::from_le_bytes(data[32..40].try_into().unwrap()) as usize;
    let cipher = XChaCha20Poly1305::new(Key::from_slice(key));
    let plain = cipher
        .decrypt(XNonce::from_slice(&data[8..32]), &data[40..])
        .map_err(|_| Message::IndexAuthenticationFailed)?;
    if plain.len() != expected {
        return Err(Message::InvalidIndexLength);
    }
    Ok(plain)
}
pub(crate) fn save_index(repo: &Path, index: &VaultIndex, key: &[u8; 32]) -> Result<(), Message> {
    atomic_write(
        &repo.join("index.dat"),
        &encrypt_blob(
            &serde_json::to_vec(index).map_err(Message::system)?,
            key,
            INDEX_MAGIC,
        )?,
    )
}
pub(crate) fn load_index(repo: &Path, key: &[u8; 32]) -> Result<VaultIndex, Message> {
    let mut plain = decrypt_blob(
        &fs::read(repo.join("index.dat")).map_err(Message::system)?,
        key,
        INDEX_MAGIC,
    )?;
    let out = serde_json::from_slice(&plain).map_err(Message::system);
    plain.zeroize();
    out
}

#[cfg(test)]
pub(crate) fn encrypt_file(source: &Path, target: &Path, key: &[u8; 32]) -> Result<u64, Message> {
    encrypt_file_reporting(source, target, key, |_| Ok(()))
}
pub(crate) fn encrypt_file_reporting(
    source: &Path,
    target: &Path,
    key: &[u8; 32],
    mut written: impl FnMut(u64) -> Result<(), Message>,
) -> Result<u64, Message> {
    let mut reader = BufReader::new(File::open(source).map_err(Message::system)?);
    let mut writer = BufWriter::new(File::create(target).map_err(Message::system)?);
    writer.write_all(FILE_MAGIC).map_err(Message::system)?;
    let cipher = XChaCha20Poly1305::new(Key::from_slice(key));
    let mut buffer = Zeroizing::new(vec![0u8; CHUNK_SIZE]);
    let mut total = 0;
    loop {
        let n = reader.read(&mut buffer).map_err(Message::system)?;
        if n == 0 {
            break;
        }
        let mut nonce = [0u8; 24];
        fill_random(&mut nonce);
        let encrypted = cipher
            .encrypt(XNonce::from_slice(&nonce), &buffer[..n])
            .map_err(Message::system)?;
        writer
            .write_all(&(n as u32).to_le_bytes())
            .map_err(Message::system)?;
        writer.write_all(&nonce).map_err(Message::system)?;
        writer
            .write_all(&(encrypted.len() as u32).to_le_bytes())
            .map_err(Message::system)?;
        writer.write_all(&encrypted).map_err(Message::system)?;
        total += n as u64;
        written(n as u64)?;
    }
    writer.flush().map_err(Message::system)?;
    writer
        .into_inner()
        .map_err(Message::system)?
        .sync_all()
        .map_err(Message::system)?;
    Ok(total)
}

pub(crate) fn sync_directory(path: &Path) {
    #[cfg(unix)]
    let _ = File::open(path).and_then(|dir| dir.sync_all());
    #[cfg(not(unix))]
    let _ = path;
}
