import { FilePlus2, FolderInput, FolderPlus, ListChecks, LockKeyhole, Search } from 'lucide-react'
import type { RefObject } from 'react'
import { useI18n } from '../../lib/i18n'
import { describeShortcut } from '../../lib/vault-shortcuts'
import type { ShortcutBindings } from '../../lib/vault-shortcuts'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import type { SearchScope } from '../../lib/vault-search'

export function VaultToolbar({ privateView, busy, search, setSearch, searchScope, setSearchScope, searchInput, shortcuts,
  importFiles, importFolder, newFolder, batchMode, toggleBatch, batchDisabled }: {
  privateView: boolean
  busy: boolean
  search: string
  setSearch: (value: string) => void
  searchScope: SearchScope
  setSearchScope: (scope: SearchScope) => void
  searchInput: RefObject<HTMLInputElement | null>
  shortcuts: ShortcutBindings
  importFiles: () => void
  importFolder: () => void
  newFolder: () => void
  batchMode: boolean
  toggleBatch: () => void
  batchDisabled: boolean
}) {
  const { t } = useI18n()
  const searchShortcut = describeShortcut(shortcuts.search)
  const folderShortcut = describeShortcut(shortcuts.newFolder)
  const importHint = t("锁入会创建加密副本。你可以保留原件，或在锁入成功后移到废纸篓。")
  return <header className="desktop-toolbar vault-toolbar">
    <h1>{privateView && <LockKeyhole size={14} aria-hidden="true" />}{privateView ? t("私密目录") : t("文件保险箱")}</h1>
    <div className="vault-toolbar-actions" role="group" aria-label={t("文件操作")}>
      <Button variant="vault" className="desktop-tool" title={importHint} disabled={busy} onClick={importFiles}>
        <FilePlus2 size={15} aria-hidden="true" /><span>{t("锁入文件")}</span>
      </Button>
      <Button variant="vault" className="desktop-tool" title={importHint} disabled={busy} onClick={importFolder}>
        <FolderInput size={15} aria-hidden="true" /><span>{t("锁入文件夹")}</span>
      </Button>
      <span className="desktop-toolbar-divider" aria-hidden="true" />
      <Button variant="vault" className="desktop-tool" disabled={busy} onClick={newFolder}
        aria-keyshortcuts={folderShortcut.aria} title={t("新建文件夹（{0}）", folderShortcut.label)}>
        <FolderPlus size={15} aria-hidden="true" /><span>{t("新建文件夹")}</span>
      </Button>
      <Button variant="vault" className="desktop-tool vault-batch-toggle" disabled={batchDisabled}
        aria-pressed={batchMode} title={t("批量处理")} onClick={toggleBatch}>
        <ListChecks size={15} aria-hidden="true" /><span>{t("批量处理")}</span>
      </Button>
    </div>
    <div className="desktop-spacer" aria-hidden="true" />
    <div className="desktop-search">
      <Search size={14} aria-hidden="true" />
      <Input ref={searchInput} value={search} onChange={event => setSearch(event.target.value)}
        placeholder={t("搜索名称")} aria-label={t("搜索名称")} aria-keyshortcuts={searchShortcut.aria}
        title={t("搜索名称（{0}）", searchShortcut.label)} />
      <Select value={searchScope} onValueChange={value => setSearchScope(value === 'all' ? 'all' : 'folder')}>
        <SelectTrigger className="vault-search-scope" aria-label={t("搜索范围")}><SelectValue /></SelectTrigger>
        <SelectContent align="end">
          <SelectItem value="folder">{t("本目录")}</SelectItem>
          <SelectItem value="all">{t("全目录")}</SelectItem>
        </SelectContent>
      </Select>
    </div>
  </header>
}
