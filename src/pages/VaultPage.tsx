import { useI18n } from '../lib/i18n'
import { useCallback, useRef, useState } from 'react'
import { useMatch, useNavigate } from 'react-router'
import { DeleteDialog } from '../components/vault/DeleteDialog'
import { FolderPrivacyDialog } from '../components/vault/FolderPrivacyDialog'
import { subtreeIds, subtreeIdsFor } from '../lib/vault-tree'
import { TransferDialog } from '../components/TransferProgress'
import { ImportOptionsDialog } from '../components/ImportOptionsDialog'
import { MoveDialog } from '../components/MoveDialog'
import { PasswordDialog } from '../components/PasswordDialog'
import { RecoveryKeyDialog } from '../components/RecoveryKeyDialog'
import { FolderDialog, RenameDialog, VaultContextMenu } from '../components/vault/VaultActions'
import { VaultSidebar } from '../components/vault/VaultSidebar'
import { VaultWorkspaceView } from '../components/vault/VaultWorkspaceView'
import { PrivateDirectoryDialog } from '../components/vault/PrivateDirectoryDialog'
import { VaultSettingsPage } from './VaultSettingsPage'
import { useVaultShortcuts } from '../hooks/useVaultShortcuts'
import { useVaultWorkspace } from '../hooks/useVaultWorkspace'
import type { useAppPreferences } from '../hooks/useAppPreferences'
import { vaultApi } from '../lib/vault-api'
import type { Entry, FolderId, VaultState } from '../lib/vault-api'

type SelectionPlan = { entries: Entry[]; source: FolderId }

export function VaultPage({ state, onState, onChoose, onLock, onSetPrivate, sessionBusy, preferences }: {
  state: VaultState
  onState: (value: VaultState) => void
  onChoose: () => void
  onLock: () => void
  sessionBusy: boolean
  preferences: ReturnType<typeof useAppPreferences>
  onSetPrivate: (value: boolean, password?: string) => Promise<boolean>
}) {
  const { t } = useI18n()
  const files = useVaultWorkspace(state, onState)
  const navigate = useNavigate()
  const showingSettings = Boolean(useMatch('/vault/settings'))
  const [settingsDialog, setSettingsDialog] = useState<'password' | 'recovery' | 'private' | null>(null)
  const { bindings } = preferences
  const [folderDialog, setFolderDialog] = useState(false)
  const [renameEntry, setRenameEntry] = useState<Entry | null>(null)
  const [movePlan, setMovePlan] = useState<SelectionPlan | null>(null)
  const [privacyPlan, setPrivacyPlan] = useState<{ entry: Entry; ids: string[] } | null>(null)
  const [deletePlan, setDeletePlan] = useState<(SelectionPlan & { ids: string[] }) | null>(null)
  const error = files.error || state.error
  const searchInput = useRef<HTMLInputElement>(null)
  const openNewFolder = useCallback(() => setFolderDialog(true), [])
  const blocked = sessionBusy || files.busy || Boolean(showingSettings || settingsDialog || folderDialog ||
    movePlan || renameEntry || deletePlan || privacyPlan || files.plan || files.menu)
  useVaultShortcuts({
    bindings, searchInput, newFolder: openNewFolder, lock: onLock,
    blocked,
  })

  function openSettings() {
    if (files.busy) return
    files.clearSelection()
    files.setMenu(null)
    navigate('/vault/settings', { replace: true })
  }

  function openWorkspace() {
    setSettingsDialog(null)
    navigate(state.private_view ? '/vault/private' : '/vault', { replace: true })
  }

  function planSelection(entries: Entry[]): SelectionPlan | null {
    const source = entries[0]?.parent || null
    if (files.busy || !entries.length || entries.some(entry => (entry.parent || null) !== source)) return null
    return { entries, source }
  }

  function askMove(entries: Entry[]) {
    const plan = planSelection(entries)
    if (plan) setMovePlan(plan)
  }

  function askDelete(entries: Entry[]) {
    const plan = planSelection(entries)
    if (plan) setDeletePlan({ ...plan, ids: subtreeIdsFor(state.entries, entries) })
  }

  function changePrivacy(entry: Entry) {
    if (files.busy) return
    if (entry.is_dir) setPrivacyPlan({ entry, ids: subtreeIds(state.entries, entry) })
    else void files.changeEntryPrivacy(entry)
  }

  return <div className="app">
    <VaultSidebar lockShortcut={bindings.lock} repository={state.repository} privateView={state.private_view} choose={onChoose} lock={onLock}
      showingSettings={showingSettings} openWorkspace={openWorkspace} openSettings={openSettings}
      exitPrivate={() => { void onSetPrivate(false) }} />
    {showingSettings ? <VaultSettingsPage repository={state.repository} privateView={state.private_view}
      preferences={preferences} backup={files.backupVault} backupPath={files.backupPath} backupError={files.backupError} busy={files.busy}
      changePassword={() => setSettingsDialog('password')} resetRecovery={() => setSettingsDialog('recovery')}
      openPrivate={() => setSettingsDialog('private')} /> : <VaultWorkspaceView state={state} files={files} searchInput={searchInput} bindings={bindings}
        blocked={blocked} openNewFolder={openNewFolder} onMove={askMove}
        askDelete={askDelete} changePrivacy={changePrivacy} />}
    {showingSettings && settingsDialog === 'private' && <PrivateDirectoryDialog close={() => setSettingsDialog(null)}
      enterPrivate={password => onSetPrivate(true, password)} />}
    {showingSettings && settingsDialog === 'password' && <PasswordDialog onClose={() => setSettingsDialog(null)}
      onChange={async input => { onState(await vaultApi.changePassword(input)) }} />}
    {showingSettings && settingsDialog === 'recovery' && <RecoveryKeyDialog onClose={() => setSettingsDialog(null)} onRegenerate={vaultApi.regenerateRecovery} />}
    {folderDialog && <FolderDialog close={() => setFolderDialog(false)} create={async name => Boolean(await files.run(() => vaultApi.createFolder(name, files.parent), false))} />}
    {movePlan && <MoveDialog entries={state.entries} items={movePlan.entries} sourceParent={movePlan.source}
      rootLabel={state.private_view ? t("私密目录") : t("保险箱")}
      error={error} onClose={() => setMovePlan(null)}
      onCreateFolder={async (name, parent) => (await files.run(() => vaultApi.createFolder(name, parent)))?.entries ?? null}
      onMove={target => files.moveMany(movePlan.entries, target, movePlan.source)} />}
    {files.menu && <VaultContextMenu menu={files.menu} close={() => files.setMenu(null)}
      openPreview={files.openPreview} showInfo={files.showInfo} navigate={files.navigateFolder}
      move={entry => askMove([entry])} restore={files.exportEntry} rename={setRenameEntry} remove={entry => askDelete([entry])}
      moveBatch={() => askMove(files.selectedEntries)} removeBatch={() => askDelete(files.selectedEntries)} />}
    {renameEntry && <RenameDialog key={renameEntry.id} entry={renameEntry} close={() => setRenameEntry(null)}
      rename={name => files.rename(renameEntry, name)} />}
    {privacyPlan && <FolderPrivacyDialog name={privacyPlan.entry.name} privateView={state.private_view}
      close={() => setPrivacyPlan(null)} move={() => files.changeEntryPrivacy(privacyPlan.entry, privacyPlan.ids)} />}
    {deletePlan && <DeleteDialog entries={deletePlan.entries} count={deletePlan.ids.length}
      close={() => setDeletePlan(null)} remove={() => files.removeMany(deletePlan.entries, deletePlan.ids, deletePlan.source)} />}
    {files.transfer && <TransferDialog update={files.progress} backup={files.transfer === 'backup'} />}
    {files.plan && <ImportOptionsDialog count={files.plan.paths.length} target={files.plan.target} progress={files.progress}
      onClose={files.closePlan} onConfirm={files.importPlan} />}
  </div>
}
