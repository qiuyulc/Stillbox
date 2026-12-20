import type { Entry } from './vault-api'

export type VaultSortField = 'name' | 'size' | 'date'
export type VaultSort = { field: VaultSortField; direction: 'asc' | 'desc' }

export const defaultVaultSort: VaultSort = { field: 'date', direction: 'desc' }

export function nextVaultSort(previous: VaultSort, field: VaultSortField): VaultSort {
  if (field === previous.field) return { field, direction: previous.direction === 'asc' ? 'desc' : 'asc' }
  return { field, direction: field === 'name' ? 'asc' : 'desc' }
}

export function sortVaultEntries(entries: Entry[], sort: VaultSort, locale: string): Entry[] {
  const cmp = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' }).compare
  const direction = sort.direction === 'asc' ? 1 : -1
  const sortValue = (entry: Entry) => {
    if (sort.field === 'date') return Date.parse(entry.created_at)
    return entry.is_dir ? NaN : entry.size
  }
  return entries.map(entry => ({ entry, value: sort.field === 'name' ? 0 : sortValue(entry) }))
    .sort((a, b) => {
      const name = cmp(a.entry.name, b.entry.name)
      if (sort.field === 'name') return direction * name || cmp(a.entry.id, b.entry.id)
      const hasA = Number.isFinite(a.value)
      const hasB = Number.isFinite(b.value)
      if (hasA !== hasB) return hasA ? -1 : 1
      return (hasA ? direction * (a.value - b.value) : 0) || name || cmp(a.entry.id, b.entry.id)
    })
    .map(({ entry }) => entry)
}
