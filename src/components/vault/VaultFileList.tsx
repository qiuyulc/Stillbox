import { useI18n } from '../../lib/i18n'
import { useCallback, useEffect, useRef } from 'react'
import { ChevronRight, Eye, File, FileImage, FileVideo, Folder, FolderOpen, Info, SearchX } from 'lucide-react'
import { canPreview } from '../../lib/preview-formats'
import { formatFileSize } from '../../lib/format-file-size'
import type { Entry, FolderId } from '../../lib/vault-api'
import type { FileMenu } from '../../hooks/useVaultWorkspace'
import { Breadcrumb } from '../ui/breadcrumb'
import { Button } from '../ui/button'

const FOLDER_CLICK_WINDOW = 500

export function VaultFileList({ entries, selected, breadcrumbs, search, setSearch, select, showInfo, navigate, openPreview, openMenu, importFiles, busy }: {
  entries: Entry[]
  selected: string | null
  breadcrumbs: { id: FolderId; label: string }[]
  search: string
  setSearch: (search: string) => void
  select: (entry: Entry) => void
  showInfo: (entry: Entry) => void
  navigate: (id: FolderId) => void
  openPreview: (entry: Entry) => void
  openMenu: (menu: FileMenu) => void
  importFiles: () => void
  busy: boolean
}) {
  const { t } = useI18n()
  const folderClick = useRef<number | undefined>(undefined)
  const cancelFolderClick = useCallback(() => {
    window.clearTimeout(folderClick.current)
    folderClick.current = undefined
  }, [])

  useEffect(() => cancelFolderClick, [entries, cancelFolderClick])

  function chooseRow(entry: Entry, clickCount: number) {
    cancelFolderClick()
    if (!entry.is_dir || clickCount === 0) {
      showInfo(entry)
    } else if (clickCount === 1) {
      // Wait before opening the pane: it would move the row under the second click.
      folderClick.current = window.setTimeout(() => {
        folderClick.current = undefined
        showInfo(entry)
      }, FOLDER_CLICK_WINDOW)
    }
  }

  function openFolder(id: FolderId) {
    cancelFolderClick()
    navigate(id)
  }

  function iconFor(entry: Entry) {
    if (entry.is_dir) return Folder
    const ext = entry.name.split('.').pop()?.toLowerCase() ?? ''
    if (/^(png|jpe?g|gif|webp|avif|heic|svg|bmp|tiff?)$/.test(ext)) return FileImage
    if (/^(mp4|mov|webm|m4v|mkv|avi)$/.test(ext)) return FileVideo
    return File
  }

  return <section className="card files vault-work-pane">
    <Breadcrumb items={breadcrumbs} onNavigate={openFolder} />
    <div className="desktop-file-columns" aria-hidden="true">
      <span>{t("名称")}</span><span>{t("大小")}</span><span />
    </div>
    <div className="list">
      {entries.length ? entries.map(entry => {
        const Icon = iconFor(entry)
        const previewable = canPreview(entry)
        const ActionIcon = entry.is_dir ? ChevronRight : previewable ? Eye : Info
        return (
        <div className={'row ' + (selected === entry.id ? 'sel' : '')} key={entry.id}
          onClick={event => chooseRow(entry, event.detail)}
          onDoubleClick={() => { if (entry.is_dir) openFolder(entry.id) }}
          onContextMenu={event => {
            event.preventDefault()
            event.stopPropagation()
            cancelFolderClick()
            select(entry)
            openMenu({ entry, x: event.clientX, y: event.clientY })
          }}>
          <div className="desktop-file-name">
            <Icon className={entry.is_dir ? 'desktop-file-icon is-folder' : 'desktop-file-icon'} size={16} aria-hidden="true" />
            <b title={entry.name}>{entry.name}</b>
          </div>
          <small className="desktop-file-size">{entry.is_dir ? '—' : formatFileSize(entry.size)}</small>
          <Button variant="vault" className="row-action" aria-label={entry.is_dir ? t("打开 {0}", entry.name) : previewable ? t("预览 {0}", entry.name) : t("查看 {0} 的文件信息", entry.name)}
            onClick={event => {
              event.stopPropagation()
              if (entry.is_dir) openFolder(entry.id)
              else { cancelFolderClick(); if (previewable) openPreview(entry); else showInfo(entry) }
            }}
            onDoubleClick={event => event.stopPropagation()}>
            <ActionIcon size={14} /> {entry.is_dir ? t("打开") : previewable ? t("预览") : t("信息")}
          </Button>
        </div>
        )
      }) : <div className="files-empty">
        <div className="files-empty-icon">{search ? <SearchX size={25} aria-hidden="true" /> : <FolderOpen size={27} aria-hidden="true" />}</div>
        <div className="files-empty-title">{search ? t("没有匹配的文件") : t("这里还没有文件")}</div>
        <Button variant="vault" className="files-empty-action" disabled={busy}
          onClick={() => search ? setSearch('') : importFiles()}>{search ? t("清除搜索") : t("锁入文件")}</Button>
      </div>}
    </div>
  </section>
}
