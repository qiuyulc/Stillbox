use crate::messages::Message;
// Transient views of the encrypted index. Never persisted or reused across commits.
use crate::vault_state::{VaultEntry, VaultIndex, PRIVATE_PARENT};
use std::collections::{HashMap, HashSet};

pub(crate) const MAX_TREE_DEPTH: usize = 96;

pub(crate) fn check_depth(depth: usize) -> Result<(), Message> {
    if depth > MAX_TREE_DEPTH {
        return Err(Message::TreeTooDeep);
    }
    Ok(())
}

// The first real entry in either view is at depth zero. Resolve the destination
// against the latest index, including parents outside the imported subtree.
pub(crate) fn child_depth<'a>(
    index: &'a VaultIndex,
    mut parent: Option<&'a str>,
) -> Result<usize, Message> {
    if matches!(parent, None | Some(PRIVATE_PARENT)) {
        return Ok(0);
    }
    let folders: HashMap<_, _> = index
        .entries
        .iter()
        .filter(|e| e.is_dir)
        .map(|e| (e.id.as_str(), e.parent.as_deref()))
        .collect();
    let mut depth = 0;
    while let Some(id) = parent {
        if id == PRIVATE_PARENT {
            break;
        }
        depth += 1;
        check_depth(depth)?;
        parent = *folders.get(id).ok_or(Message::DestinationMissing)?;
    }
    Ok(depth)
}

pub(crate) type Children<'a> = HashMap<&'a str, Vec<&'a VaultEntry>>;

pub(crate) fn children(index: &VaultIndex) -> Children<'_> {
    let mut result = Children::new();
    for entry in &index.entries {
        if let Some(parent) = entry.parent.as_deref() {
            result.entry(parent).or_default().push(entry);
        }
    }
    result
}

// Iterative traversal also handles legacy trees deeper than the current write limit.
pub(crate) fn descendants<'a>(
    index: &'a VaultIndex,
    roots: impl IntoIterator<Item = &'a str>,
) -> (HashSet<&'a str>, usize) {
    let children = children(index);
    let mut pending: Vec<_> = roots.into_iter().map(|id| (id, 0)).collect();
    let mut ids = HashSet::new();
    let mut height = 0;
    while let Some((id, level)) = pending.pop() {
        if !ids.insert(id) {
            continue;
        }
        height = height.max(level);
        if let Some(branch) = children.get(id) {
            pending.extend(branch.iter().map(|entry| (entry.id.as_str(), level + 1)));
        }
    }
    (ids, height)
}

pub(crate) fn move_set<'a>(
    index: &'a VaultIndex,
    roots: impl IntoIterator<Item = &'a str>,
    target: Option<&str>,
) -> Result<HashSet<String>, Message> {
    let (ids, height) = descendants(index, roots);
    if target.is_some_and(|id| ids.contains(id)) {
        return Err(Message::MoveCycle);
    }
    check_depth(child_depth(index, target)? + height)?;
    Ok(ids.into_iter().map(str::to_owned).collect())
}
