import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Group, Panel, Separator } from 'react-resizable-panels'
import { ImportOptionsDialog } from '../components/ImportOptionsDialog'
import { MoveDialog } from '../components/MoveDialog'
import { PasswordDialog } from '../components/PasswordDialog'
import { RecoveryKeyDialog } from '../components/RecoveryKeyDialog'
import { Button } from '../components/ui/button'
import { FolderDialog, VaultContextMenu } from '../components/vault/VaultActions'
import { VaultFileList } from '../components/vault/VaultFileList'
import { VaultPreviewPane } from '../components/vault/VaultPreviewPane'
import { VaultSidebar } from '../components/vault/VaultSidebar'
import { useVaultWorkspace } from '../hooks/useVaultWorkspace'
import { vaultApi } from '../lib/vault-api'
import type { Entry, VaultState } from '../lib/vault-api'

export function VaultPage({ state, onState, onChoose, onLock }: {
  state: VaultState
  onState: (value: VaultState) => void
  onChoose: () => void
  onLock: () => void
}) {
  const files = useVaultWorkspace(state, onState)
  const [passwordDialog, setPasswordDialog] = useState(false)
  const [recoveryDialog, setRecoveryDialog] = useState(false)
  const [folderDialog, setFolderDialog] = useState(false)
  const [moveEntry, setMoveEntry] = useState<Entry | null>(null)
  const entry = files.current
  const preview = entry && files.preview?.id === entry.id ? files.preview : null
  const error = files.error || state.error

  function closePreview() {
    files.closePreview()
    document.querySelector<HTMLElement>('.row.sel .row-action')?.focus({ preventScroll: true })
  }

  return <div className="app">
    <VaultSidebar repository={state.repository} choose={onChoose} lock={onLock}
      changePassword={() => setPasswordDialog(true)} resetRecovery={() => setRecoveryDialog(true)} />
    <main className="main">
      <header>
        <div><small>ENCRYPTED WORKSPACE</small><h1>文件保险箱</h1><p>点文件旁的「预览」查看内容，右键查看更多操作。</p></div>
        <div className="actions">
          <Button variant="vault" className="icon-label" disabled={files.busy} onClick={() => files.pickImport('files')}>
            <Plus size={16} aria-hidden="true" />锁入文件
          </Button>
          <Button variant="vault" className="primary" disabled={files.busy} onClick={() => files.pickImport('folder')}>锁入文件夹</Button>
        </div>
      </header>
      {error && <div className="error" role="alert">{error}</div>}
      <Group orientation="horizontal" className="grid">
        <Panel id="files" defaultSize={preview ? '54%' : '100%'} minSize="300px">
          <VaultFileList entries={files.visibleEntries} selected={files.selected} breadcrumbs={files.breadcrumbs}
            search={files.search} setSearch={files.setSearch} select={files.select} navigate={files.navigateFolder}
            openPreview={files.openPreview} openMenu={files.setMenu} newFolder={() => setFolderDialog(true)}
            move={entry ? () => setMoveEntry(entry) : undefined} importFiles={() => files.pickImport('files')} busy={files.busy} />
        </Panel>
        {preview && <Separator className="resize-handle" />}
        {preview && entry && <Panel id="preview" defaultSize="46%" minSize="300px">
          <VaultPreviewPane entry={entry} preview={preview} close={closePreview}
            openInfo={() => files.showInfo(entry)} openPreview={() => files.openPreview(entry)}
            openFolder={() => files.navigateFolder(entry.id)} restore={() => files.exportEntry(entry)} remove={() => files.remove(entry)} />
        </Panel>}
      </Group>
      <footer>{state.status || '已解锁 · 密钥仅在内存中使用'}</footer>
    </main>
    {passwordDialog && <PasswordDialog onClose={() => setPasswordDialog(false)}
      onChange={async input => { onState(await vaultApi.changePassword(input)) }} />}
    {recoveryDialog && <RecoveryKeyDialog onClose={() => setRecoveryDialog(false)} onRegenerate={vaultApi.regenerateRecovery} />}
    {folderDialog && <FolderDialog close={() => setFolderDialog(false)} create={name => files.run(() => vaultApi.createFolder(name, files.parent))} />}
    {moveEntry && <MoveDialog key={moveEntry.id} entries={state.entries} entry={moveEntry}
      error={error} onClose={() => setMoveEntry(null)}
      onMove={(id, parent) => files.run(() => vaultApi.move(id, parent))} />}
    {files.menu && <VaultContextMenu menu={files.menu} close={() => files.setMenu(null)}
      openPreview={files.openPreview} showInfo={files.showInfo} navigate={files.navigateFolder}
      move={setMoveEntry} restore={files.exportEntry} remove={files.remove} />}
    {files.plan && <ImportOptionsDialog count={files.plan.paths.length} target={files.plan.target}
      onClose={files.closePlan} onConfirm={files.importPlan} />}
  </div>
}
