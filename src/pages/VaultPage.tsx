import { useI18n } from '../lib/i18n'
import { useCallback, useRef, useState } from 'react'
import { LockKeyhole } from 'lucide-react'
import { useMatch, useNavigate } from 'react-router'
import { Group, Panel, Separator } from 'react-resizable-panels'
import { DeleteDialog } from '../components/vault/DeleteDialog'
import { FolderPrivacyDialog } from '../components/vault/FolderPrivacyDialog'
import { subtreeIds } from '../lib/vault-tree'
import { TransferDialog } from '../components/TransferProgress'
import { ImportOptionsDialog } from '../components/ImportOptionsDialog'
import { MoveDialog } from '../components/MoveDialog'
import { PasswordDialog } from '../components/PasswordDialog'
import { RecoveryKeyDialog } from '../components/RecoveryKeyDialog'
import { FolderDialog, VaultContextMenu } from '../components/vault/VaultActions'
import { VaultFileList } from '../components/vault/VaultFileList'
import { VaultPreviewPane } from '../components/vault/VaultPreviewPane'
import { VaultSidebar } from '../components/vault/VaultSidebar'
import { VaultToolbar } from '../components/vault/VaultToolbar'
import { PrivateDirectoryDialog } from '../components/vault/PrivateDirectoryDialog'
import { VaultSettingsPage } from './VaultSettingsPage'
import { useVaultShortcuts } from '../hooks/useVaultShortcuts'
import { useVaultWorkspace } from '../hooks/useVaultWorkspace'
import type { useAppPreferences } from '../hooks/useAppPreferences'
import { vaultApi } from '../lib/vault-api'
import type { Entry, VaultState } from '../lib/vault-api'

export function VaultPage({ state, onState, onChoose, onLock, onSetPrivate, sessionBusy, preferences }: {
  state: VaultState
  onState: (value: VaultState) => void
  onChoose: () => void
  onLock: () => void
  sessionBusy: boolean
  preferences: ReturnType<typeof useAppPreferences>
  onSetPrivate: (value: boolean, password?: string) => Promise<boolean>
}) {
  const { t, message } = useI18n()
  const files = useVaultWorkspace(state, onState)
  const navigate = useNavigate()
  const showingSettings = Boolean(useMatch('/vault/settings'))
  const [settingsDialog, setSettingsDialog] = useState<'password' | 'recovery' | 'private' | null>(null)
  const { bindings } = preferences
  const [folderDialog, setFolderDialog] = useState(false)
  const [moveEntry, setMoveEntry] = useState<Entry | null>(null)
  const [privacyPlan, setPrivacyPlan] = useState<{ entry: Entry; ids: string[] } | null>(null)
  const [deletePlan, setDeletePlan] = useState<{ entry: Entry; ids: string[] } | null>(null)
  const entry = files.current
  const preview = entry && files.preview?.id === entry.id ? files.preview : null
  const error = files.error || state.error
  const searchInput = useRef<HTMLInputElement>(null)
  const openNewFolder = useCallback(() => setFolderDialog(true), [])
  const blocked = sessionBusy || files.busy || Boolean(showingSettings || settingsDialog || folderDialog ||
    moveEntry || deletePlan || privacyPlan || files.plan || files.menu)
  useVaultShortcuts({
    bindings, searchInput, newFolder: openNewFolder, lock: onLock,
    blocked,
  })

  function openSettings() {
    if (files.busy) return
    files.closePreview()
    files.setMenu(null)
    navigate('/vault/settings', { replace: true })
  }

  function openWorkspace() {
    setSettingsDialog(null)
    navigate(state.private_view ? '/vault/private' : '/vault', { replace: true })
  }

  function askDelete(entry: Entry) {
    if (!files.busy) setDeletePlan({ entry, ids: subtreeIds(state.entries, entry) })
  }

  function changePrivacy(entry: Entry) {
    if (files.busy) return
    if (entry.is_dir) setPrivacyPlan({ entry, ids: subtreeIds(state.entries, entry) })
    else void files.changeEntryPrivacy(entry)
  }

  function closePreview() {
    files.closePreview()
    document.querySelector<HTMLElement>('.row.sel .row-action')?.focus({ preventScroll: true })
  }

  return <div className="app">
    <VaultSidebar lockShortcut={bindings.lock} repository={state.repository} privateView={state.private_view} choose={onChoose} lock={onLock}
      showingSettings={showingSettings} openWorkspace={openWorkspace} openSettings={openSettings}
      exitPrivate={() => { void onSetPrivate(false) }} />
    {showingSettings ? <VaultSettingsPage repository={state.repository} privateView={state.private_view}
      preferences={preferences} backup={files.backupVault} backupPath={files.backupPath} backupError={files.backupError} busy={files.busy}
      changePassword={() => setSettingsDialog('password')} resetRecovery={() => setSettingsDialog('recovery')}
      openPrivate={() => setSettingsDialog('private')} /> : <main className="main desktop-main">
      <VaultToolbar privateView={state.private_view} busy={files.busy}
        search={files.search} setSearch={files.setSearch} searchInput={searchInput} shortcuts={bindings}
        importFiles={() => files.pickImport('files')} importFolder={() => files.pickImport('folder')}
        newFolder={openNewFolder} move={entry ? () => setMoveEntry(entry) : undefined} />
      {error && <div className="error" role="alert">{message(error)}</div>}
      <Group orientation="horizontal" className="grid desktop-workspace">
        <Panel id="files" defaultSize={preview ? '54%' : '100%'} minSize="300px">
          <VaultFileList entries={files.visibleEntries} selected={files.selected} breadcrumbs={files.breadcrumbs}
            sort={files.sort} sortBy={files.sortBy} resetSort={files.resetSort} search={files.search} setSearch={files.setSearch} select={files.select} showInfo={files.showInfo} navigate={files.navigateFolder}
            openPreview={files.openPreview} openMenu={files.setMenu} importFiles={() => files.pickImport('files')}
            dropFiles={files.dropImport} allowDrop={!blocked} busy={files.busy} />
        </Panel>
        {preview && <Separator className="resize-handle" />}
        {preview && entry && <Panel id="preview" defaultSize="46%" minSize="300px">
          <VaultPreviewPane entry={entry} preview={preview} close={closePreview}
            openInfo={() => files.showInfo(entry)} openPreview={() => files.openPreview(entry)}
            openFolder={() => files.navigateFolder(entry.id)} restore={() => files.exportEntry(entry)} remove={() => askDelete(entry)}
            privateView={state.private_view} busy={files.busy} changePrivacy={() => changePrivacy(entry)} />
        </Panel>}
      </Group>
      <footer className="desktop-status">
        <LockKeyhole size={12} aria-hidden="true" /><span aria-live="polite">{message(state.status) || t("已解锁 · 密钥仅在内存中使用")}</span>
        <span className="desktop-status-count">{t("{0} 项", files.visibleEntries.length)}</span>
      </footer>
    </main>}
    {showingSettings && settingsDialog === 'private' && <PrivateDirectoryDialog close={() => setSettingsDialog(null)}
      enterPrivate={password => onSetPrivate(true, password)} />}
    {showingSettings && settingsDialog === 'password' && <PasswordDialog onClose={() => setSettingsDialog(null)}
      onChange={async input => { onState(await vaultApi.changePassword(input)) }} />}
    {showingSettings && settingsDialog === 'recovery' && <RecoveryKeyDialog onClose={() => setSettingsDialog(null)} onRegenerate={vaultApi.regenerateRecovery} />}
    {folderDialog && <FolderDialog close={() => setFolderDialog(false)} create={async name => Boolean(await files.run(() => vaultApi.createFolder(name, files.parent), false))} />}
    {moveEntry && <MoveDialog key={moveEntry.id} entries={state.entries} entry={moveEntry} rootLabel={state.private_view ? t("私密目录") : t("保险箱")}
      error={error} onClose={() => setMoveEntry(null)}
      onCreateFolder={async (name, parent) => (await files.run(() => vaultApi.createFolder(name, parent)))?.entries ?? null}
      onMove={(id, parent) => files.run(() => vaultApi.move(id, parent))} />}
    {files.menu && <VaultContextMenu menu={files.menu} close={() => files.setMenu(null)}
      openPreview={files.openPreview} showInfo={files.showInfo} navigate={files.navigateFolder}
      move={setMoveEntry} restore={files.exportEntry} remove={askDelete} />}
    {privacyPlan && <FolderPrivacyDialog name={privacyPlan.entry.name} privateView={state.private_view}
      close={() => setPrivacyPlan(null)} move={() => files.changeEntryPrivacy(privacyPlan.entry, privacyPlan.ids)} />}
    {deletePlan && <DeleteDialog entry={deletePlan.entry} count={deletePlan.ids.length}
      close={() => setDeletePlan(null)} remove={() => files.remove(deletePlan.entry, deletePlan.ids)} />}
    {files.transfer && <TransferDialog update={files.progress} backup={files.transfer === 'backup'} />}
    {files.plan && <ImportOptionsDialog count={files.plan.paths.length} target={files.plan.target} progress={files.progress}
      onClose={files.closePlan} onConfirm={files.importPlan} />}
  </div>
}
