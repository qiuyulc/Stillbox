import { useI18n } from '../../lib/i18n'
import { useEffect, useMemo, useRef } from 'react'
import { LayoutGrid, List, ArrowLeft, Check, Minus, Trash2, X, ChevronDown, ChevronRight, ChevronUp, Eye, File, FileImage, FileVideo, Folder, FolderInput, FolderOpen, Info, RotateCcw, SearchX } from 'lucide-react'
import { useVaultWindow } from '../../hooks/useVaultWindow'
import { useVaultDrop } from '../../hooks/useVaultDrop'
import { GridFileIcon } from './GridFileIcon'
import { EntryThumbnail } from './EntryThumbnail'
import { canPreview, previewKind } from '../../lib/preview-formats'
import { formatFileSize } from '../../lib/format-file-size'
import { defaultVaultSort } from '../../lib/vault-sort'
import type { VaultSort, VaultSortField } from '../../lib/vault-sort'
import type { Entry, FolderId } from '../../lib/vault-api'
import type { FileMenu } from '../../hooks/useVaultWorkspace'
import { acceptsSelectionShortcut, itemAction } from '../../lib/vault-selection'
import type { SelectionGesture } from '../../lib/vault-selection'
import { modifierMatches } from '../../lib/vault-shortcuts'
import type { MouseEvent, RefObject } from 'react'
import { Breadcrumb } from '../ui/breadcrumb'
import { Button } from '../ui/button'

function BatchCheckbox({ label, checked, mixed = false, disabled, onChange }: {
  label: string
  checked: boolean
  mixed?: boolean
  disabled: boolean
  onChange: (checked: boolean) => void
}) {
  return <label className="vault-batch-check" title={label} onClick={event => event.stopPropagation()}>
    <input type="checkbox" className="vault-batch-checkbox" aria-label={label} checked={checked} disabled={disabled}
      ref={element => { if (element) element.indeterminate = mixed }}
      onChange={event => onChange(event.target.checked)} />
    <span className="vault-batch-check-mark" aria-hidden="true">
      {mixed ? <Minus size={10} strokeWidth={2.4} /> : checked ? <Check size={10} strokeWidth={2.4} /> : null}
    </span>
  </label>
}

export function VaultFileList({ grid, setGrid, entries, selectedEntries, breadcrumbs, sort, sortBy, resetSort, search, setSearch,
  select, selectRow, selectAll, clearSelection, batchMode, finishBatch, resultLocations, searchingAll,
  moveSelection, deleteSelection, showInfo, navigate, openLocation, listRef, returnToSearch,
  openPreview, openMenu, importFiles, dropFiles, allowDrop, busy,
}: {
  grid: boolean
  setGrid: (value: boolean) => void
  entries: Entry[]
  selectedEntries: Entry[]
  breadcrumbs: { id: FolderId; label: string }[]
  sort: VaultSort
  sortBy: (field: VaultSortField) => void
  resetSort: () => void
  search: string
  setSearch: (search: string) => void
  select: (entry: Entry) => void
  selectRow: (entry: Entry, gesture: SelectionGesture) => void
  selectAll: () => void
  clearSelection: () => void
  batchMode: boolean
  finishBatch: () => void
  searchingAll: boolean
  resultLocations?: ReadonlyMap<FolderId, string>
  moveSelection: () => void
  deleteSelection: () => void
  showInfo: (entry: Entry) => void
  navigate: (id: FolderId) => void
  openLocation: (id: FolderId) => void
  listRef: RefObject<HTMLDivElement | null>
  returnToSearch?: () => void
  openPreview: (entry: Entry) => void
  openMenu: (menu: FileMenu) => void
  importFiles: () => void
  dropFiles: (paths: string[]) => void
  allowDrop: boolean
  busy: boolean
}) {
  const { t, locale } = useI18n()
  const dates = useMemo(() => new Intl.DateTimeFormat(locale, {
    year: 'numeric', month: '2-digit', day: '2-digit',
  }), [locale])
  const sortChanged = sort.field !== defaultVaultSort.field || sort.direction !== defaultVaultSort.direction
  const dateHeading = useRef<HTMLButtonElement>(null)
  const dropArea = useRef<HTMLElement>(null)
  const dropActive = useVaultDrop(dropArea, allowDrop, dropFiles)
  const selectedIds = useMemo(() => new Set(selectedEntries.map(entry => entry.id)), [selectedEntries])
  const multiple = !searchingAll && selectedIds.size > 1
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!allowDrop || busy || event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
          !acceptsSelectionShortcut(event.target) || document.fullscreenElement ||
          document.querySelector('dialog[open], .vault-video-expanded')) return
      if (!searchingAll && event.key.toLowerCase() === 'a' && !event.shiftKey && modifierMatches(event) && entries.length) {
        event.preventDefault()
        if (!event.repeat) {
          selectAll()
        }
      } else if (event.key === 'Escape' && (batchMode || multiple || (grid && selectedIds.size))) {
        event.preventDefault()
        if (batchMode) finishBatch()
        else clearSelection()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [grid, selectedIds.size, searchingAll, allowDrop, busy, entries.length, batchMode, multiple, selectAll, clearSelection, finishBatch])

  function clickRow(entry: Entry, event: MouseEvent<HTMLDivElement>) {
    if (busy) return
    const toggle = modifierMatches(event)
    if (!searchingAll && (batchMode || event.shiftKey || toggle)) {
      event.preventDefault()
      if (event.detail < 2) selectRow(entry, event.shiftKey ? (toggle ? 'extend' : 'range') : 'toggle')
      return
    }
    if (event.detail < 2) activate(entry, 'click')
  }

  function activate(entry: Entry, gesture: Parameters<typeof itemAction>[2]) {
    switch (itemAction(grid, entry.is_dir, gesture)) {
      case 'select': select(entry); break
      case 'navigate': navigate(entry.id); break
      case 'preview': openPreview(entry); break
      case 'info': showInfo(entry); break
    }
  }

  function iconFor(entry: Entry) {
    if (entry.is_dir) return Folder
    const ext = entry.name.split('.').pop()?.toLowerCase() ?? ''
    if (/^(png|jpe?g|gif|webp|avif|heic|svg|bmp|tiff?)$/.test(ext)) return FileImage
    if (/^(mp4|mov|webm|m4v|mkv|avi)$/.test(ext)) return FileVideo
    return File
  }

  function sortColumn(field: VaultSortField, label: string) {
    const active = sort.field === field
    const Icon = sort.direction === 'asc' ? ChevronUp : ChevronDown
    const order = sort.direction === 'asc' ? t("升序") : t("降序")
    const desc = active ? t("按{0}排序，当前{1}，点击反转", label, order) : t("按{0}排序", label)
    return <Button ref={field === 'date' ? dateHeading : undefined} variant="vault" className={'file-sort-column file-sort-' + field}
      aria-label={desc} aria-pressed={active} title={desc} onClick={() => {
        sortBy(field)
      }}>
      <span>{label}</span><Icon className="file-sort-indicator" size={10} aria-hidden="true" />
    </Button>
  }

  const hasSearch = Boolean(search.trim())
  const selectedIndex = useMemo(() => selectedEntries.length === 1 ? entries.indexOf(selectedEntries[0]) : -1,
    [entries, selectedEntries])
  const rows = useVaultWindow(listRef, entries.length, hasSearch, grid, selectedIndex)
  const dateTimes = useMemo(() => new Intl.DateTimeFormat(locale, {
    year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }), [locale])

  const sortControls = <div className={grid ? "desktop-file-columns photo-sort" : "desktop-file-columns"} role="group" aria-label={t("文件排序")}>
      {batchMode ? <div className="vault-batch-name-heading">
        <BatchCheckbox label={t("全选当前列表")} disabled={busy || !entries.length}
          checked={entries.length > 0 && selectedIds.size === entries.length}
          mixed={selectedIds.size > 0 && selectedIds.size < entries.length}
          onChange={checked => { if (checked) selectAll(); else clearSelection() }} />
        {sortColumn('name', t("名称"))}
      </div> : sortColumn('name', t("名称"))}
      {sortColumn('size', t("大小"))}
      {sortColumn('date', t("添加日期"))}
      {!grid && <span aria-hidden="true" />}
    </div>

  return <section ref={dropArea} className="card files vault-work-pane vault-drop-area"
    onDragOver={event => event.preventDefault()} onDrop={event => event.preventDefault()}>
    <div className="vault-list-pathbar">
      {returnToSearch && <Button variant="vault" className="vault-return-search" disabled={busy} onClick={returnToSearch}>
        <ArrowLeft size={13} aria-hidden="true" />{t("返回搜索结果")}
      </Button>}
      {searchingAll
        ? <div className="vault-search-results">{t("全目录搜索结果")}</div>
        : <Breadcrumb items={breadcrumbs} onNavigate={navigate} />}
      {sortChanged && <Button variant="vault" className="vault-reset-sort" aria-label={t("重置排序")} title={t("重置排序")} onClick={() => {
        dateHeading.current?.focus({ preventScroll: true })
        resetSort()
      }}>
        <RotateCcw size={12} aria-hidden="true" /><span>{t("重置排序")}</span>
      </Button>}
      {grid && sortControls}
      <div className="vault-view-switch" role="group" aria-label={t("文件视图")}>
        <Button variant="vault" title={t("列表视图")} aria-label={t("列表视图")} aria-pressed={!grid}
          onClick={() => setGrid(false)}><List size={15} aria-hidden="true" /></Button>
        <Button variant="vault" title={t("照片网格")} aria-label={t("照片网格")} aria-pressed={grid}
          onClick={() => setGrid(true)}><LayoutGrid size={14} aria-hidden="true" /></Button>
      </div>
    </div>
    {(batchMode || multiple) && <div className="vault-batch-bar" role="group" aria-label={t("批量文件操作")}>
      <span aria-live="polite">{t("已选 {0} 项", selectedIds.size)}</span>
      <div className="vault-batch-actions">
        <Button variant="vault" disabled={busy || !selectedIds.size} onClick={moveSelection}>
          <FolderInput size={14} aria-hidden="true" /><span>{t("移动到…")}</span>
        </Button>
        <Button variant="vault" className="vault-batch-remove" disabled={busy || !selectedIds.size} onClick={deleteSelection}>
          <Trash2 size={14} aria-hidden="true" /><span>{t("删除")}</span>
        </Button>
        {batchMode ? <Button variant="vault" className="vault-batch-finish" disabled={busy} onClick={finishBatch}>
          {t("完成")}
        </Button> : <Button variant="ghost" className="vault-clear-selection" disabled={busy}
          aria-label={t("取消选择")} title={t("取消选择")} onClick={clearSelection}><X size={14} aria-hidden="true" /></Button>}
      </div>
    </div>}
    {!grid && sortControls}
    <div className={grid && entries.length ? "list photo-grid" : "list"} ref={listRef}
      onClick={event => { if (grid && !busy && event.target === event.currentTarget) clearSelection() }}
      style={grid ? { gridTemplateColumns: `repeat(${rows.columns}, minmax(0, 1fr))` } : undefined}>
      {rows.before > 0 && <div aria-hidden="true" style={{ height: rows.before }} />}
      {entries.length ? entries.slice(rows.start, rows.end).map((entry, index) => {
        const Icon = iconFor(entry)
        const previewable = canPreview(entry)
        const photo = grid && previewKind(entry) === 'image'
        const ActionIcon = entry.is_dir ? ChevronRight : previewable ? Eye : Info
        const location = resultLocations?.get(entry.parent || null)
        const added = Date.parse(entry.created_at)
        const validDate = Number.isFinite(added)
        return (
        <div className={'row' + (!grid && (rows.start + index) % 2 ? ' striped' : '') + (selectedIds.has(entry.id) ? ' sel' : '')}
          style={{ height: rows.itemHeight, margin: rows.margin }} key={entry.id} tabIndex={0}
          aria-label={selectedIds.has(entry.id) ? t("已选中：{0}", entry.name) : entry.name}
          onClick={event => clickRow(entry, event)}
          onKeyDown={event => {
            if (busy || event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return
            event.preventDefault()
            if (event.repeat) return
            const toggle = modifierMatches(event)
            if (!searchingAll && (batchMode || event.shiftKey || toggle)) {
              selectRow(entry, event.shiftKey ? (toggle ? 'extend' : 'range') : 'toggle')
            } else activate(entry, event.key)
          }}
          onDoubleClick={event => {
            if (batchMode || busy || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return
            activate(entry, 'doubleClick')
          }}
          onContextMenu={event => {
            event.preventDefault()
            event.stopPropagation()
            if (busy) return
            const batch = batchMode || (multiple && selectedIds.has(entry.id))
            if (batchMode && !selectedIds.has(entry.id)) selectRow(entry, 'toggle')
            else if (!batch) {
              if (grid) event.currentTarget.focus({ preventScroll: true })
              select(entry)
            }
            openMenu({ entry, x: event.clientX, y: event.clientY, batch })
          }}>
          {grid && <div className="photo-tile" aria-hidden="true">
            {photo ? <EntryThumbnail entry={entry} fallback={null} />
              : <GridFileIcon entry={entry} />}
          </div>}
          <div className="desktop-file-name">
            {batchMode && <BatchCheckbox label={t("选择：{0}", entry.name)}
              checked={selectedIds.has(entry.id)} disabled={busy} onChange={() => selectRow(entry, 'toggle')} />}
            {!grid && <Icon className={entry.is_dir ? 'desktop-file-icon is-folder' : 'desktop-file-icon'} size={16} aria-hidden="true" />}
            <div className="vault-file-label">
              <b title={entry.name}>{entry.name}</b>
              {location && <button type="button" className="vault-result-location" disabled={busy}
                title={t("打开所在目录：{0}", location)}
                onClick={event => { event.stopPropagation(); openLocation(entry.parent || null) }}
                onDoubleClick={event => event.stopPropagation()}>{t("位置：{0}", location)}</button>}
            </div>
          </div>
          {!grid && <>
            <small className="desktop-file-size">{entry.is_dir ? '—' : formatFileSize(entry.size)}</small>
            {validDate
              ? <time className="desktop-file-date" dateTime={entry.created_at} title={dateTimes.format(added)}>{dates.format(added)}</time>
              : <span className="desktop-file-date">—</span>}
          </>}
          {!grid && !batchMode && <Button variant="vault" className="row-action" aria-label={entry.is_dir ? t("打开 {0}", entry.name) : previewable ? t("预览 {0}", entry.name) : t("查看 {0} 的文件信息", entry.name)}
            onClick={event => {
              event.stopPropagation()
              if (entry.is_dir) navigate(entry.id)
              else if (previewable) openPreview(entry)
              else showInfo(entry)
            }}
            onDoubleClick={event => event.stopPropagation()}>
            <ActionIcon size={14} aria-hidden="true" /><span>{entry.is_dir ? t("打开") : previewable ? t("预览") : t("信息")}</span>
          </Button>}
        </div>
        )
      }) : <div className="files-empty">
        <div className="files-empty-icon">{hasSearch ? <SearchX size={25} aria-hidden="true" /> : <FolderOpen size={27} aria-hidden="true" />}</div>
        <div className="files-empty-title">{hasSearch ? t("没有匹配的文件") : t("这里还没有文件")}</div>
        {!hasSearch && <p className="vault-drop-tip">{t("也可以把文件或文件夹拖到这里。")}</p>}
        <Button variant="vault" className="files-empty-action" disabled={busy}
          onClick={() => hasSearch ? setSearch('') : importFiles()}>{hasSearch ? t("清除搜索") : t("锁入文件")}</Button>
      </div>}
      {rows.after > 0 && <div aria-hidden="true" style={{ height: rows.after }} />}
    </div>
    {dropActive && <div className="vault-drop-indicator" role="status">
      <span><FolderInput size={16} aria-hidden="true" />{t("松开后锁入当前目录")}</span>
    </div>}
  </section>
}
