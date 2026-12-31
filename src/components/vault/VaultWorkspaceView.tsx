import { CircleCheck, LockKeyhole } from 'lucide-react'
import { Group, Panel, Separator } from 'react-resizable-panels'
import { useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type { useVaultWorkspace } from '../../hooks/useVaultWorkspace'
import { useI18n } from '../../lib/i18n'
import type { Entry, FolderId, VaultState } from '../../lib/vault-api'
import type { SearchScope } from '../../lib/vault-search'
import type { ShortcutBindings } from '../../lib/vault-shortcuts'
import { CompactDialog } from '../ui/compact-dialog'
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
  onMove: (entries: Entry[]) => void
  askDelete: (entries: Entry[]) => void
  changePrivacy: (entry: Entry) => void
}

export function VaultWorkspaceView({
  state, files, searchInput, bindings, blocked, openNewFolder, onMove, askDelete, changePrivacy,
}: WorkspaceViewProps) {
  const { t, message } = useI18n()
  const [grid, setGrid] = useState(false)
  const [batchMode, setBatchMode] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const previewDialog = useRef<HTMLDialogElement>(null)
  const restoreScroll = useRef<number | null>(null)
  const [returnSearch, setReturnSearch] = useState<{ parent: FolderId; query: string; scope: SearchScope; scroll: number } | null>(null)

  useLayoutEffect(() => {
    if (restoreScroll.current === null || !files.searchingAll || !listRef.current) return
    listRef.current.scrollTop = restoreScroll.current
    restoreScroll.current = null
  }, [files.searchingAll, files.search, files.searchScope])

  function openLocation(parent: FolderId) {
    if (files.searchingAll) {
      setReturnSearch({ parent: files.parent, query: files.search, scope: files.searchScope, scroll: listRef.current?.scrollTop ?? 0 })
    }
    if (listRef.current) listRef.current.scrollTop = 0
    files.navigateFolder(parent)
  }

  function returnToSearch() {
    if (!returnSearch || blocked) return
    finishBatch()
    restoreScroll.current = returnSearch.scroll
    files.restoreSearch(returnSearch.parent, returnSearch.query, returnSearch.scope)
    setReturnSearch(null)
    requestAnimationFrame(() => searchInput.current?.focus({ preventScroll: true }))
  }

  function setSearch(query: string) {
    if (query.trim()) setReturnSearch(null)
    files.setSearch(query)
  }

  const entry = files.current
  const preview = !batchMode && entry && files.preview?.id === entry.id ? files.preview : null
  const error = files.error || state.error
  const infoDialog = grid && preview?.kind === 'info'

  function finishBatch() {
    files.clearSelection()
    setBatchMode(false)
  }

  function toggleBatch() {
    if (blocked) return
    if (batchMode) {
      finishBatch()
      return
    }
    if (files.selectedEntries.length < 2) files.clearSelection()
    else files.closePreview()
    setBatchMode(true)
  }

  function closePreview() {
    const dialog = previewDialog.current
    if (dialog) {
      if (dialog.inert) return
      dialog.inert = true
      // Only wait for the dialog itself, never a spinner or video inside it.
      const fade = dialog.getAnimations().find(animation =>
        animation instanceof CSSTransition && animation.transitionProperty === 'opacity')
      files.closePreview(fade?.finished)
      return
    }
    files.closePreview()
    listRef.current?.querySelector<HTMLElement>('.row.sel .row-action')?.focus({ preventScroll: true })
  }

  const viewer = preview && entry && (
    <VaultPreviewPane entry={entry} preview={preview} close={closePreview}
      infoError={infoDialog && error ? message(error) : undefined}
      openInfo={() => files.showInfo(entry)} openPreview={() => files.openPreview(entry)}
      openFolder={() => files.navigateFolder(entry.id)} restore={() => files.exportEntry(entry)} remove={() => askDelete([entry])}
      privateView={state.private_view} busy={files.busy} changePrivacy={() => changePrivacy(entry)} />
  )

  return <main className="main desktop-main">
      <VaultToolbar privateView={state.private_view} busy={files.busy}
        search={files.search} setSearch={setSearch} searchInput={searchInput} shortcuts={bindings}
        searchScope={files.searchScope} setSearchScope={scope => {
          setReturnSearch(null)
          if (scope === 'all') finishBatch()
          files.setSearchScope(scope)
        }}
        importFiles={() => files.pickImport('files')} importFolder={() => files.pickImport('folder')}
        batchMode={batchMode} toggleBatch={toggleBatch} batchDisabled={blocked || files.searchingAll || (!batchMode && !files.visibleEntries.length)}
        newFolder={openNewFolder} />
      {error && !infoDialog && <div className="error" role="alert">{message(error)}</div>}
      <Group orientation="horizontal" className="grid desktop-workspace">
        <Panel id="files" defaultSize={!grid && preview ? '54%' : '100%'} minSize="300px">
          <VaultFileList grid={grid} setGrid={value => {
              if (value !== grid) files.closePreview()
              setGrid(value)
            }}
            entries={files.visibleEntries} selectedEntries={files.selectedEntries} breadcrumbs={files.breadcrumbs}
            sort={files.sort} sortBy={files.sortBy} resetSort={files.resetSort} search={files.search} setSearch={files.setSearch}
            select={files.select} selectRow={files.selectRow} selectAll={files.selectAll}
            clearSelection={files.clearSelection} batchMode={batchMode && !files.searchingAll} finishBatch={finishBatch}
            resultLocations={files.resultLocations} searchingAll={files.searchingAll}
            showInfo={files.showInfo} navigate={files.navigateFolder} openLocation={openLocation} listRef={listRef}
            returnToSearch={returnSearch && !files.search.trim() ? returnToSearch : undefined}
            moveSelection={() => onMove(files.selectedEntries)} deleteSelection={() => askDelete(files.selectedEntries)}
            openPreview={files.openPreview} openMenu={files.setMenu} importFiles={() => files.pickImport('files')}
            dropFiles={files.dropImport} allowDrop={!blocked && !files.searchingAll} busy={files.busy} />
        </Panel>
        {!grid && viewer && <Separator className="resize-handle" />}
        {!grid && viewer && <Panel id="preview" defaultSize="46%" minSize="300px">
          {viewer}
        </Panel>}
      </Group>
      {grid && viewer && entry && preview && <CompactDialog dialogRef={previewDialog}
        className={infoDialog ? 'grid-preview-dialog grid-info-dialog' : 'grid-preview-dialog'}
        title={infoDialog ? t("文件信息") : entry.name} close={closePreview}>
        {viewer}
      </CompactDialog>}
      <footer className="desktop-status">
        {files.feedback.success ? <CircleCheck size={13} aria-hidden="true" /> : <LockKeyhole size={12} aria-hidden="true" />}
        <span role="status" data-fading={files.feedback.fading} className={files.feedback.success ? 'operation-success' : undefined}>
          {message(files.feedback.notice) || t("已解锁 · 密钥仅在内存中使用")}
        </span>
        <span className="desktop-status-count">{t("{0} 项", files.visibleEntries.length)}</span>
      </footer>
    </main>
}
