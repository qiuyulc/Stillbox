import { LockKeyhole } from 'lucide-react'
import { Group, Panel, Separator } from 'react-resizable-panels'
import type { RefObject } from 'react'
import type { useVaultWorkspace } from '../../hooks/useVaultWorkspace'
import { useI18n } from '../../lib/i18n'
import type { Entry, VaultState } from '../../lib/vault-api'
import type { ShortcutBindings } from '../../lib/vault-shortcuts'
import { VaultFileList } from './VaultFileList'
import { VaultPreviewPane } from './VaultPreviewPane'
import { VaultToolbar } from './VaultToolbar'

type WorkspaceViewProps = {
  state: VaultState
  files: ReturnType<typeof useVaultWorkspace>
  searchInput: RefObject<HTMLInputElement | null>
  bindings: ShortcutBindings
  blocked: boolean
  openNewFolder: () => void
  onMove: (entry: Entry) => void
  askDelete: (entry: Entry) => void
  changePrivacy: (entry: Entry) => void
}

export function VaultWorkspaceView({
  state, files, searchInput, bindings, blocked, openNewFolder, onMove, askDelete, changePrivacy,
}: WorkspaceViewProps) {
  const { t, message } = useI18n()
  const entry = files.current
  const preview = entry && files.preview?.id === entry.id ? files.preview : null
  const error = files.error || state.error

  function closePreview() {
    files.closePreview()
    document.querySelector<HTMLElement>('.row.sel .row-action')?.focus({ preventScroll: true })
  }

  return <main className="main desktop-main">
      <VaultToolbar privateView={state.private_view} busy={files.busy}
        search={files.search} setSearch={files.setSearch} searchInput={searchInput} shortcuts={bindings}
        importFiles={() => files.pickImport('files')} importFolder={() => files.pickImport('folder')}
        newFolder={openNewFolder} move={entry ? () => onMove(entry) : undefined} />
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
    </main>
}
