import { useI18n } from '../lib/i18n'
import { useEffect, useMemo, useRef, useState } from 'react'
import { defaultVaultSort, nextVaultSort, sortVaultEntries } from '../lib/vault-sort'
import type { VaultSortField } from '../lib/vault-sort'
import { canPreview } from '../lib/preview-formats'
import { errorMessage, vaultApi } from '../lib/vault-api'
import type { Entry, FolderId, Preview, VaultState } from '../lib/vault-api'
import { useVaultTransfers } from './useVaultTransfers'

export type PreviewState =
  | { id: string; kind: 'info' | 'loading' }
  | { id: string; kind: 'error'; content: string }
  | ({ id: string } & Preview)

export type FileMenu = { entry: Entry; x: number; y: number }

export function useVaultWorkspace(state: VaultState, onState: (value: VaultState) => void) {
  const { t, locale } = useI18n()
  const [parent, setParent] = useState<FolderId>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [preview, setPreview] = useState<PreviewState | null>(null)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState(defaultVaultSort)
  const [menu, setMenu] = useState<FileMenu | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)
  const previewRequest = useRef(0)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    const close = () => setMenu(null)
    window.addEventListener('mousedown', close)
    window.addEventListener('scroll', close, true)
    return () => {
      alive.current = false
      previewRequest.current++
      window.removeEventListener('mousedown', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [])

  const current = state.entries.find(entry => entry.id === selected)
  const visibleEntries = useMemo(() => {
    const query = search.toLocaleLowerCase(locale)
    const matching = state.entries.filter(entry => (entry.parent || null) === parent &&
      (!query || entry.name.toLocaleLowerCase(locale).includes(query)))
    return sortVaultEntries(matching, sort, locale)
  }, [state.entries, parent, search, sort, locale])

  function sortBy(field: VaultSortField) {
    setSort(previous => nextVaultSort(previous, field))
  }

  function resetSort() { setSort(defaultVaultSort) }

  const breadcrumbs = useMemo(() => {
    const folders = new Map(state.entries.filter(entry => entry.is_dir).map(entry => [entry.id, entry]))
    const visited = new Set<string>()
    const path: { id: FolderId; label: string }[] = []
    for (let folder = folders.get(parent ?? ''); folder && !visited.has(folder.id); folder = folders.get(folder.parent ?? '')) {
      visited.add(folder.id)
      path.push({ id: folder.id, label: folder.name })
    }
    return [{ id: null, label: state.private_view ? t("私密目录") : t("全部文件") }, ...path.reverse()]
  }, [state.entries, state.private_view, parent, t])

  function closePreview() {
    previewRequest.current++
    setPreview(null)
  }

  function select(entry: Entry) {
    if (entry.id !== selected) closePreview()
    setSelected(entry.id)
  }

  function navigateFolder(id: FolderId) {
    closePreview()
    setSelected(null)
    setSearch('')
    setParent(id)
  }

  function showInfo(entry: Entry) {
    previewRequest.current++
    setSelected(entry.id)
    setPreview({ id: entry.id, kind: 'info' })
  }

  async function openPreview(entry: Entry) {
    if (!canPreview(entry)) { showInfo(entry); return }
    const request = ++previewRequest.current
    setSelected(entry.id)
    setPreview({ id: entry.id, kind: 'loading' })
    try {
      const result = await vaultApi.preview(entry.id)
      if (request === previewRequest.current) setPreview({ ...result, id: entry.id })
    } catch (reason) {
      if (request === previewRequest.current) setPreview({ id: entry.id, kind: 'error', content: errorMessage(reason) })
    }
  }

  async function run(action: () => Promise<VaultState>, reportError = true) {
    if (pending.current) return null
    pending.current = true
    setBusy(true)
    setError('')
    try {
      const next = await action()
      if (alive.current) onState(next)
      return next
    } catch (reason) {
      if (!reportError) throw reason
      if (alive.current) setError(errorMessage(reason))
      return null
    } finally {
      pending.current = false
      if (alive.current) setBusy(false)
    }
  }

  async function changeEntryPrivacy(entry: Entry, expectedIds?: string[]) {
    if (!await run(() => vaultApi.setEntryPrivate(entry.id, !state.private_view, state.repository, expectedIds), !entry.is_dir)) return false
    if (alive.current) {
      previewRequest.current++
      setSelected(currentId => currentId === entry.id ? null : currentId)
      setPreview(currentPreview => currentPreview?.id === entry.id ? null : currentPreview)
    }
    return true
  }

  async function rename(entry: Entry, name: string) {
    const next = await run(() => vaultApi.rename(entry, name, state.repository, state.private_view), false)
    if (next && alive.current && selected === entry.id && preview?.id === entry.id) showInfo(entry)
    return Boolean(next)
  }

  async function remove(entry: Entry, expectedIds: string[]) {
    setError('')
    const next = await vaultApi.delete(entry.id, state.repository, expectedIds)
    if (!alive.current) return
    onState(next)
    previewRequest.current++
    setSelected(currentId => currentId && expectedIds.includes(currentId) ? null : currentId)
    setPreview(currentPreview => currentPreview && expectedIds.includes(currentPreview.id) ? null : currentPreview)
  }

  const transfers = useVaultTransfers({ state, parent, current, alive, pending, setBusy, setError, onState, run })

  return {
    parent, selected, current, visibleEntries, breadcrumbs, preview, search, setSearch, sort, sortBy, resetSort, menu, setMenu,
    rename, remove, changeEntryPrivacy, select, navigateFolder, showInfo, openPreview, closePreview, run, busy, error,
    ...transfers,
  }
}
