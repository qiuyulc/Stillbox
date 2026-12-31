use crate::messages::Message;
use crate::{
    repositories::{has_repository_markers, is_alias, same_volume},
    transfer::Progress,
    vault_tree::{self, MAX_TREE_DEPTH},
    vault_state::{VaultEntry, VaultIndex},
    vault_storage::{encrypt_file_reporting, load_index, lock_metadata, save_index, sync_directory, CHUNK_SIZE, FILE_MAGIC},
};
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

// The requested name applies only to this top-level index entry.
#[derive(serde::Deserialize)]
pub(crate) struct ImportSource {
    pub path: String,
    pub name: Option<String>,
}

pub(super) struct ImportReport {
    pub index: VaultIndex,
    pub moved: usize,
    pub skipped: Vec<Message>,
}

struct Original {
    path: PathBuf,
    id: String,
    metadata: fs::Metadata,
}

pub(super) fn import_copies(
    repository: &Path,
    sources: &[ImportSource],
    parent: Option<String>,
    key: &[u8; 32],
    move_originals: bool,
    progress: &mut Progress,
) -> Result<ImportReport, Message> {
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
        move_verified_originals(repository, &index, &originals, key, move_to_system_trash)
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
    sources: &[ImportSource],
    parent: Option<String>,
    key: &[u8; 32],
) -> Result<VaultIndex, Message> {
    import_copies(repository, sources, parent, key, false, &mut Progress::new(None)).map(|report| report.index)
}

#[cfg(test)]
fn import_transaction(
    repository: &Path, sources: &[ImportSource], parent: Option<String>, key: &[u8; 32], index: VaultIndex,
    commit: impl FnOnce(&VaultIndex) -> Result<(), Message>,
) -> Result<(VaultIndex, Vec<Original>), Message> {
    import_transaction_reporting(repository, sources, parent, key, index, &mut Progress::new(None), commit)
}

// TempDir's implicit cleanup ignores errors. In particular a cancelled restore
// must not silently leave partial plaintext behind when the disk goes away.
fn prepare_output(
    stage: tempfile::TempDir,
    write: impl FnOnce(&Path) -> Result<(), Message>,
) -> Result<tempfile::TempDir, Message> {
    if let Err(error) = write(stage.path()) {
        stage.close().map_err(|_| Message::TransferCleanupFailed)?;
        return Err(error);
    }
    Ok(stage)
}

fn import_transaction_reporting(
    repository: &Path,
    sources: &[ImportSource],
    parent: Option<String>,
    key: &[u8; 32],
    mut index: VaultIndex,
    progress: &mut Progress,
    commit: impl FnOnce(&VaultIndex) -> Result<(), Message>,
) -> Result<(VaultIndex, Vec<Original>), Message> {
    let depth = vault_tree::child_depth(&index, parent.as_deref())?;
    let repo = fs::canonicalize(repository).map_err(Message::system)?;
    let data = repo.join("data");
    fs::create_dir_all(&data).map_err(Message::system)?;
    let metadata = fs::symlink_metadata(&data).map_err(Message::system)?;
    if !metadata.is_dir() || is_alias(&metadata) {
        return Err(Message::InvalidDataDirectory);
    }
    let staged = tempfile::Builder::new()
        .prefix(".stillbox-import-")
        .tempdir_in(&data)
        .map_err(Message::system)?;
    let first = index.entries.len();
    let names = index
        .entries
        .iter()
        .map(|entry| (entry.parent.clone(), entry.name.clone()))
        .collect();
    let mut originals = Vec::<Original>::with_capacity(sources.len());
    let staged = prepare_output(staged, |path| {
        let mut batch = ImportBatch { names, staged: path, key, progress };
        for source in sources {
            batch.progress.checkpoint()?;
            let name = source.name.as_deref();
            let source = Path::new(&source.path);
            let source_metadata = fs::symlink_metadata(source).map_err(Message::system)?;
            if is_alias(&source_metadata) {
                return Err(Message::ImportLink);
            }
            let canonical = fs::canonicalize(source).map_err(Message::system)?;
            if canonical.starts_with(&repo) || repo.starts_with(&canonical) {
                return Err(Message::ImportRepository);
            }
            if originals.iter().any(|original| {
                canonical.starts_with(&original.path) || original.path.starts_with(&canonical)
            }) {
                return Err(Message::ImportOverlap);
            }
            let first_entry = index.entries.len();
            collect(&canonical, name, parent.clone(), &mut index, depth, &mut batch)?;
            originals.push(Original {
                path: canonical,
                id: index.entries[first_entry].id.clone(),
                metadata: source_metadata,
            });
        }

        progress.begin_commit("finishingImport")
    })?;
    let mut published = PublishedBlobs {
        paths: Vec::new(),
        keep: false,
    };
    for entry in &index.entries[first..] {
        if let Some(storage) = &entry.storage_name {
            let target = data.join(storage);
            rename_noreplace(&staged.path().join(storage), &target)
                .map_err(|err| Message::EncryptedCopySaveFailed { detail: err.to_string() })?;
            published.paths.push(target);
        }
    }
    sync_directory(&data);
    commit(&index)?;
    published.keep = true;
    Ok((index, originals))
}

pub(crate) fn move_to_system_trash(path: &Path) -> Result<(), ()> {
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
) -> (usize, Vec<Message>) {
    let mut moved = 0;
    let mut skipped = Vec::new();
    let children = vault_tree::children(index);
    let by_id: std::collections::HashMap<_, _> = index.entries.iter()
        .map(|entry| (entry.id.as_str(), entry)).collect();
    for original in originals {
        let verified = (|| -> Result<(), Message> {
            if fs::canonicalize(&original.path).ok().as_ref() != Some(&original.path) {
                return Err(Message::OriginalLocationChanged);
            }
            let entry = by_id.get(original.id.as_str())
                .ok_or(Message::CopyUnconfirmed)?;
            let before = checked_source_metadata(&original.path, &original.metadata)?;
            if !same_identity(&original.metadata, &before) {
                return Err(Message::OriginalReplaced);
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
                return Err(Message::OriginalChanged);
            }
            Ok(())
        })();
        let failure = match verified {
            Ok(()) => move_to_trash(&original.path)
                .err()
                .map(|_| Message::TrashUnconfirmed),
            Err(reason) => Some(reason),
        };
        if let Some(reason) = failure {
            let name = original
                .path
                .file_name()
                .unwrap_or(original.path.as_os_str())
                .to_string_lossy();
            skipped.push(Message::SkippedOriginal { name: name.into_owned(), reason: Box::new(reason) });
        } else {
            moved += 1;
        }
    }
    (moved, skipped)
}

fn checked_source_metadata(path: &Path, root: &fs::Metadata) -> Result<fs::Metadata, Message> {
    let value = fs::symlink_metadata(path).map_err(|_| Message::OriginalUnreadable)?;
    if is_alias(&value) || !same_volume(root, &value) {
        return Err(Message::OriginalLinkOrVolume);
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
) -> Result<(), Message> {
    if depth > MAX_TREE_DEPTH {
        return Err(Message::OriginalTooDeep);
    }
    let before = checked_source_metadata(source, root)?;
    if entry.is_dir && before.is_dir() {
        let expected = children
            .get(entry.id.as_str())
            .map(Vec::as_slice)
            .unwrap_or_default();
        let actual = fs::read_dir(source)
            .map_err(|_| Message::OriginalFolderUnreadable)?
            .map(|entry| entry.map(|entry| entry.file_name()))
            .collect::<io::Result<HashSet<_>>>()
            .map_err(|_| Message::OriginalFolderUnreadable)?;
        if actual.len() != expected.len()
            || !expected
                .iter()
                .all(|child| actual.contains(std::ffi::OsStr::new(&child.name)))
        {
            return Err(Message::OriginalFolderChanged);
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
            .ok_or(Message::CopyUnconfirmed)?;
        verify_copy(
            source,
            &repository.join("data").join(storage),
            key,
            entry.size,
            &mut Progress::new(None),
        )
        .map_err(|_| Message::OriginalMismatch)?;
    } else {
        return Err(Message::OriginalTypeChanged);
    }
    let after = checked_source_metadata(source, root)?;
    if !unchanged(&before, &after) {
        return Err(Message::OriginalChanged);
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

struct ImportBatch<'a> {
    names: HashSet<(Option<String>, String)>,
    staged: &'a Path,
    key: &'a [u8; 32],
    progress: &'a mut Progress,
}

fn collect(
    source: &Path,
    requested_name: Option<&str>,
    parent: Option<String>,
    index: &mut VaultIndex,
    depth: usize,
    batch: &mut ImportBatch<'_>,
) -> Result<(), Message> {
    batch.progress.checkpoint()?;
    vault_tree::check_depth(depth)?;
    let metadata = fs::symlink_metadata(source).map_err(Message::system)?;
    if is_alias(&metadata) {
        return Err(Message::ImportContainsLink);
    }
    let original_name = source
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or(Message::ImportNameInvalid)?;
    let name = match requested_name {
        Some(value) if value != original_name => {
            let clean = value.trim();
            if clean.is_empty() {
                return Err(Message::NewNameRequired);
            }
            validate_entry_name(clean)?;
            clean.to_owned()
        }
        _ => {
            check_restore_name(original_name)?;
            original_name.to_owned()
        }
    };
    if !batch.names.insert((parent.clone(), name.clone())) {
        return Err(Message::ImportNameConflict { name });
    }
    let id = Uuid::new_v4().to_string();
    let created_at = Local::now().to_rfc3339();
    if metadata.is_dir() {
        if has_repository_markers(source) {
            return Err(Message::ImportContainsRepository);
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
        let mut children = Vec::new();
        for child in fs::read_dir(source).map_err(Message::system)? {
            batch.progress.checkpoint()?;
            children.push(child.map_err(Message::system)?.path());
        }
        children.sort();
        for child in children {
            collect(&child, None, Some(id.clone()), index, depth + 1, batch)?;
        }
    } else if metadata.is_file() {
        let storage = Uuid::new_v4().to_string();
        let blob = batch.staged.join(&storage);
        batch.progress.stage("encrypting", Some(&name), Some(metadata.len()));
        let size = encrypt_file_reporting(source, &blob, batch.key, |bytes| batch.progress.advance(bytes))?;
        batch.progress.stage("verifyingImport", Some(&name), Some(size));
        verify_copy(source, &blob, batch.key, size, batch.progress)?;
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
        return Err(Message::ImportTypeUnsupported);
    }
    Ok(())
}

fn verify_copy(source: &Path, encrypted: &Path, key: &[u8; 32], size: u64, progress: &mut Progress) -> Result<(), Message> {
    let mut plain = BufReader::new(File::open(source).map_err(Message::system)?);
    let mut expected = Zeroizing::new(vec![0u8; CHUNK_SIZE]);
    read_verified_chunks(encrypted, key, size, |chunk| {
        plain
            .read_exact(&mut expected[..chunk.len()])
            .map_err(|_| Message::OriginalChangedDuringImport)?;
        if expected[..chunk.len()] != *chunk {
            return Err(Message::ImportVerificationFailed);
        }
        progress.advance(chunk.len() as u64)
    })?;
    if plain.read(&mut expected[..1]).map_err(Message::system)? != 0 {
        return Err(Message::OriginalChangedDuringImport);
    }
    Ok(())
}

#[cfg(test)]
pub(super) fn restore(repository: &Path, index: &VaultIndex, entry: &VaultEntry, target: &Path, key: &[u8; 32]) -> Result<(), Message> {
    restore_reporting(repository, index, entry, target, key, &mut Progress::new(None))
}

pub(super) fn restore_reporting(
    repository: &Path,
    index: &VaultIndex,
    entry: &VaultEntry,
    target: &Path,
    key: &[u8; 32],
    progress: &mut Progress,
) -> Result<(), Message> {
    progress.stage("preparingRestore", None, None);
    let repo = fs::canonicalize(repository).map_err(Message::system)?;
    let target_name = target
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or(Message::RestoreNameInvalid)?;
    check_restore_name(target_name)?;
    let parent = target
        .parent()
        .ok_or(Message::RestoreParentRequired)?;
    let parent = fs::canonicalize(parent).map_err(|_| Message::RestoreParentUnavailable)?;
    if parent.starts_with(&repo) {
        return Err(Message::RestoreIntoVault);
    }
    let target = parent.join(target_name);
    match fs::symlink_metadata(&target) {
        Ok(_) => return Err(Message::RestoreConflict),
        Err(error) if error.kind() == io::ErrorKind::NotFound => {}
        Err(error) => return Err(Message::RestoreCheckFailed { detail: error.to_string() }),
    }
    let stage = tempfile::Builder::new()
        .prefix(".stillbox-restore-")
        .tempdir_in(&parent)
        .map_err(|e| Message::RestoreStageFailed { detail: e.to_string() })?;
    let stage = prepare_output(stage, |path| {
        restore_entry(&repo, index, entry, &path.join("output"), key, progress)?;
        progress.begin_commit("finishingRestore")
    })?;
    rename_noreplace(&stage.path().join("output"), &target).map_err(|error| {
        if error.kind() == io::ErrorKind::AlreadyExists || fs::symlink_metadata(&target).is_ok() {
            Message::RestoreConflict
        } else {
            Message::RestoreSaveFailed { detail: error.to_string() }
        }
    })?;
    sync_directory(&parent);
    Ok(())
}

pub(super) fn check_restore_name(name: &str) -> Result<(), Message> {
    if name.is_empty() || matches!(name, "." | "..") || name.contains('\0') || name.contains(std::path::is_separator) {
        return Err(Message::UnsafeName);
    }
    #[cfg(windows)]
    if name.contains(':') || name.ends_with(['.', ' ']) {
        return Err(Message::WindowsNameInvalid);
    }
    Ok(())
}

pub(super) fn validate_entry_name(name: &str) -> Result<(), Message> {
    check_restore_name(name).map_err(|_| Message::InvalidName)?;
    if name.ends_with('.')
        || name.chars().any(|ch| {
            ch.is_control() || matches!(ch, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|')
        })
    {
        return Err(Message::InvalidName);
    }

    Ok(())
}

fn restore_entry(
    repo: &Path,
    index: &VaultIndex,
    entry: &VaultEntry,
    stage: &Path,
    key: &[u8; 32],
    progress: &mut Progress,
) -> Result<(), Message> {
    if !entry.is_dir {
        return restore_file(repo, entry, stage, key, progress);
    }
    let children = vault_tree::children(index);
    let mut seen = HashSet::new();
    // Post-order sync without recursing on potentially deep legacy indexes.
    enum Step<'a> {
        Write(&'a VaultEntry, PathBuf),
        Sync(PathBuf),
    }
    let mut pending = vec![Step::Write(entry, stage.to_owned())];
    while let Some(step) = pending.pop() {
        progress.checkpoint()?;
        let (item, path) = match step {
            Step::Sync(path) => { sync_directory(&path); continue; }
            Step::Write(item, path) => (item, path),
        };
        if !seen.insert(item.id.as_str()) {
            return Err(Message::InvalidTree);
        }
        if !item.is_dir {
            restore_file(repo, item, &path, key, progress)?;
            continue;
        }
        let mut dir = fs::DirBuilder::new();
        #[cfg(unix)]
        {
            use std::os::unix::fs::DirBuilderExt;
            dir.mode(0o700);
        }
        dir.create(&path).map_err(Message::system)?;
        pending.push(Step::Sync(path.clone()));
        if let Some(branch) = children.get(item.id.as_str()) {
            for child in branch.iter().rev() {
                progress.checkpoint()?;
                check_restore_name(&child.name)?;
                pending.push(Step::Write(child, path.join(&child.name)));
            }
        }
    }
    Ok(())
}

fn restore_file(
    repo: &Path,
    entry: &VaultEntry,
    stage: &Path,
    key: &[u8; 32],
    progress: &mut Progress,
) -> Result<(), Message> {
    let storage = entry
        .storage_name
        .as_deref()
        .ok_or(Message::StorageMissing)?;
    check_restore_name(storage)?;
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut writer = BufWriter::new(options.open(stage).map_err(Message::system)?);
    progress.stage("restoringFile", Some(&entry.name), Some(entry.size));
    read_verified_chunks(&repo.join("data").join(storage), key, entry.size, |chunk| {
        writer.write_all(chunk).map_err(Message::system)?;
        progress.advance(chunk.len() as u64)
    })?;
    writer
        .flush()
        .and_then(|_| writer.get_ref().sync_all())
        .map_err(Message::system)?;
    Ok(())
}

pub(super) fn read_verified_chunks(
    path: &Path,
    key: &[u8; 32],
    expected_size: u64,
    mut handle: impl FnMut(&[u8]) -> Result<(), Message>,
) -> Result<(), Message> {
    let mut reader = BufReader::new(File::open(path).map_err(Message::system)?);
    let mut magic = [0u8; 8];
    reader
        .read_exact(&mut magic)
        .map_err(|_| Message::InvalidHeader)?;
    if &magic != FILE_MAGIC {
        return Err(Message::IncompatibleFile);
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
            Err(e) => return Err(Message::system(e)),
        }
        reader
            .read_exact(&mut len[1..])
            .map_err(|_| Message::IncompleteChunk)?;
        let count = u32::from_le_bytes(len) as usize;
        if count == 0 || count > CHUNK_SIZE || count as u64 > remaining {
            return Err(Message::InvalidFileLength);
        }
        let mut nonce = [0u8; 24];
        reader
            .read_exact(&mut nonce)
            .and_then(|_| reader.read_exact(&mut len))
            .map_err(|_| Message::IncompleteChunk)?;
        if u32::from_le_bytes(len) as usize != count + 16 {
            return Err(Message::InvalidChunkLength);
        }
        encrypted.resize(count + 16, 0);
        reader
            .read_exact(&mut encrypted)
            .map_err(|_| Message::IncompleteChunk)?;
        let plain = Zeroizing::new(
            cipher
                .decrypt(XNonce::from_slice(&nonce), encrypted.as_slice())
                .map_err(|_| Message::FileVerificationFailed)?,
        );
        if plain.len() != count {
            return Err(Message::InvalidFileLength);
        }
        handle(&plain)?;
        remaining -= count as u64;
    }
    if remaining != 0 {
        return Err(Message::IncompleteFile);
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
        "Atomic publication is unsupported on this platform",
    ))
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

    fn source(path: &Path, name: Option<&str>) -> ImportSource {
        ImportSource {
            path: path.to_str().unwrap().to_owned(),
            name: name.map(str::to_owned),
        }
    }

    fn paths(items: &[&Path]) -> Vec<ImportSource> {
        items.iter().map(|path| source(path, None)).collect()
    }

    #[test]
    fn custom_import_names_preserve_source_paths_children_and_restore_contents() {
        let (base, vault) = fixture();
        let file = base.path().join("original.txt");
        let folder = base.path().join("original-folder");
        fs::create_dir(&folder).unwrap();
        fs::write(&file, b"fixture").unwrap();
        fs::write(folder.join("child.txt"), b"child").unwrap();
        let sources = [source(&file, Some(" renamed.txt ")), source(&folder, Some("renamed-folder"))];
        let (index, originals) = import_transaction(
            &vault, &sources, None, &KEY, VaultIndex::default(),
            |index| save_index(&vault, index, &KEY),
        ).unwrap();
        assert_eq!(index.entries.len(), 3);
        assert_eq!(index.entries[0].name, "renamed.txt");
        assert_eq!(index.entries[1].name, "renamed-folder");
        assert_eq!(index.entries[2].name, "child.txt");
        assert_eq!(index.entries[2].parent.as_deref(), Some(index.entries[1].id.as_str()));
        assert_eq!(fs::read(&file).unwrap(), b"fixture");
        assert_eq!(fs::read(folder.join("child.txt")).unwrap(), b"child");
        let persisted = load_index(&vault, &KEY).unwrap();
        assert_eq!(persisted.entries[0].name, "renamed.txt");
        let out = tempfile::tempdir().unwrap();
        for entry in &index.entries[..2] {
            restore(&vault, &index, entry, &out.path().join(&entry.name), &KEY).unwrap();
        }
        assert_eq!(fs::read(out.path().join("renamed.txt")).unwrap(), b"fixture");
        assert_eq!(fs::read(out.path().join("renamed-folder/child.txt")).unwrap(), b"child");
        // Simulate the Trash callback without touching any real user files.
        let mut calls = Vec::new();
        let (moved, skipped) = move_verified_originals(&vault, &index, &originals, &KEY, |path| {
            calls.push(path.to_owned());
            Ok(())
        });
        assert_eq!(moved, 2);
        assert!(skipped.is_empty());
        assert_eq!(calls, [file.canonicalize().unwrap(), folder.canonicalize().unwrap()]);
    }

    #[test]
    fn invalid_or_conflicting_custom_names_roll_back_the_entire_batch() {
        let (base, vault) = fixture();
        let first = base.path().join("a.txt");
        let second = base.path().join("b.txt");
        fs::write(&first, b"A").unwrap();
        fs::write(&second, b"B").unwrap();
        let index = import_verified(&vault, &[source(&first, Some("existing.txt"))], None, &KEY).unwrap();
        let before = fs::read(vault.join("index.dat")).unwrap();
        let blobs = fs::read_dir(vault.join("data")).unwrap().count();
        for bad in ["", "   ", ".", "..", "../escape", "bad/name", "bad\\name", "bad.", "existing.txt", "duplicate.txt"] {
            // The first source is staged before the second is rejected; no original may move.
            let sources = [source(&first, Some("duplicate.txt")), source(&second, Some(bad))];
            assert!(import_copies(&vault, &sources, None, &KEY, true, &mut Progress::new(None)).is_err(), "{bad:?}");
            assert_eq!(fs::read(vault.join("index.dat")).unwrap(), before);
            assert_eq!(fs::read_dir(vault.join("data")).unwrap().count(), blobs);
            assert_eq!(fs::read(&first).unwrap(), b"A");
            assert_eq!(fs::read(&second).unwrap(), b"B");
        }
        let result = import_transaction(
            &vault, &[source(&second, Some("other.txt"))], None, &KEY, index,
            |_| Err(Message::system("simulated commit failure")),
        );
        assert!(result.is_err());
        assert_eq!(fs::read(vault.join("index.dat")).unwrap(), before);
        assert_eq!(fs::read_dir(vault.join("data")).unwrap().count(), blobs);
        assert_eq!(fs::read(&second).unwrap(), b"B");
    }

    #[test]
    fn cancel_import_before_publish_preserves_index_and_sources_and_allows_retry() {
        let (base, vault) = fixture();
        let small = base.path().join("small");
        let large = base.path().join("large");
        let contents = vec![42; CHUNK_SIZE + 17];
        fs::write(&small, []).unwrap();
        fs::write(&large, &contents).unwrap();
        let sources = paths(&[&small, &large]);
        let before = fs::read(vault.join("index.dat")).unwrap();
        for phase in ["encrypting", "verifyingImport"] {
            let mut progress = Progress::cancel_during(phase);
            let result = import_copies(&vault, &sources, None, &KEY, true, &mut progress);
            assert!(matches!(result, Err(Message::TransferCancelled)));
            assert_eq!(fs::read(vault.join("index.dat")).unwrap(), before);
            assert_eq!(fs::read_dir(vault.join("data")).unwrap().count(), 0);
            assert!(small.exists());
            assert_eq!(fs::read(&large).unwrap(), contents);
        }
        assert_eq!(import_verified(&vault, &sources, None, &KEY).unwrap().entries.len(), 2);
    }

    #[test]
    fn cancel_folder_restore_removes_only_staged_output_and_allows_retry() {
        let (base, vault) = fixture();
        let folder = base.path().join("source");
        fs::create_dir(&folder).unwrap();
        fs::write(folder.join("a"), []).unwrap();
        let contents = vec![17; CHUNK_SIZE + 7];
        fs::write(folder.join("b"), &contents).unwrap();
        let index = import_verified(&vault, &paths(&[&folder]), None, &KEY).unwrap();
        let out = tempfile::tempdir().unwrap();
        let target = out.path().join("target");
        let other = out.path().join("existing");
        fs::write(&other, b"unchanged").unwrap();
        let mut progress = Progress::cancel_during("restoringFile");
        assert_eq!(restore_reporting(&vault, &index, &index.entries[0], &target, &KEY, &mut progress),
            Err(Message::TransferCancelled));
        assert!(!target.exists());
        assert_eq!(fs::read_dir(out.path()).unwrap().count(), 1);
        assert_eq!(fs::read(other).unwrap(), b"unchanged");
        restore(&vault, &index, &index.entries[0], &target, &KEY).unwrap();
        assert_eq!(fs::read(target.join("b")).unwrap(), contents);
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
            |_| Err(Message::system("simulated index write failure")),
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

    #[cfg(unix)]
    #[test]
    fn native_backslash_filename_round_trips_without_permitting_path_components() {
        let (base, vault) = fixture();
        let folder = base.path().join("docs");
        let name = r"draft\v2.txt";
        fs::create_dir(&folder).unwrap();
        fs::write(folder.join(name), b"demo").unwrap();
        let index = import_verified(&vault, &paths(&[&folder]), None, &KEY).unwrap();
        let target = base.path().join("export");
        restore(&vault, &index, &index.entries[0], &target, &KEY).unwrap();
        assert_eq!(fs::read(target.join(name)).unwrap(), b"demo");
        for bad in ["", ".", "..", "../x", "/x", "x/y", "x\0y"] {
            assert!(check_restore_name(bad).is_err());
        }
    }

    #[test]
    fn depth_counts_destination_and_legacy_trees_can_still_be_restored() {
        let (base, vault) = fixture();
        let mut index = VaultIndex::default();
        for n in 0..=MAX_TREE_DEPTH {
            index.entries.push(VaultEntry {
                id: n.to_string(), parent: n.checked_sub(1).map(|p| p.to_string()),
                name: "a".into(), is_dir: true, size: 0, storage_name: None,
                created_at: String::new(),
            });
        }
        save_index(&vault, &index, &KEY).unwrap();
        let src = base.path().join("nested");
        fs::create_dir(&src).unwrap();
        fs::write(src.join("file"), b"demo").unwrap();
        let parent = (MAX_TREE_DEPTH - 1).to_string();
        assert!(import_verified(&vault, &paths(&[&src]), Some(parent.clone()), &KEY).is_err());
        assert_eq!(load_index(&vault, &KEY).unwrap().entries.len(), MAX_TREE_DEPTH + 1);
        assert_eq!(vault.join("data").read_dir().unwrap().count(), 0);
        assert!(vault_tree::child_depth(&index, Some(&MAX_TREE_DEPTH.to_string())).is_err());
        assert_eq!(vault_tree::child_depth(&index, Some(&parent)).unwrap(), MAX_TREE_DEPTH);
        assert_eq!(vault_tree::child_depth(&index, Some(crate::vault_state::PRIVATE_PARENT)).unwrap(), 0);
        // Simulate an older index that attached a whole subtree at the depth limit.
        let mut old = import_verified(&vault, &paths(&[&src]), None, &KEY).unwrap();
        assert!(vault_tree::move_set(&old, [old.entries[MAX_TREE_DEPTH + 1].id.as_str()], Some(&parent)).is_err());
        old.entries[MAX_TREE_DEPTH + 1].parent = Some(parent);
        let target = base.path().join("export");
        restore(&vault, &old, &old.entries[0], &target, &KEY).unwrap();
        let leaf = (1..MAX_TREE_DEPTH).fold(target, |path, _| path.join("a"));
        assert_eq!(fs::read(leaf.join("nested/file")).unwrap(), b"demo");
    }
}
