import type { Entry, FolderId } from './vault-api'

export type SearchScope = 'folder' | 'all'

export function indexVaultEntries(entries: Entry[], locale: string) {
  const folders = new Map<string, Entry>()
  const children = new Map<FolderId, Entry[]>()
  for (const entry of entries) {
    if (entry.is_dir) folders.set(entry.id, entry)
    const key = entry.parent || null
    const siblings = children.get(key)
    if (siblings) siblings.push(entry)
    else children.set(key, [entry])
  }
  // Normalize each filename only on demand, for this snapshot and language.
  const names = new Map<string, string>()
  function matching(parent: FolderId, search: string, scope: SearchScope) {
    const query = search.trim().toLocaleLowerCase(locale)
    const candidates = scope === 'all' && query ? entries : children.get(parent) ?? []
    if (!query) return candidates
    return candidates.filter(entry => {
      let name = names.get(entry.id)
      if (name === undefined) {
        name = entry.name.toLocaleLowerCase(locale)
        names.set(entry.id, name)
      }
      return name.includes(query)
    })
  }
  return { folders, matching }
}

export function vaultFolderLineage(folders: ReadonlyMap<string, Entry>, parent: FolderId) {
  const path: Entry[] = []
  const visited = new Set<string>()
  for (let folder = folders.get(parent ?? ''); folder && !visited.has(folder.id); folder = folders.get(folder.parent ?? '')) {
    visited.add(folder.id)
    path.push(folder)
  }
  return path.reverse()
}
