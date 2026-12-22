import type { Entry, FolderId } from './vault-api'

export type SearchScope = 'folder' | 'all'

export function matchingVaultEntries(entries: Entry[], parent: FolderId, search: string, scope: SearchScope, locale: string) {
  const query = search.trim().toLocaleLowerCase(locale)
  const searchAll = scope === 'all' && query.length > 0
  return entries.filter(entry => (searchAll || (entry.parent || null) === parent) &&
    (!query || entry.name.toLocaleLowerCase(locale).includes(query)))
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
