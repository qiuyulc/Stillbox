use super::{
    encrypt_file_reporting, has_repository_markers, is_alias, load_index, lock_metadata, same_volume,
    save_index, VaultEntry, VaultIndex, CHUNK_SIZE, FILE_MAGIC, PRIVATE_PARENT,
};
use super::transfer::Progress;
use chacha20poly1305::{
    aead::{Aead, KeyInit},
    Key, XChaCha20Poly1305, XNonce,
};
use chrono::Local;
use std::{
    collections::HashSet,
    fs::{self, File, OpenOptions},
    io::{self, BufReader, BufWriter, Read, Write},
    path::{Path, PathBuf},
};
use uuid::Uuid;
use zeroize::Zeroizing;

const MAX_TREE_DEPTH: usize = 96;

pub(super) struct ImportReport {
    pub index: VaultIndex,
    pub moved: usize,
    pub skipped: Vec<String>,
}

struct Original {
    path: PathBuf,
    id: String,
    metadata: fs::Metadata,
}

pub(super) fn import_copies(
    repository: &Path,
    sources: &[String],
    parent: Option<String>,
    key: &[u8; 32],
    move_originals: bool,
    progress: &mut Progress,
) -> Result<ImportReport, String> {
    progress.stage("preparingImport", None, None);
    let _guard = lock_metadata(repository)?;
    let prior = load_index(repository, key)?;
    let (index, originals) =
        import_transaction_reporting(repository, sources, parent, key, prior, progress, |index| {
            save_index(repository, index, key)
        })?;
    // Moving originals is strictly post-commit. Errors here leave the committed copy usable.
    let (moved, skipped) = if move_originals {
        progress.stage("trashingOriginals", None, None);
        move_verified_originals(repository, &index, &originals, key, trash_original)
    } else {
        (0, Vec::new())
    };
    Ok(ImportReport {
        index,
        moved,
        skipped,
    })
}

#[cfg(test)]
fn import_verified(
    repository: &Path,
    sources: &[String],
    parent: Option<String>,
    key: &[u8; 32],
) -> Result<VaultIndex, String> {
    import_copies(repository, sources, parent, key, false, &mut Progress::new(None)).map(|report| report.index)
}

#[cfg(test)]
fn import_transaction(
    repository: &Path, sources: &[String], parent: Option<String>, key: &[u8; 32], index: VaultIndex,
    commit: impl FnOnce(&VaultIndex) -> Result<(), String>,
) -> Result<(VaultIndex, Vec<Original>), String> {
    import_transaction_reporting(repository, sources, parent, key, index, &mut Progress::new(None), commit)
}

fn import_transaction_reporting(
    repository: &Path,
    sources: &[String],
    parent: Option<String>,
    key: &[u8; 32],
    mut index: VaultIndex,
    progress: &mut Progress,
    commit: impl FnOnce(&VaultIndex) -> Result<(), String>,
) -> Result<(VaultIndex, Vec<Original>), String> {
    if let Some(parent) = &parent {
        if parent != PRIVATE_PARENT
            && !index
                .entries
                .iter()
                .any(|entry| &entry.id == parent && entry.is_dir)
        {
            return Err("目标目录不存在，请重新选择".into());
        }
    }
    let repo = fs::canonicalize(repository).map_err(|e| e.to_string())?;
    let data = repo.join("data");
    fs::create_dir_all(&data).map_err(|e| e.to_string())?;
    let metadata = fs::symlink_metadata(&data).map_err(|e| e.to_string())?;
    if !metadata.is_dir() || is_alias(&metadata) {
        return Err("保险箱数据目录不是有效的普通目录".into());
    }
    let staged = tempfile::Builder::new()
        .prefix(".stillbox-import-")
        .tempdir_in(&data)
        .map_err(|e| e.to_string())?;
    let first = index.entries.len();
    let mut names = index
        .entries
        .iter()
        .map(|entry| (entry.parent.clone(), entry.name.clone()))
        .collect();
    let mut originals = Vec::<Original>::with_capacity(sources.len());
    for source in sources {
        let source = Path::new(source);
        let source_metadata = fs::symlink_metadata(source).map_err(|e| e.to_string())?;
        if is_alias(&source_metadata) {
            return Err("不会锁入符号链接或目录联接".into());
        }
        let canonical = fs::canonicalize(source).map_err(|e| e.to_string())?;
        if canonical.starts_with(&repo) || repo.starts_with(&canonical) {
            return Err("不能锁入仓库自身、仓库内容或包含仓库的上级目录".into());
        }
        if originals.iter().any(|original| {
            canonical.starts_with(&original.path) || original.path.starts_with(&canonical)
        }) {
            return Err("所选项目相互包含，请只选一次上级目录或选择独立文件".into());
        }
        let first_entry = index.entries.len();
        collect(
            &canonical,
            parent.clone(),
            &mut index,
            &mut names,
            staged.path(),
            key,
            0,
            progress,
        )?;
        originals.push(Original {
            path: canonical,
            id: index.entries[first_entry].id.clone(),
            metadata: source_metadata,
        });
    }

    progress.stage("finishingImport", None, None);
    let mut published = PublishedBlobs {
        paths: Vec::new(),
        keep: false,
    };
    for entry in &index.entries[first..] {
        if let Some(storage) = &entry.storage_name {
            let target = data.join(storage);
            rename_noreplace(&staged.path().join(storage), &target)
                .map_err(|err| format!("无法保存加密副本：{err}"))?;
            published.paths.push(target);
        }
    }
    sync_directory(&data);
    commit(&index)?;
    published.keep = true;
    Ok((index, originals))
}

fn trash_original(path: &Path) -> Result<(), ()> {
    #[cfg(target_os = "macos")]
    {
        use trash::macos::{DeleteMethod, TrashContextExtMacos};
        let mut context = trash::TrashContext::new();
        context.set_delete_method(DeleteMethod::NsFileManager);
        context.delete(path).map_err(|_| ())
    }
    #[cfg(not(target_os = "macos"))]
    trash::delete(path).map_err(|_| ())
}

fn move_verified_originals(
    repository: &Path,
    index: &VaultIndex,
    originals: &[Original],
    key: &[u8; 32],
    mut move_to_trash: impl FnMut(&Path) -> Result<(), ()>,
) -> (usize, Vec<String>) {
    let mut moved = 0;
    let mut skipped = Vec::new();
    let mut children = std::collections::HashMap::<&str, Vec<&VaultEntry>>::new();
    for entry in &index.entries {
        if let Some(parent) = entry.parent.as_deref() {
            children.entry(parent).or_default().push(entry);
        }
    }
    for original in originals {
        let verified = (|| -> Result<(), String> {
            if fs::canonicalize(&original.path).ok().as_ref() != Some(&original.path) {
                return Err("原位置发生变化".into());
            }
            let entry = index
                .entries
                .iter()
                .find(|entry| entry.id == original.id)
                .ok_or_else(|| "无法确认已保存的副本".to_string())?;
            let before = checked_source_metadata(&original.path, &original.metadata)?;
            if !same_identity(&original.metadata, &before) {
                return Err("原件已被替换".into());
            }
            verify_tree_contents(
                repository,
                &children,
                entry,
                &original.path,
                key,
                &original.metadata,
                0,
            )?;
            let after = checked_source_metadata(&original.path, &original.metadata)?;
            if !unchanged(&before, &after) {
                return Err("原件在检查时发生变化".into());
            }
            Ok(())
        })();
        let failure = match verified {
            Ok(()) => move_to_trash(&original.path)
                .err()
                .map(|_| "系统未确认移入废纸篓".to_string()),
            Err(reason) => Some(reason),
        };
        if let Some(reason) = failure {
            let name = original
                .path
                .file_name()
                .unwrap_or(original.path.as_os_str())
                .to_string_lossy();
            skipped.push(format!("「{name}」：{reason}"));
        } else {
            moved += 1;
        }
    }
    (moved, skipped)
}

fn checked_source_metadata(path: &Path, root: &fs::Metadata) -> Result<fs::Metadata, String> {
    let value = fs::symlink_metadata(path).map_err(|_| "无法读取原件".to_string())?;
    if is_alias(&value) || !same_volume(root, &value) {
        return Err("原件包含链接或跨磁盘目录".into());
    }
    Ok(value)
}

fn same_identity(before: &fs::Metadata, after: &fs::Metadata) -> bool {
    if before.is_dir() != after.is_dir() || before.is_file() != after.is_file() {
        return false;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        before.dev() == after.dev() && before.ino() == after.ino()
    }
    #[cfg(not(unix))]
    {
        matches!((before.created(), after.created()), (Ok(a), Ok(b)) if a == b)
    }
}

fn unchanged(before: &fs::Metadata, after: &fs::Metadata) -> bool {
    same_identity(before, after)
        && before.len() == after.len()
        && matches!((before.modified(), after.modified()), (Ok(a), Ok(b)) if a == b)
}

fn verify_tree_contents(
    repository: &Path,
    children: &std::collections::HashMap<&str, Vec<&VaultEntry>>,
    entry: &VaultEntry,
    source: &Path,
    key: &[u8; 32],
    root: &fs::Metadata,
    depth: usize,
) -> Result<(), String> {
    if depth > MAX_TREE_DEPTH {
        return Err("目录太深，无法核对原件".into());
    }
    let before = checked_source_metadata(source, root)?;
    if entry.is_dir && before.is_dir() {
        let expected = children
            .get(entry.id.as_str())
            .map(Vec::as_slice)
            .unwrap_or_default();
        let actual = fs::read_dir(source)
            .map_err(|_| "无法读取原文件夹".to_string())?
            .map(|entry| entry.map(|entry| entry.file_name()))
            .collect::<io::Result<HashSet<_>>>()
            .map_err(|_| "无法读取原文件夹".to_string())?;
        if actual.len() != expected.len()
            || !expected
                .iter()
                .all(|child| actual.contains(std::ffi::OsStr::new(&child.name)))
        {
            return Err("原文件夹内容发生变化".into());
        }
        for child in expected {
            verify_tree_contents(
                repository,
                children,
                child,
                &source.join(&child.name),
                key,
                root,
                depth + 1,
            )?;
        }
    } else if !entry.is_dir && before.is_file() {
        let storage = entry
            .storage_name
            .as_ref()
            .ok_or_else(|| "无法确认已保存的副本".to_string())?;
        verify_copy(
            source,
            &repository.join("data").join(storage),
            key,
            entry.size,
            &mut Progress::new(None),
        )
        .map_err(|_| "原文件和保存的副本不一致，或无法再次校验".to_string())?;
    } else {
        return Err("原件类型发生变化".into());
    }
    let after = checked_source_metadata(source, root)?;
    if !unchanged(&before, &after) {
        return Err("原件在检查时发生变化".into());
    }
    Ok(())
}

struct PublishedBlobs {
    paths: Vec<PathBuf>,
    keep: bool,
}
impl Drop for PublishedBlobs {
    fn drop(&mut self) {
        if !self.keep {
            for path in &self.paths {
                let _ = fs::remove_file(path);
            }
        }
    }
}

fn collect(
    source: &Path,
    parent: Option<String>,
    index: &mut VaultIndex,
    names: &mut HashSet<(Option<String>, String)>,
    staged: &Path,
    key: &[u8; 32],
    depth: usize,
    progress: &mut Progress,
) -> Result<(), String> {
    if depth > MAX_TREE_DEPTH {
        return Err("文件夹层级太深，请拆分后重试".into());
    }
    let metadata = fs::symlink_metadata(source).map_err(|e| e.to_string())?;
    if is_alias(&metadata) {
        return Err("所选项目中包含符号链接或目录联接，请移除后重试".into());
    }
    let name = source
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or_else(|| "无法识别选中文件的名称".to_string())?
        .to_owned();
    if !names.insert((parent.clone(), name.clone())) {
        return Err(format!(
            "目标目录已有同名项目「{name}」，请先改名或改选目录"
        ));
    }
    let id = Uuid::new_v4().to_string();
    let created_at = Local::now().to_rfc3339();
    if metadata.is_dir() {
        if has_repository_markers(source) {
            return Err("所选目录包含 Stillbox 仓库。请用「切换仓库」打开它".into());
        }
        index.entries.push(VaultEntry {
            id: id.clone(),
            name,
            parent,
            is_dir: true,
            size: 0,
            created_at,
            storage_name: None,
        });
        let mut children = fs::read_dir(source)
            .map_err(|e| e.to_string())?
            .map(|entry| entry.map(|entry| entry.path()))
            .collect::<io::Result<Vec<_>>>()
            .map_err(|e| e.to_string())?;
        children.sort();
        for child in children {
            collect(
                &child,
                Some(id.clone()),
                index,
                names,
                staged,
                key,
                depth + 1,
                progress,
            )?;
        }
    } else if metadata.is_file() {
        let storage = Uuid::new_v4().to_string();
        let blob = staged.join(&storage);
        progress.stage("encrypting", Some(&name), Some(metadata.len()));
        let size = encrypt_file_reporting(source, &blob, key, |bytes| progress.advance(bytes))?;
        progress.stage("verifyingImport", Some(&name), Some(size));
        verify_copy(source, &blob, key, size, progress)?;
        index.entries.push(VaultEntry {
            id,
            name,
            parent,
            is_dir: false,
            size,
            created_at,
            storage_name: Some(storage),
        });
    } else {
        return Err("选中目录中包含不支持的文件类型".into());
    }
    Ok(())
}

fn verify_copy(source: &Path, encrypted: &Path, key: &[u8; 32], size: u64, progress: &mut Progress) -> Result<(), String> {
    let mut plain = BufReader::new(File::open(source).map_err(|e| e.to_string())?);
    let mut expected = Zeroizing::new(vec![0u8; CHUNK_SIZE]);
    read_verified_chunks(encrypted, key, size, |chunk| {
        plain
            .read_exact(&mut expected[..chunk.len()])
            .map_err(|_| "原文件在锁入时发生了变化".to_string())?;
        if expected[..chunk.len()] != *chunk {
            return Err("锁入校验失败，原件仍然保留".into());
        }
        progress.advance(chunk.len() as u64);
        Ok(())
    })?;
    if plain.read(&mut expected[..1]).map_err(|e| e.to_string())? != 0 {
        return Err("原文件在锁入时发生了变化".into());
    }
    Ok(())
}

#[cfg(test)]
pub(super) fn restore(repository: &Path, index: &VaultIndex, entry: &VaultEntry, target: &Path, key: &[u8; 32]) -> Result<(), String> {
    restore_reporting(repository, index, entry, target, key, &mut Progress::new(None))
}

pub(super) fn restore_reporting(
    repository: &Path,
    index: &VaultIndex,
    entry: &VaultEntry,
    target: &Path,
    key: &[u8; 32],
    progress: &mut Progress,
) -> Result<(), String> {
    progress.stage("preparingRestore", None, None);
    let repo = fs::canonicalize(repository).map_err(|e| e.to_string())?;
    let target_name = target
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| "恢复目标名称无效".to_string())?;
    check_restore_name(target_name)?;
    let parent = target
        .parent()
        .ok_or_else(|| "请选择已存在的恢复目录".to_string())?;
    let parent = fs::canonicalize(parent).map_err(|_| "恢复目录不可用".to_string())?;
    if parent.starts_with(&repo) {
        return Err("不能把明文恢复到保险箱目录内".into());
    }
    let target = parent.join(target_name);
    match fs::symlink_metadata(&target) {
        Ok(_) => return Err("恢复位置已有同名项目，未覆盖。请选择其他位置或改名".into()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => {}
        Err(error) => return Err(format!("无法检查恢复位置：{error}")),
    }
    let stage = tempfile::Builder::new()
        .prefix(".stillbox-restore-")
        .tempdir_in(&parent)
        .map_err(|e| format!("无法准备临时恢复目录：{e}"))?;
    let payload = stage.path().join("output");
    restore_entry(&repo, index, entry, &payload, key, 0, progress)?;
    progress.stage("finishingRestore", None, None);
    rename_noreplace(&payload, &target).map_err(|error| {
        if error.kind() == io::ErrorKind::AlreadyExists || fs::symlink_metadata(&target).is_ok() {
            "恢复位置已有同名项目，未覆盖。请选择其他位置或改名".into()
        } else {
            format!("无法保存恢复结果：{error}")
        }
    })?;
    sync_directory(&parent);
    Ok(())
}

fn check_restore_name(name: &str) -> Result<(), String> {
    if name.is_empty() || matches!(name, "." | "..") || name.contains(['/', '\\', '\0']) {
        return Err("有不安全的文件或目录名称，无法恢复".into());
    }
    #[cfg(windows)]
    if name.contains(':') || name.ends_with(['.', ' ']) {
        return Err("文件名不适用于 Windows".into());
    }
    Ok(())
}

fn restore_entry(
    repo: &Path,
    index: &VaultIndex,
    entry: &VaultEntry,
    stage: &Path,
    key: &[u8; 32],
    depth: usize,
    progress: &mut Progress,
) -> Result<(), String> {
    if depth > MAX_TREE_DEPTH {
        return Err("文件夹层级过深或结构异常，无法恢复".into());
    }
    if entry.is_dir {
        let mut dir = fs::DirBuilder::new();
        #[cfg(unix)]
        {
            use std::os::unix::fs::DirBuilderExt;
            dir.mode(0o700);
        }
        dir.create(stage).map_err(|e| e.to_string())?;
        for child in index
            .entries
            .iter()
            .filter(|child| child.parent.as_ref() == Some(&entry.id))
        {
            check_restore_name(&child.name)?;
            restore_entry(repo, index, child, &stage.join(&child.name), key, depth + 1, progress)?;
        }
        sync_directory(stage);
    } else {
        let storage = entry
            .storage_name
            .as_deref()
            .ok_or_else(|| "存储映射缺失".to_string())?;
        check_restore_name(storage)?;
        let mut options = OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut writer = BufWriter::new(options.open(stage).map_err(|e| e.to_string())?);
        progress.stage("restoringFile", Some(&entry.name), Some(entry.size));
        read_verified_chunks(&repo.join("data").join(storage), key, entry.size, |chunk| {
            writer.write_all(chunk).map_err(|e| e.to_string())?;
            progress.advance(chunk.len() as u64);
            Ok(())
        })?;
        writer
            .flush()
            .and_then(|_| writer.get_ref().sync_all())
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub(super) fn read_verified_chunks(
    path: &Path,
    key: &[u8; 32],
    expected_size: u64,
    mut handle: impl FnMut(&[u8]) -> Result<(), String>,
) -> Result<(), String> {
    let mut reader = BufReader::new(File::open(path).map_err(|e| e.to_string())?);
    let mut magic = [0u8; 8];
    reader
        .read_exact(&mut magic)
        .map_err(|_| "加密文件头不完整".to_string())?;
    if &magic != FILE_MAGIC {
        return Err("加密文件格式无效".into());
    }
    let cipher = XChaCha20Poly1305::new(Key::from_slice(key));
    let mut remaining = expected_size;
    let mut encrypted = Vec::with_capacity(CHUNK_SIZE + 16);
    loop {
        let mut len = [0u8; 4];
        match reader.read(&mut len[..1]) {
            Ok(0) => break,
            Ok(_) => {}
            Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
            Err(e) => return Err(e.to_string()),
        }
        reader
            .read_exact(&mut len[1..])
            .map_err(|_| "加密文件块不完整".to_string())?;
        let count = u32::from_le_bytes(len) as usize;
        if count == 0 || count > CHUNK_SIZE || count as u64 > remaining {
            return Err("加密文件长度校验失败".into());
        }
        let mut nonce = [0u8; 24];
        reader
            .read_exact(&mut nonce)
            .and_then(|_| reader.read_exact(&mut len))
            .map_err(|_| "加密文件块不完整".to_string())?;
        if u32::from_le_bytes(len) as usize != count + 16 {
            return Err("加密文件块长度异常".into());
        }
        encrypted.resize(count + 16, 0);
        reader
            .read_exact(&mut encrypted)
            .map_err(|_| "加密文件块不完整".to_string())?;
        let plain = Zeroizing::new(
            cipher
                .decrypt(XNonce::from_slice(&nonce), encrypted.as_slice())
                .map_err(|_| "文件校验失败，未写入恢复目标".to_string())?,
        );
        if plain.len() != count {
            return Err("加密文件长度校验失败".into());
        }
        handle(&plain)?;
        remaining -= count as u64;
    }
    if remaining != 0 {
        return Err("加密文件不完整，恢复已取消".into());
    }
    Ok(())
}

#[cfg(any(target_os = "macos", target_os = "linux"))]
pub(super) fn rename_noreplace(source: &Path, target: &Path) -> io::Result<()> {
    use rustix::fs::{renameat_with, RenameFlags, CWD};
    renameat_with(CWD, source, CWD, target, RenameFlags::NOREPLACE).map_err(Into::into)
}

#[cfg(windows)]
pub(super) fn rename_noreplace(source: &Path, target: &Path) -> io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::MoveFileExW;
    let source = source
        .as_os_str()
        .encode_wide()
        .chain([0])
        .collect::<Vec<_>>();
    let target = target
        .as_os_str()
        .encode_wide()
        .chain([0])
        .collect::<Vec<_>>();
    // Both paths are same-volume. Deliberately omit MOVEFILE_REPLACE_EXISTING.
    if unsafe { MoveFileExW(source.as_ptr(), target.as_ptr(), 0) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

#[cfg(not(any(target_os = "macos", target_os = "linux", windows)))]
pub(super) fn rename_noreplace(_source: &Path, _target: &Path) -> io::Result<()> {
    Err(io::Error::new(
        io::ErrorKind::Unsupported,
        "安全保存暂不支持该平台",
    ))
}

pub(super) fn sync_directory(path: &Path) {
    #[cfg(unix)]
    let _ = File::open(path).and_then(|dir| dir.sync_all());
    #[cfg(not(unix))]
    let _ = path;
}

#[cfg(test)]
mod tests {
    use super::*;

    const KEY: [u8; 32] = [7; 32];

    fn fixture() -> (tempfile::TempDir, PathBuf) {
        let base = tempfile::tempdir().unwrap();
        let vault = base.path().join("vault");
        fs::create_dir(&vault).unwrap();
        save_index(&vault, &VaultIndex::default(), &KEY).unwrap();
        (base, vault)
    }

    fn paths(items: &[&Path]) -> Vec<String> {
        items
            .iter()
            .map(|path| path.to_str().unwrap().to_owned())
            .collect()
    }

    #[test]
    fn import_retains_sources_and_restores_nested_folder_and_empty_file() {
        let (base, vault) = fixture();
        let originals = base.path().join("原件");
        let nested = originals.join("内层");
        fs::create_dir_all(&nested).unwrap();
        let original = nested.join("文稿.txt");
        fs::write(&original, b"fixture text").unwrap();
        fs::write(originals.join("empty.txt"), []).unwrap();
        let index = import_verified(&vault, &paths(&[&originals]), None, &KEY).unwrap();
        assert_eq!(index.entries.len(), 4);
        assert_eq!(load_index(&vault, &KEY).unwrap().entries.len(), 4);
        assert_eq!(fs::read(&original).unwrap(), b"fixture text");
        assert_eq!(fs::metadata(originals.join("empty.txt")).unwrap().len(), 0);
        let target = base.path().join("恢复");
        restore(&vault, &index, &index.entries[0], &target, &KEY).unwrap();
        assert_eq!(
            fs::read(target.join("内层").join("文稿.txt")).unwrap(),
            b"fixture text"
        );
        assert_eq!(fs::metadata(target.join("empty.txt")).unwrap().len(), 0);
        assert!(restore(&vault, &index, &index.entries[0], &target, &KEY).is_err());
    }

    #[test]
    fn index_commit_failure_preserves_all_originals_and_rolls_back_new_blobs() {
        let (base, vault) = fixture();
        let a = base.path().join("a.txt");
        let b = base.path().join("b.txt");
        fs::write(&a, b"alpha").unwrap();
        fs::write(&b, b"beta").unwrap();
        let before = fs::read(vault.join("index.dat")).unwrap();
        let result = import_transaction(
            &vault,
            &paths(&[&a, &b]),
            None,
            &KEY,
            VaultIndex::default(),
            |_| Err("模拟索引写入失败".into()),
        );
        assert!(result.is_err());
        assert_eq!(fs::read(a).unwrap(), b"alpha");
        assert_eq!(fs::read(b).unwrap(), b"beta");
        assert_eq!(fs::read(vault.join("index.dat")).unwrap(), before);
        assert_eq!(fs::read_dir(vault.join("data")).unwrap().count(), 0);
    }

    #[test]
    fn same_name_never_overwrites_and_bulk_import_failure_is_clean() {
        let (base, vault) = fixture();
        let original = base.path().join("a.txt");
        fs::write(&original, b"fixture").unwrap();
        let missing = base.path().join("missing.txt");
        assert!(import_verified(&vault, &paths(&[&original, &missing]), None, &KEY).is_err());
        assert!(load_index(&vault, &KEY).unwrap().entries.is_empty());
        assert_eq!(fs::read_dir(vault.join("data")).unwrap().count(), 0);

        let index = import_verified(&vault, &paths(&[&original]), None, &KEY).unwrap();
        assert!(import_verified(&vault, &paths(&[&original]), None, &KEY).is_err());
        let existing = base.path().join("already.txt");
        fs::write(&existing, b"keep this").unwrap();
        assert!(restore(&vault, &index, &index.entries[0], &existing, &KEY).is_err());
        assert_eq!(fs::read(&existing).unwrap(), b"keep this");

        let staged = base.path().join("published by another writer");
        fs::write(&staged, b"not this").unwrap();
        assert!(rename_noreplace(&staged, &existing).is_err());
        assert_eq!(fs::read(existing).unwrap(), b"keep this");
    }

    #[test]
    fn truncated_ciphertext_does_not_publish_a_partial_file_or_folder() {
        let (base, vault) = fixture();
        let originals = base.path().join("originals");
        fs::create_dir(&originals).unwrap();
        fs::write(originals.join("a.txt"), b"first").unwrap();
        fs::write(originals.join("b.txt"), vec![9u8; CHUNK_SIZE + 17]).unwrap();
        let index = import_verified(&vault, &paths(&[&originals]), None, &KEY).unwrap();
        let child = index
            .entries
            .iter()
            .find(|entry| entry.name == "b.txt")
            .unwrap();
        let blob = vault
            .join("data")
            .join(child.storage_name.as_ref().unwrap());
        // Remove an entire final chunk, so the first chunk remains intact.
        OpenOptions::new()
            .write(true)
            .open(&blob)
            .unwrap()
            .set_len((FILE_MAGIC.len() + 4 + 24 + 4 + CHUNK_SIZE + 16) as u64)
            .unwrap();
        let file = base.path().join("file.txt");
        assert!(restore(&vault, &index, child, &file, &KEY).is_err());
        assert!(!file.exists());
        let folder = base.path().join("folder");
        assert!(restore(&vault, &index, &index.entries[0], &folder, &KEY).is_err());
        assert!(!folder.exists());
        assert!(!fs::read_dir(base.path()).unwrap().any(|e| e
            .unwrap()
            .file_name()
            .to_string_lossy()
            .starts_with(".stillbox-restore-")));
    }

    #[test]
    fn only_committed_unchanged_sources_are_passed_to_system_trash() {
        let (base, vault) = fixture();
        let normal = base.path().join("normal.txt");
        let changing = base.path().join("changed.txt");
        let folder = base.path().join("folder");
        fs::create_dir(&folder).unwrap();
        fs::write(&normal, b"unchanged").unwrap();
        fs::write(&changing, b"before").unwrap();
        fs::write(folder.join("old.txt"), b"original contents").unwrap();
        let (index, originals) = import_transaction(
            &vault,
            &paths(&[&normal, &changing, &folder]),
            None,
            &KEY,
            VaultIndex::default(),
            |index| save_index(&vault, index, &KEY),
        )
        .unwrap();

        fs::write(&changing, b"changed after import").unwrap();
        fs::write(folder.join("new.txt"), b"not in encrypted copy").unwrap();

        let mut bin_calls = Vec::new();
        let (moved, skipped) = move_verified_originals(&vault, &index, &originals, &KEY, |path| {
            let persisted = load_index(&vault, &KEY).unwrap();
            assert_eq!(persisted.entries.len(), index.entries.len());
            assert!(persisted
                .entries
                .iter()
                .filter_map(|entry| entry.storage_name.as_ref())
                .all(|storage| vault.join("data").join(storage).is_file()));
            bin_calls.push(path.to_path_buf());
            Ok(())
        });
        assert_eq!(bin_calls, vec![normal.canonicalize().unwrap()]);
        assert_eq!(moved, 1);
        assert_eq!(skipped.len(), 2);
        assert_eq!(fs::read(&changing).unwrap(), b"changed after import");
        assert!(folder.join("new.txt").is_file());
    }

    #[test]
    fn trash_failure_does_not_undo_a_successful_import_or_remove_original() {
        let (base, vault) = fixture();
        let original = base.path().join("keep.txt");
        fs::write(&original, b"fixture").unwrap();
        let (index, originals) = import_transaction(
            &vault,
            &paths(&[&original]),
            None,
            &KEY,
            VaultIndex::default(),
            |index| save_index(&vault, index, &KEY),
        )
        .unwrap();
        let (moved, skipped) =
            move_verified_originals(&vault, &index, &originals, &KEY, |_| Err(()));
        assert_eq!(moved, 0);
        assert_eq!(skipped.len(), 1);
        assert_eq!(load_index(&vault, &KEY).unwrap().entries.len(), 1);
        assert_eq!(fs::read(original).unwrap(), b"fixture");
    }

    #[test]
    fn another_vault_cannot_be_accidentally_imported_whole() {
        let (base, vault) = fixture();
        let folder = base.path().join("other");
        fs::create_dir(&folder).unwrap();
        fs::write(folder.join("vault.meta"), b"metadata placeholder").unwrap();
        fs::write(folder.join("index.dat"), b"index placeholder").unwrap();
        assert!(import_verified(&vault, &paths(&[&folder]), None, &KEY).is_err());
        assert!(load_index(&vault, &KEY).unwrap().entries.is_empty());
    }

    #[test]
    fn vault_parent_cannot_be_imported_and_plaintext_cannot_be_restored_inside() {
        let (base, vault) = fixture();
        assert!(import_verified(&vault, &paths(&[base.path()]), None, &KEY).is_err());
        let original = base.path().join("a.txt");
        fs::write(&original, b"fixture").unwrap();
        let index = import_verified(&vault, &paths(&[&original]), None, &KEY).unwrap();
        assert!(restore(
            &vault,
            &index,
            &index.entries[0],
            &vault.join("plain.txt"),
            &KEY
        )
        .is_err());
        assert!(!vault.join("plain.txt").exists());
    }
}
