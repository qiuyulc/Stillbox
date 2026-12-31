import { useI18n } from '../../lib/i18n'
import { ArrowLeft, ArrowRightLeft, FolderLock, LockKeyhole, Settings } from 'lucide-react'
import { describeShortcut } from '../../lib/vault-shortcuts'
import type { Shortcut } from '../../lib/vault-shortcuts'
import { UserGuideButton } from '../UserGuide'
import { BrandHeader } from '../BrandHeader'
import { RepositoryPath } from '../RepositoryPath'
import { Button } from '../ui/button'

export function VaultSidebar({ repository, privateView, openSettings, exitPrivate, choose, lock, lockShortcut, showingSettings, openWorkspace }: {
  repository: string
  privateView: boolean
  openSettings: () => void
  exitPrivate: () => void
  choose: () => void
  lock: () => void
  lockShortcut: Shortcut
  showingSettings: boolean
  openWorkspace: () => void
}) {
  const { t } = useI18n()
  const shortcut = describeShortcut(lockShortcut)
  return <aside className="desktop-sidebar">
    <BrandHeader compact />
    <Button variant="vault" className={`nav vault-nav-button${showingSettings ? '' : ' active'}`}
      aria-current={showingSettings ? undefined : 'page'} onClick={openWorkspace}>
      <FolderLock size={14} aria-hidden="true" /><span>{privateView ? t("私密目录") : t("文件保险箱")}</span>
    </Button>
    <div className="sideBottom">
      <small>{t("当前仓库")}</small>
      <RepositoryPath key={repository} path={repository} />
      <Button variant="vault" className="icon-label" onClick={choose}><ArrowRightLeft size={14} aria-hidden="true" />{t("切换仓库")}</Button>
      {privateView && <Button variant="vault" className="icon-label" onClick={exitPrivate}><ArrowLeft size={14} aria-hidden="true" />{t("退出私密目录")}</Button>}
      <Button variant="vault" className="icon-label" aria-current={showingSettings ? 'page' : undefined} onClick={openSettings}><Settings size={14} aria-hidden="true" />{t("设置")}</Button>
      <UserGuideButton className="icon-label" icon />
      <Button variant="vault" className="icon-label" onClick={lock} aria-keyshortcuts={shortcut.aria}
        title={t("立即锁定（{0}）", shortcut.label)}><LockKeyhole size={14} aria-hidden="true" />{t("立即锁定")}</Button>
    </div>
  </aside>
}
