import { useI18n } from '../lib/i18n'
import { useEffect, useMemo, useRef, useState } from 'react'
import { errorMessage, vaultApi } from '../lib/vault-api'
import type { Entry, FolderId, Preview, VaultState } from '../lib/vault-api'

export type PreviewState =
  | { id: string; kind: 'info' | 'loading' }
  | { id: string; kind: 'error'; content: string }
  | ({ id: string } & Preview)

export type FileMenu = { entry: Entry; x: number; y: number }
export type ImportKind = 'files' | 'folder'
type ImportPlan = { paths: string[]; parent: FolderId; target: string; repository: string; privateView: boolean }

export function useVaultWorkspace(state: VaultState, onState: (value: VaultState) => void) {
  const { t } = useI18n()
  const [parent, setParent] = useState<FolderId>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [preview, setPreview] = useState<PreviewState | null>(null)
  const [search, setSearch] = useState('')
  const [menu, setMenu] = useState<FileMenu | null>(null)
  const [plan, setPlan] = useState<ImportPlan | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)
  const picking = useRef(false)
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
    const query = search.toLocaleLowerCase()
    return state.entries.filter(entry => (entry.parent || null) === parent &&
      (!query || entry.name.toLocaleLowerCase().includes(query)))
  }, [state.entries, parent, search])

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
    if (entry.is_dir) return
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

  async function pickImport(kind: ImportKind) {
    if (picking.current || pending.current) return
    picking.current = true
    try {
      const result = kind === 'files' ? await vaultApi.pickFiles() : await vaultApi.pickFolder()
      const paths = Array.isArray(result) ? result : result ? [result] : []
      if (!paths.length || !alive.current) return
      const target = current?.is_dir ? current : state.entries.find(entry => entry.id === parent && entry.is_dir)
      setPlan({ paths, parent: target?.id ?? null, target: target?.name ?? (state.private_view ? t("私密目录") : t("全部文件")), repository: state.repository, privateView: state.private_view })
    } catch (reason) {
      if (alive.current) setError(errorMessage(reason))
    } finally {
      picking.current = false
    }
  }

  async function importPlan(moveOriginals: boolean) {
    if (!plan) return
    setError('')
    const next = await vaultApi.import(plan.paths, plan.parent, moveOriginals, plan.repository, plan.privateView)
    if (alive.current) onState(next)
  }

  async function exportEntry(entry: Entry) {
    if (pending.current) return
    try {
      if (entry.is_dir) {
        const folder = await vaultApi.pickExportFolder()
        if (folder && alive.current) await run(() => vaultApi.export(entry.id, folder + '/' + entry.name))
      } else {
        const target = await vaultApi.pickExportFile(entry.name)
        if (target && alive.current) await run(() => vaultApi.export(entry.id, target))
      }
    } catch (reason) {
      if (alive.current) setError(errorMessage(reason))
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

  async function remove(entry: Entry, expectedIds: string[]) {
    setError('')
    const next = await vaultApi.delete(entry.id, state.repository, expectedIds)
    if (!alive.current) return
    onState(next)
    previewRequest.current++
    setSelected(currentId => currentId && expectedIds.includes(currentId) ? null : currentId)
    setPreview(currentPreview => currentPreview && expectedIds.includes(currentPreview.id) ? null : currentPreview)
  }

  return {
    parent, selected, current, visibleEntries, breadcrumbs, preview, search, setSearch, menu, setMenu, plan,
    closePlan: () => setPlan(null), pickImport, importPlan, exportEntry, remove, changeEntryPrivacy, select, navigateFolder,
    showInfo, openPreview, closePreview, run, busy, error,
  }
}
