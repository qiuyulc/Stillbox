import type { MessageCode, UiMessage } from '../lib/i18n/messages'
import { useI18n } from '../lib/i18n'
import { useEffect, useMemo, useRef, useState } from 'react'
import { defaultVaultSort, nextVaultSort, sortVaultEntries } from '../lib/vault-sort'
import type { VaultSortField } from '../lib/vault-sort'
import { indexVaultEntries, vaultFolderLineage } from '../lib/vault-search'
import type { SearchScope } from '../lib/vault-search'
import { canPreview } from '../lib/preview-formats'
import { errorMessage, vaultApi } from '../lib/vault-api'
import type { Entry, FolderId, Preview, VaultState } from '../lib/vault-api'
import { useVaultTransfers } from './useVaultTransfers'
import { selectVisible } from '../lib/vault-selection'
import type { SelectionGesture } from '../lib/vault-selection'

export type PreviewState =
  | { id: string; kind: 'info' | 'loading' }
  | { id: string; kind: 'error'; content: UiMessage }
  | ({ id: string } & Preview)

export type FileMenu = { entry: Entry; x: number; y: number; batch?: boolean }

// Keep warnings and any message requiring follow-up visible until the next action.
const briefSuccess = new Set<MessageCode>([
  'transfer_cancelled', 'folder_created', 'renamed', 'moved', 'entries_moved', 'entries_deleted',
  'file_made_private', 'file_made_public', 'folder_made_private', 'folder_made_public',
])

function useWorkspaceStatus(status: VaultState['status']) {
  const [dismissal, setDismissal] = useState<{ notice: VaultState['status']; hidden: boolean }>()
  const transient = status !== null && briefSuccess.has(status.code)
  useEffect(() => {
    if (!transient) return
    const fade = window.setTimeout(() => setDismissal({ notice: status, hidden: false }), 3300)
    const hide = window.setTimeout(() => setDismissal({ notice: status, hidden: true }), 3500)
    return () => {
      window.clearTimeout(fade)
      window.clearTimeout(hide)
    }
  }, [status, transient])
  const dismissing = transient && dismissal?.notice === status
  const notice = dismissing && dismissal.hidden ? null : status
  return { notice, success: transient && !!notice, fading: dismissing && !!notice }
}

export function useVaultWorkspace(state: VaultState, onState: (value: VaultState) => void) {
  const { t, locale } = useI18n()
  const [parent, setParent] = useState<FolderId>(null)
  const [selection, setSelection] = useState<ReadonlySet<string>>(() => new Set())
  const selectionAnchor = useRef<string | null>(null)
  const [preview, setPreview] = useState<PreviewState | null>(null)
  const [search, setSearchValue] = useState('')
  const [searchScope, setScope] = useState<SearchScope>('folder')
  const hasSearch = Boolean(search.trim())
  const searchingAll = searchScope === 'all' && hasSearch
  const [sort, setSort] = useState(defaultVaultSort)
  const [menu, setMenu] = useState<FileMenu | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<UiMessage>(null)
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

  const { folders, matching } = useMemo(() => indexVaultEntries(state.entries, locale), [state.entries, locale])
  const matches = useMemo(() => matching(parent, search, searchScope), [matching, parent, search, searchScope])
  const visibleEntries = useMemo(() => sortVaultEntries(matches, sort, locale), [matches, sort, locale])

  const selectedEntries = useMemo(() => visibleEntries.filter(entry => selection.has(entry.id)), [visibleEntries, selection])
  const current = selectedEntries.length === 1 ? selectedEntries[0] : undefined
  const selected = current?.id ?? null

  function sortBy(field: VaultSortField) {
    setSort(previous => nextVaultSort(previous, field))
  }

  function resetSort() { setSort(defaultVaultSort) }

  const rootLabel = state.private_view ? t("私密目录") : t("全部文件")
  const breadcrumbs = useMemo(() => [
    { id: null, label: rootLabel },
    ...vaultFolderLineage(folders, parent).map(folder => ({ id: folder.id, label: folder.name })),
  ], [folders, parent, rootLabel])
  const resultLocations = useMemo(() => {
    if (!hasSearch) return undefined
    const locations = new Map<FolderId, string>()
    for (const entry of visibleEntries) {
      const folderId = entry.parent || null
      if (!locations.has(folderId)) {
        locations.set(folderId, [rootLabel, ...vaultFolderLineage(folders, folderId).map(folder => folder.name)].join(' / '))
      }
    }
    return locations
  }, [hasSearch, visibleEntries, folders, rootLabel])

  function closePreview(exit?: Promise<unknown>) {
    // Invalidate pending reads immediately, even while the previous frame fades out.
    const request = ++previewRequest.current
    function clear() {
      if (request === previewRequest.current) setPreview(null)
    }
    if (exit) void exit.then(clear, clear)
    else clear()
  }

  function clearSelection() {
    closePreview()
    selectionAnchor.current = null
    setSelection(new Set())
  }

  function setSearch(value: string) {
    if (value !== search) clearSelection()
    setSearchValue(value)
  }

  function setSearchScope(scope: SearchScope) {
    if (scope === searchScope) return
    clearSelection()
    setMenu(null)
    setScope(scope)
  }

  function anchorRow(entry: Entry) { selectionAnchor.current = entry.id }

  function select(entry: Entry) {
    if (entry.id !== selected) closePreview()
    anchorRow(entry)
    setSelection(new Set([entry.id]))
  }

  function selectRow(entry: Entry, gesture: SelectionGesture) {
    closePreview()
    const anchor = selectionAnchor.current
    const ids = visibleEntries.map(item => item.id)
    if (gesture === 'toggle' || !anchor || !ids.includes(anchor)) anchorRow(entry)
    setSelection(previous => selectVisible(ids, previous, anchor, entry.id, gesture))
  }

  function selectAll() {
    closePreview()
    selectionAnchor.current = visibleEntries[0]?.id ?? null
    setSelection(new Set(visibleEntries.map(entry => entry.id)))
  }

  function navigateFolder(id: FolderId) {
    clearSelection()
    setSearchValue('')
    setParent(id)
  }

  function restoreSearch(folder: FolderId, query: string, scope: SearchScope) {
    clearSelection()
    setMenu(null)
    setParent(folder && folders.has(folder) ? folder : null)
    setSearchValue(query)
    setScope(scope)
  }

  function showInfo(entry: Entry) {
    previewRequest.current++
    anchorRow(entry)
    setSelection(new Set([entry.id]))
    setPreview({ id: entry.id, kind: 'info' })
  }

  async function openPreview(entry: Entry) {
    if (!canPreview(entry)) { showInfo(entry); return }
    const request = ++previewRequest.current
    anchorRow(entry)
    setSelection(new Set([entry.id]))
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
    setError(null)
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
      setSelection(previous => new Set([...previous].filter(id => id !== entry.id)))
      setPreview(currentPreview => currentPreview?.id === entry.id ? null : currentPreview)
    }
    return true
  }

  async function rename(entry: Entry, name: string) {
    const next = await run(() => vaultApi.rename(entry, name, state.repository, state.private_view), false)
    if (next && alive.current && selected === entry.id && preview?.id === entry.id) showInfo(entry)
    return Boolean(next)
  }

  async function moveMany(entries: Entry[], target: FolderId, source: FolderId) {
    const ids = entries.map(entry => entry.id)
    const next = await run(() => vaultApi.moveMany(ids, target, state.repository, state.private_view, source))
    if (next && alive.current) clearSelection()
    return next
  }

  async function removeMany(entries: Entry[], expectedIds: string[], source: FolderId) {
    const ids = entries.map(entry => entry.id)
    const next = await run(
      () => vaultApi.deleteMany(ids, expectedIds, state.repository, state.private_view, source), false,
    )
    if (!next) throw new Error(t("已有操作正在进行，请稍后重试。"))
    if (alive.current) clearSelection()
  }

  const feedback = useWorkspaceStatus(state.status)
  const transfers = useVaultTransfers({ state, parent, current, alive, pending, setBusy, setError, onState, run })

  return {
    parent, current, selectedEntries, visibleEntries, breadcrumbs, preview, search, setSearch, searchScope, setSearchScope, searchingAll, resultLocations, sort, sortBy, resetSort, menu, setMenu,
    rename, moveMany, removeMany, changeEntryPrivacy, anchorRow, select, selectRow, selectAll, clearSelection,
    navigateFolder, restoreSearch, showInfo, openPreview, closePreview, run, busy, error,
    ...transfers, feedback,
  }
}
