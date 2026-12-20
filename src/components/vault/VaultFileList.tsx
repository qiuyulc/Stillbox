import { useI18n } from '../../lib/i18n'
import { ChevronRight, Eye, Folder, FolderOpen, Lock, LockKeyhole, SearchX } from 'lucide-react'
import type { RefObject } from 'react'
import { describeShortcut } from '../../lib/vault-shortcuts'
import type { ShortcutBindings } from '../../lib/vault-shortcuts'
import { formatFileSize } from '../../lib/format-file-size'
import type { Entry, FolderId } from '../../lib/vault-api'
import type { FileMenu } from '../../hooks/useVaultWorkspace'
import { Breadcrumb } from '../ui/breadcrumb'
import { Button } from '../ui/button'
import { Input } from '../ui/input'

export function VaultFileList({ entries, selected, breadcrumbs, search, setSearch, searchInput, shortcuts, select, navigate, openPreview, openMenu, newFolder, move, importFiles, busy }: {
  entries: Entry[]
  selected: string | null
  breadcrumbs: { id: FolderId; label: string }[]
  search: string
  searchInput: RefObject<HTMLInputElement | null>
  shortcuts: ShortcutBindings
  setSearch: (search: string) => void
  select: (entry: Entry) => void
  navigate: (id: FolderId) => void
  openPreview: (entry: Entry) => void
  openMenu: (menu: FileMenu) => void
  newFolder: () => void
  move?: () => void
  importFiles: () => void
  busy: boolean
}) {
  const { t } = useI18n()
  const searchShortcut = describeShortcut(shortcuts.search)
  const folderShortcut = describeShortcut(shortcuts.newFolder)
  return <section className="card files vault-work-pane">
    <div className="bar">
      <Input ref={searchInput} value={search} onChange={event => setSearch(event.target.value)} placeholder={t("搜索当前目录")} aria-label={t("搜索当前目录")} aria-keyshortcuts={searchShortcut.aria}
        title={t("搜索当前目录（{0}）", searchShortcut.label)} />
      <Button variant="vault" onClick={newFolder} disabled={busy} aria-keyshortcuts={folderShortcut.aria}
        title={t("新建文件夹（{0}）", folderShortcut.label)}>{t("新建文件夹")}</Button>
      {move && <Button variant="vault" onClick={move}>{t("移动到…")}</Button>}
    </div>
    <Breadcrumb items={breadcrumbs} onNavigate={navigate} />
    <div className="hintbox"><b className="icon-label"><Lock size={13} aria-hidden="true" />{t("锁入说明")}</b>{' '}{t("锁入会创建加密副本。你可以保留原件，或在锁入成功后移到废纸篓。")}</div>
    <div className="list">
      {entries.length ? entries.map(entry => (
        <div className={'row ' + (selected === entry.id ? 'sel' : '')} key={entry.id}
          onClick={() => select(entry)} onDoubleClick={() => { if (entry.is_dir) navigate(entry.id) }}
          onContextMenu={event => {
            event.preventDefault()
            event.stopPropagation()
            select(entry)
            openMenu({ entry, x: event.clientX, y: event.clientY })
          }}>
          <span className="icon">{entry.is_dir ? <Folder size={16} /> : <LockKeyhole size={15} />}</span>
          <div><b>{entry.name}</b><small>{entry.is_dir ? t("文件夹") : formatFileSize(entry.size)}</small></div>
          <Button variant="vault" className="row-action" aria-label={entry.is_dir ? t("打开 {0}", entry.name) : t("预览 {0}", entry.name)}
            onClick={event => { event.stopPropagation(); if (entry.is_dir) navigate(entry.id); else openPreview(entry) }}
            onDoubleClick={event => event.stopPropagation()}>
            {entry.is_dir ? <ChevronRight size={14} /> : <Eye size={14} />} {entry.is_dir ? t("打开") : t("预览")}
          </Button>
        </div>
      )) : <div className="files-empty">
        <div className="files-empty-icon">{search ? <SearchX size={25} aria-hidden="true" /> : <FolderOpen size={27} aria-hidden="true" />}</div>
        <div className="files-empty-title">{search ? t("没有匹配的文件") : t("这里还没有文件")}</div>
        <Button variant="vault" className="files-empty-action" disabled={busy}
          onClick={() => search ? setSearch('') : importFiles()}>{search ? t("清除搜索") : t("锁入文件")}</Button>
      </div>}
    </div>
  </section>
}
