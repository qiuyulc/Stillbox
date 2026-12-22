use crate::{
    file_operations::{read_verified_chunks, rename_noreplace},
    repositories::{has_repository_markers, is_alias},
    transfer::Progress,
    vault_storage::{atomic_write, load_index, lock_metadata, read_meta, sync_directory, INDEX_MAGIC},
};
use base64::{engine::general_purpose::STANDARD_NO_PAD, Engine};
use chrono::Local;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::{Path, PathBuf},
};
use uuid::Uuid;

const MARKER: &str = ".stillbox-backup.json";

#[derive(Serialize, Deserialize)]
struct Manifest {
    version: u32,
    meta: ArchivedFile,
    index: ArchivedFile,
    blobs: BTreeMap<String, ArchivedFile>,
}

#[derive(Serialize, Deserialize)]
struct ArchivedFile {
    bytes: u64,
    checksum: String,
}

pub(super) fn is_archive(path: &Path) -> bool {
    fs::symlink_metadata(path.join(MARKER)).is_ok()
}

fn open_file(path: &Path) -> Result<File, String> {
    let metadata = fs::symlink_metadata(path).map_err(|_| "备份所需文件缺失或不可读取".to_string())?;
    if !metadata.is_file() || is_alias(&metadata) {
        return Err("备份不支持链接或特殊文件".into());
    }
    let mut options = OpenOptions::new();
    options.read(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.custom_flags(rustix::fs::OFlags::NOFOLLOW.bits() as i32);
    }
    let file = options.open(path).map_err(|e| e.to_string())?;
    if !file.metadata().map_err(|e| e.to_string())?.is_file() {
        return Err("备份不支持链接或特殊文件".into());
    }
    Ok(file)
}

fn data_dir(root: &Path) -> Result<PathBuf, String> {
    let path = root.join("data");
    let metadata = fs::symlink_metadata(&path).map_err(|_| "备份数据目录缺失".to_string())?;
    if !metadata.is_dir() || is_alias(&metadata) {
        return Err("备份数据目录无效".into());
    }
    Ok(path)
}

fn validate_id(id: &str) -> Result<(), String> {
    if Uuid::parse_str(id).is_ok_and(|uuid| uuid.to_string() == id) { Ok(()) }
    else { Err("备份中的文件编号无效".into()) }
}

fn checked_parent(parent: &Path, source: &Path) -> Result<PathBuf, String> {
    let parent = parent.canonicalize().map_err(|_| "备份或恢复的目标目录不可用".to_string())?;
    if !parent.is_dir() || parent.starts_with(source)
        || parent.ancestors().any(|path| has_repository_markers(path) || is_archive(path))
    {
        return Err("请选择仓库和备份之外的目标目录".into());
    }
    Ok(parent)
}

fn copy_file(mut source: File, target: &Path, expected: u64, buffer: &mut [u8], progress: &mut Progress) -> Result<ArchivedFile, String> {
    let mut digest = Sha256::new();
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut target = options.open(target).map_err(|e| e.to_string())?;
    let mut remaining = expected;
    while remaining > 0 {
        let len = remaining.min(buffer.len() as u64) as usize;
        source.read_exact(&mut buffer[..len]).map_err(|_| "备份文件大小不符或读取失败".to_string())?;
        target.write_all(&buffer[..len]).map_err(|e| e.to_string())?;
        digest.update(&buffer[..len]);
        remaining -= len as u64;
        progress.advance(len as u64);
    }
    if source.read(&mut buffer[..1]).map_err(|e| e.to_string())? != 0 {
        return Err("备份文件大小不符或读取失败".into());
    }
    target.sync_all().map_err(|e| e.to_string())?;
    Ok(ArchivedFile { bytes: expected, checksum: STANDARD_NO_PAD.encode(digest.finalize()) })
}

fn restore_file(source: &Path, target: &Path, archived: &ArchivedFile, buffer: &mut [u8], progress: &mut Progress) -> Result<(), String> {
    // Checksums detect damage in storage; the vault authenticates content when it is unlocked/read.
    let copied = copy_file(open_file(source)?, target, archived.bytes, buffer, progress)?;
    if copied.checksum != archived.checksum {
        return Err("备份文件校验失败，未创建新仓库".into());
    }
    Ok(())
}

fn file_len(file: &File) -> Result<u64, String> {
    file.metadata().map(|info| info.len()).map_err(|e| e.to_string())
}

fn publish(stage: &Path, parent: &Path, label: &str) -> Result<PathBuf, String> {
    let target = parent.join(format!("Stillbox-{label}-{}-{}", Local::now().format("%Y%m%d-%H%M%S"), &Uuid::new_v4().simple().to_string()[..8]));
    rename_noreplace(stage, &target).map_err(|e| format!("无法保存备份或恢复结果：{e}"))?;
    sync_directory(parent);
    Ok(target)
}

pub(super) fn create(repository: &Path, parent: &Path, key: &[u8; 32], progress: &mut Progress) -> Result<PathBuf, String> {
    let repository = repository.canonicalize().map_err(|_| "仓库目录不可用，请确认磁盘已连接".to_string())?;
    let parent = checked_parent(parent, &repository)?;
    let _guard = lock_metadata(&repository)?;
    let meta = open_file(&repository.join("vault.meta"))?;
    let index_file = open_file(&repository.join("index.dat"))?;
    let original_data = data_dir(&repository)?;
    let index = load_index(&repository, key)?;
    let stage = tempfile::Builder::new().prefix(".stillbox-backup-").tempdir_in(&parent).map_err(|e| e.to_string())?;
    let output = stage.path().join("snapshot");
    let data = output.join("data");
    fs::create_dir_all(&data).map_err(|e| e.to_string())?;
    let mut buffer = vec![0; 1024 * 1024];
    progress.stage("copyingBackup", None, None);
    let meta_len = file_len(&meta)?;
    let index_len = file_len(&index_file)?;
    let mut manifest = Manifest {
        version: 1,
        meta: copy_file(meta, &output.join("vault.meta"), meta_len, &mut buffer, progress)?,
        index: copy_file(index_file, &output.join("index.dat"), index_len, &mut buffer, progress)?,
        blobs: BTreeMap::new(),
    };
    read_meta(&output)?;
    // Read the copied index with the existing reader. Neither key nor plaintext data is copied to disk.
    load_index(&output, key)?;
    for entry in index.entries.iter().filter(|entry| !entry.is_dir) {
        let id = entry.storage_name.as_deref().ok_or_else(|| "存储映射缺失".to_string())?;
        validate_id(id)?;
        let dest = data.join(id);
        if !manifest.blobs.contains_key(id) {
            let source = open_file(&original_data.join(id))?;
            let bytes = file_len(&source)?;
            progress.stage("copyingBackup", None, Some(bytes));
            manifest.blobs.insert(id.to_owned(), copy_file(source, &dest, bytes, &mut buffer, progress)?);
        }
        progress.stage("verifyingBackup", None, Some(entry.size));
        read_verified_chunks(&dest, key, entry.size, |chunk| {
            progress.advance(chunk.len() as u64);
            Ok(())
        })?;
    }
    let encoded = serde_json::to_vec(&manifest).map_err(|e| e.to_string())?;
    atomic_write(&output.join(MARKER), &encoded)?;
    progress.stage("finishingBackup", None, None);
    sync_directory(&data);
    sync_directory(&output);
    publish(&output, &parent, "Backup")
}

pub(super) fn restore(source: &Path, parent: &Path, progress: &mut Progress) -> Result<PathBuf, String> {
    let source = source.canonicalize().map_err(|_| "备份目录不可用".to_string())?;
    let parent = checked_parent(parent, &source)?;
    let marker = open_file(&source.join(MARKER)).map_err(|_| "请选择由 Stillbox 创建的备份文件夹".to_string())?;
    let manifest: Manifest = serde_json::from_reader(marker.take(64 * 1024 * 1024))
        .map_err(|_| "备份清单损坏或不完整".to_string())?;
    if manifest.version != 1 { return Err("不支持这个备份版本".into()); }
    let original_data = data_dir(&source)?;
    let stage = tempfile::Builder::new().prefix(".stillbox-recover-vault-").tempdir_in(&parent).map_err(|e| e.to_string())?;
    let output = stage.path().join("vault");
    let data = output.join("data");
    fs::create_dir_all(&data).map_err(|e| e.to_string())?;
    let mut buffer = vec![0; 1024 * 1024];
    progress.stage("restoringBackup", None, None);
    restore_file(&source.join("vault.meta"), &output.join("vault.meta"), &manifest.meta, &mut buffer, progress)?;
    restore_file(&source.join("index.dat"), &output.join("index.dat"), &manifest.index, &mut buffer, progress)?;
    read_meta(&output)?;
    let mut magic = [0u8; 8];
    File::open(output.join("index.dat")).and_then(|mut file| file.read_exact(&mut magic)).map_err(|e| e.to_string())?;
    if &magic != INDEX_MAGIC { return Err("备份清单损坏或不完整".into()); }

    // Only copy listed ciphertext, never an arbitrary file or symlink from the archive.
    let total = manifest.blobs.values().try_fold(0u64, |acc, file| acc.checked_add(file.bytes))
        .ok_or_else(|| "备份文件大小不符或读取失败".to_string())?;
    progress.stage("restoringBackup", None, Some(total));
    for (id, archived) in manifest.blobs {
        validate_id(&id)?;
        restore_file(&original_data.join(&id), &data.join(id), &archived, &mut buffer, progress)?;
    }
    progress.stage("finishingBackup", None, None);
    sync_directory(&data);
    sync_directory(&output);
    publish(&output, &parent, "Restored")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        file_operations,
        vault_auth::{open_dek, rewrap_password},
        vault_state::{VaultEntry, VaultIndex, VaultMeta, PRIVATE_PARENT},
        vault_storage::{encrypt_file, save_index},
    };

    const KEY: [u8; 32] = [67; 32];
    const PASSWORD: &str = "fixture-only vault password";

    fn fixture() -> (tempfile::TempDir, PathBuf, String, String) {
        let base = tempfile::tempdir().unwrap();
        let repo = base.path().join("source");
        fs::create_dir_all(repo.join("data")).unwrap();
        let meta = VaultMeta {
            version: 1, password_salt: Vec::new(), recovery_salt: Vec::new(),
            password_nonce: Vec::new(), recovery_nonce: Vec::new(),
            wrapped_dek_password: Vec::new(), wrapped_dek_recovery: Vec::new(),
            created_at: String::new(),
        };
        rewrap_password(&repo, meta, &KEY, PASSWORD).unwrap();
        let plain = base.path().join("fixture.txt");
        fs::write(&plain, b"test data").unwrap();
        let public = Uuid::new_v4().to_string();
        let private = Uuid::new_v4().to_string();
        let entries = [(&public, "public item", None), (&private, "private item", Some(PRIVATE_PARENT))].into_iter().map(|(id,name,parent)| {
            let size = encrypt_file(&plain, &repo.join("data").join(id), &KEY).unwrap();
            VaultEntry { id: id.clone(), name: name.into(), parent: parent.map(str::to_owned), is_dir: false, size,
                created_at: String::new(), storage_name: Some(id.clone()) }
        }).collect();
        save_index(&repo, &VaultIndex { entries }, &KEY).unwrap();
        fs::write(repo.join("unrelated.txt"), b"outside the vault data").unwrap();
        (base, repo, public, private)
    }

    #[test]
    fn creates_independent_encrypted_backup_and_restores_with_original_password() {
        let (base, repo, public, private) = fixture();
        let mut progress = Progress::new(None);
        let archive = create(&repo, base.path(), &KEY, &mut progress).unwrap();
        assert!(is_archive(&archive));
        assert!(!archive.join("unrelated.txt").exists());
        let manifest = fs::read_to_string(archive.join(MARKER)).unwrap();
        assert!(!manifest.contains("private item") && !manifest.contains(PASSWORD));
        assert!(create(&repo, &repo, &KEY, &mut progress).is_err());
        let restored = restore(&archive, base.path(), &mut progress).unwrap();
        let restored_again = restore(&archive, base.path(), &mut progress).unwrap();
        assert_ne!(restored, restored_again);
        assert!(!is_archive(&restored));
        assert!(is_archive(&archive));
        let key = open_dek(PASSWORD, &read_meta(&restored).unwrap(), false).unwrap();
        let index = load_index(&restored, &key).unwrap();
        for id in [public, private] {
            let item = index.entries.iter().find(|entry| entry.id == id).unwrap();
            assert_eq!(fs::read(restored.join("data").join(&id)).unwrap(), fs::read(repo.join("data").join(&id)).unwrap());
            let target = base.path().join(format!("plaintext-test-{id}"));
            file_operations::restore(&restored, &index, item, &target, &key).unwrap();
            assert_eq!(fs::read(target).unwrap(), b"test data");
            if item.name == "private item" { assert_eq!(item.parent.as_deref(), Some(PRIVATE_PARENT)); }
        }
    }

    #[test]
    fn restored_backup_can_open_the_same_file_in_memory_without_the_source_vault() {
        use crate::{preview_formats, vault_state::Backend};

        let (base, source, id, _) = fixture();
        let backup_parent = base.path().join("backups");
        let restore_parent = base.path().join("restored");
        fs::create_dir(&backup_parent).unwrap();
        fs::create_dir(&restore_parent).unwrap();

        let mut source_index = load_index(&source, &KEY).unwrap();
        let item = source_index.entries.iter_mut().find(|entry| entry.id == id).unwrap();
        item.name = "sample.txt".into();
        save_index(&source, &source_index, &KEY).unwrap();

        let mut progress = Progress::new(None);
        let backup = create(&source, &backup_parent, &KEY, &mut progress).unwrap();
        // The active vault is no longer at its original path. Recovery can only
        // work from the chosen archive, without modifying it or using a live vault.
        fs::rename(&source, base.path().join("disconnected-source")).unwrap();
        let restored = restore(&backup, &restore_parent, &mut progress).unwrap();
        assert_eq!(restored.parent(), Some(restore_parent.canonicalize().unwrap().as_path()));
        assert!(is_archive(&backup));

        let meta = read_meta(&restored).unwrap();
        assert!(open_dek("incorrect password", &meta, false).is_err());
        let key = open_dek(PASSWORD, &meta, false).unwrap();
        let index = load_index(&restored, &key).unwrap();
        let mut vault = Backend {
            repository: restored.clone(),
            meta: Some(meta),
            key: Some(key),
            index: Some(index),
            private_view: false,
            status: String::new(),
            error: String::new(),
            recovery_code: None,
            video_chunks: Default::default(),
            http_tokens: Default::default(),
            preview_generation: 0,
        };
        let reopened = preview_formats::preview(&vault, &id).unwrap();
        assert_eq!(reopened.name, "sample.txt");
        assert_eq!(reopened.kind, "text");
        assert_eq!(reopened.content, "test data");
        assert!(!restored.join("sample.txt").exists());
        vault.locked();
        assert!(preview_formats::preview(&vault, &id).is_err());
    }

    #[test]
    fn corruption_leaves_no_partial_backup_or_restored_vault() {
        let (base, repo, public, private) = fixture();
        let destination = base.path().join("destination");
        fs::create_dir(&destination).unwrap();
        let mut progress = Progress::new(None);
        let archive = create(&repo, base.path(), &KEY, &mut progress).unwrap();
        let blob = archive.join("data").join(public);
        let mut bytes = fs::read(&blob).unwrap();
        bytes[10] ^= 1;
        fs::write(blob, bytes).unwrap();
        assert!(restore(&archive, &destination, &mut progress).unwrap_err().contains("校验失败"));
        assert_eq!(destination.read_dir().unwrap().count(), 0);
        fs::remove_file(repo.join("data").join(private)).unwrap();
        assert!(create(&repo, &destination, &KEY, &mut progress).is_err());
        assert_eq!(destination.read_dir().unwrap().count(), 0);
    }
}
