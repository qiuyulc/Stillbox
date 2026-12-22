use crate::{
    repositories::startup_repository, vault_storage::read_meta, video_preview::ChunkOffsets,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    path::PathBuf,
    sync::{Arc, Mutex},
};
use tauri::State;
use zeroize::{Zeroize, Zeroizing};

pub(crate) const PRIVATE_PARENT: &str = "stillbox:private";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub(crate) struct VaultMeta {
    pub(crate) version: u32,
    pub(crate) password_salt: Vec<u8>,
    pub(crate) recovery_salt: Vec<u8>,
    pub(crate) password_nonce: Vec<u8>,
    pub(crate) recovery_nonce: Vec<u8>,
    pub(crate) wrapped_dek_password: Vec<u8>,
    pub(crate) wrapped_dek_recovery: Vec<u8>,
    pub(crate) created_at: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub(crate) struct VaultEntry {
    pub(crate) id: String,
    pub(crate) name: String,
    pub(crate) parent: Option<String>,
    pub(crate) is_dir: bool,
    pub(crate) size: u64,
    pub(crate) created_at: String,
    pub(crate) storage_name: Option<String>,
}
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub(crate) struct VaultIndex {
    pub(crate) entries: Vec<VaultEntry>,
}

pub(crate) struct Backend {
    pub(crate) repository: PathBuf,
    pub(crate) meta: Option<VaultMeta>,
    pub(crate) key: Option<Zeroizing<[u8; 32]>>,
    pub(crate) index: Option<VaultIndex>,
    pub(crate) private_view: bool,
    pub(crate) status: String,
    pub(crate) error: String,
    pub(crate) recovery_code: Option<RecoveryPhrase>,
    pub(crate) video_chunks: HashMap<String, ChunkOffsets>,
    pub(crate) preview_generation: u64,
    pub(crate) http_tokens: HashMap<String, String>,
}
impl Backend {
    pub(crate) fn new() -> Self {
        let repository = startup_repository();
        let meta = read_meta(&repository).ok();
        Self {
            repository,
            meta,
            key: None,
            index: None,
            private_view: false,
            status: String::new(),
            error: String::new(),
            recovery_code: None,
            video_chunks: HashMap::new(),
            preview_generation: 0,
            http_tokens: HashMap::new(),
        }
    }
    pub(crate) fn clear_messages(&mut self) {
        self.status.clear();
        self.error.clear();
    }
    pub(crate) fn locked(&mut self) {
        self.preview_generation = self.preview_generation.wrapping_add(1);
        if let Some(key) = self.key.as_mut() {
            key.zeroize();
        }
        self.key = None;
        self.index = None;
        self.private_view = false;
        self.recovery_code = None;
        self.http_tokens.clear();
        self.video_chunks.clear();
    }
    pub(crate) fn snapshot(&self) -> UiState {
        let unlocked = self.key.is_some();
        let private_view = unlocked && self.private_view;
        let entries = match self.index.as_ref().filter(|_| unlocked) {
            Some(index) => {
                let private = private_ids(index);
                index
                    .entries
                    .iter()
                    .filter(|entry| private.contains(entry.id.as_str()) == private_view)
                    .cloned()
                    .map(|mut entry| {
                        if private_view && entry.parent.as_deref() == Some(PRIVATE_PARENT) {
                            entry.parent = None;
                        }
                        entry
                    })
                    .collect()
            }
            None => Vec::new(),
        };
        UiState {
            screen: if unlocked {
                "vault".into()
            } else if self.recovery_code.is_some() {
                "recovery".into()
            } else if self.meta.is_some() {
                "login".into()
            } else {
                "setup".into()
            },
            repository: self.repository.display().to_string(),
            unlocked,
            private_view,
            entries,
            recovery_code: self
                .recovery_code
                .as_ref()
                .map(|phrase| phrase.0.to_string()),
            status: self.status.clone(),
            error: self.error.clone(),
        }
    }

    pub(crate) fn switch_directory_view(&mut self, private: bool) -> Result<UiState, String> {
        if self.key.is_none() || self.index.is_none() {
            return Err("请先解锁保险箱".into());
        }
        if self.private_view != private {
            self.preview_generation = self.preview_generation.wrapping_add(1);
            self.http_tokens.clear();
            self.video_chunks.clear();
        }
        self.private_view = private;
        self.clear_messages();
        self.status = if private {
            "已进入私密目录"
        } else {
            "已返回普通文件"
        }
        .into();
        Ok(self.snapshot())
    }

    pub(crate) fn scoped_entry(&self, id: &str) -> Option<&VaultEntry> {
        self.key.as_ref()?;
        let index = self.index.as_ref()?;
        if id == PRIVATE_PARENT {
            return None;
        }
        let entry = index.entries.iter().find(|entry| entry.id == id)?;
        (belongs_to_private(index, entry) == Some(self.private_view)).then_some(entry)
    }

    pub(crate) fn resolve_directory(&self, id: Option<String>) -> Result<Option<String>, String> {
        if self.key.is_none() || self.index.is_none() {
            return Err("请先解锁保险箱".into());
        }
        match id {
            None => Ok(self.private_view.then(|| PRIVATE_PARENT.to_string())),
            Some(id) if self.scoped_entry(&id).is_some_and(|folder| folder.is_dir) => Ok(Some(id)),
            Some(_) => Err("目标文件夹不在当前目录视图".into()),
        }
    }

    pub(crate) fn refresh_meta(&mut self) {
        self.meta = read_meta(&self.repository).ok();
    }
}

#[derive(Debug, Clone, Serialize)]
pub(crate) struct UiState {
    pub(crate) screen: String,
    pub(crate) repository: String,
    pub(crate) unlocked: bool,
    pub(crate) private_view: bool,
    pub(crate) entries: Vec<VaultEntry>,
    pub(crate) recovery_code: Option<String>,
    pub(crate) status: String,
    pub(crate) error: String,
}
// Kept only in memory and serialized to the requesting window once after rotation.
pub(crate) struct RecoveryPhrase(pub(crate) Zeroizing<String>);
impl Serialize for RecoveryPhrase {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(self.0.as_str())
    }
}

#[derive(Debug, Serialize)]
pub(crate) struct PreviewResult {
    pub(crate) kind: String,
    pub(crate) content: String,
    pub(crate) name: String,
}

#[tauri::command]
pub(crate) fn get_state(state: State<'_, Arc<Mutex<Backend>>>) -> UiState {
    state.lock().unwrap().snapshot()
}

pub(crate) fn collect_descendant_ids(index: &VaultIndex, root: &str) -> Vec<String> {
    let mut ids = vec![root.to_string()];
    let mut changed = true;
    while changed {
        changed = false;
        for e in &index.entries {
            if let Some(parent) = &e.parent {
                if ids.contains(parent) && !ids.contains(&e.id) {
                    ids.push(e.id.clone());
                    changed = true;
                }
            }
        }
    }
    ids
}
pub(crate) fn belongs_to_private(index: &VaultIndex, entry: &VaultEntry) -> Option<bool> {
    let mut parent = entry.parent.as_deref();
    let mut remaining = index.entries.len();
    while let Some(id) = parent {
        if id == PRIVATE_PARENT {
            return Some(true);
        }
        if remaining == 0 {
            return None;
        }
        remaining -= 1;
        parent = index
            .entries
            .iter()
            .find(|candidate| candidate.id == id)?
            .parent
            .as_deref();
    }
    Some(false)
}

pub(crate) fn subtree_ids<'a>(index: &'a VaultIndex, root: &'a str) -> HashSet<&'a str> {
    let mut children: HashMap<&str, Vec<&str>> = HashMap::new();
    for entry in &index.entries {
        if let Some(parent) = entry.parent.as_deref() {
            children.entry(parent).or_default().push(entry.id.as_str());
        }
    }
    let mut subtree = HashSet::new();
    let mut pending = vec![root];
    while let Some(parent) = pending.pop() {
        if subtree.insert(parent) {
            if let Some(branch) = children.get(parent) {
                pending.extend(branch.iter().copied());
            }
        }
    }
    subtree
}

fn private_ids(index: &VaultIndex) -> HashSet<&str> {
    let mut private = subtree_ids(index, PRIVATE_PARENT);
    private.remove(PRIVATE_PARENT);
    private
}
