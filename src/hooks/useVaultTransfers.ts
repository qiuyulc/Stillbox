import type { UiMessage } from '../lib/i18n/messages'
import { useRef, useState } from 'react'
import type { Dispatch, RefObject, SetStateAction } from 'react'
import { useI18n } from '../lib/i18n'
import { importSources } from '../lib/import-names'
import { errorMessage, vaultApi } from '../lib/vault-api'
import type { Entry, FolderId, TransferUpdate, VaultState } from '../lib/vault-api'

export type ImportKind = 'files' | 'folder'
export type ImportReceipt = { status: VaultState['status']; warning: UiMessage }
type ImportPlan = { paths: string[]; parent: FolderId; target: string; repository: string; privateView: boolean }

type TransferOptions = {
  state: VaultState
  parent: FolderId
  current: Entry | undefined
  alive: RefObject<boolean>
  pending: RefObject<boolean>
  setBusy: Dispatch<SetStateAction<boolean>>
  setError: Dispatch<SetStateAction<UiMessage>>
  onState: (value: VaultState) => void
  run: (action: () => Promise<VaultState>) => Promise<VaultState | null>
}

export function useVaultTransfers({
  state, parent, current, alive, pending, setBusy, setError, onState, run,
}: TransferOptions) {
  const { t } = useI18n()
  const picking = useRef(false)
  const [plan, setPlan] = useState<ImportPlan | null>(null)
  const [progress, setProgress] = useState<TransferUpdate | null>(null)
  const [transfer, setTransfer] = useState<'export' | 'backup' | null>(null)
  const [backupPath, setBackupPath] = useState('')
  const [backupError, setBackupError] = useState<UiMessage>(null)
  const generation = useRef(0)
  function startProgress() {
    const current = ++generation.current
    setProgress(null)
    return (update: TransferUpdate) => {
      if (alive.current && generation.current === current) setProgress(update)
    }
  }

  function endProgress() {
    generation.current++
    if (alive.current) setProgress(null)
  }

  function prepareImport(paths: string[], target: Entry | undefined) {
    const unique = [...new Set(paths.filter(path => path.length > 0))]
    if (!unique.length || !alive.current || pending.current || plan) return
    setPlan({
      paths: unique, parent: target?.id ?? null,
      target: target?.name ?? (state.private_view ? t("私密目录") : t("全部文件")),
      repository: state.repository, privateView: state.private_view,
    })
  }

  function dropImport(paths: string[]) {
    if (picking.current) return
    // Dropping on the list always means the open directory, not a highlighted row.
    prepareImport(paths, state.entries.find(entry => entry.id === parent && entry.is_dir))
  }

  async function pickImport(kind: ImportKind) {
    if (picking.current || pending.current || plan) return
    picking.current = true
    try {
      const result = kind === 'files' ? await vaultApi.pickFiles() : await vaultApi.pickFolder()
      const paths = Array.isArray(result) ? result : result ? [result] : []
      const target = current?.is_dir ? current : state.entries.find(entry => entry.id === parent && entry.is_dir)
      prepareImport(paths, target)
    } catch (reason) {
      if (alive.current) setError(errorMessage(reason))
    } finally {
      picking.current = false
    }
  }

  async function importPlan(moveOriginals: boolean, names: string[]): Promise<ImportReceipt> {
    if (!plan || pending.current) throw t("已有操作正在进行，请稍后重试。")
    pending.current = true
    setBusy(true)
    setError(null)
    const report = startProgress()
    try {
      const next = await vaultApi.import(importSources(plan.paths, names), plan.parent, moveOriginals, plan.repository, plan.privateView, report)
      if (alive.current) onState(next)
      return { status: next.status, warning: next.error }
    } finally {
      pending.current = false
      endProgress()
      if (alive.current) setBusy(false)
    }
  }

  async function exportEntry(entry: Entry) {
    if (pending.current || picking.current) return
    picking.current = true
    try {
      const folder = entry.is_dir ? await vaultApi.pickExportFolder() : null
      const target = entry.is_dir ? folder && folder + '/' + entry.name : await vaultApi.pickExportFile(entry.name)
      if (!target || !alive.current || pending.current) return
      const report = startProgress()
      setTransfer('export')
      try {
        await run(() => vaultApi.export(entry.id, target, state.repository, state.private_view, report))
      } finally {
        endProgress()
        if (alive.current) setTransfer(null)
      }
    } catch (reason) {
      if (alive.current) setError(errorMessage(reason))
    } finally {
      picking.current = false
    }
  }

  async function backupVault() {
    if (pending.current || picking.current) return
    picking.current = true
    setBackupError(null)
    try {
      const parent = await vaultApi.pickBackupDirectory(false)
      if (!parent || !alive.current || pending.current) return
      pending.current = true
      setBusy(true)
      setBackupPath('')
      const report = startProgress()
      setTransfer('backup')
      try {
        const path = await vaultApi.backupVault(parent, state.repository, report)
        if (alive.current) setBackupPath(path)
      } finally {
        pending.current = false
        endProgress()
        if (alive.current) { setBusy(false); setTransfer(null) }
      }
    } catch (reason) {
      if (alive.current) setBackupError(errorMessage(reason))
    } finally {
      picking.current = false
    }
  }

  return {
    plan, closePlan: () => setPlan(null), pickImport, dropImport, importPlan, exportEntry,
    progress, transfer, backupVault, backupPath, backupError,
  }
}
