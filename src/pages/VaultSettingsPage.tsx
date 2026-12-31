import type { UiMessage } from '../lib/i18n/messages'
import { useI18n } from '../lib/i18n'
import { Archive, ChevronRight, FolderLock, KeyRound, RefreshCw } from 'lucide-react'
import { Button } from '../components/ui/button'
import { VaultShortcutSettings } from '../components/vault/VaultShortcutSettings'
import { AppAbout } from '../components/AppAbout'
import { FocusLockSetting } from '../components/FocusLockSetting'
import { MotionSetting } from '../components/MotionSetting'
import { ThemePicker } from '../components/ThemePicker'
import { LanguageSelector } from '../components/LanguageSelector'
import type { useAppPreferences } from '../hooks/useAppPreferences'

export function VaultSettingsPage({ repository, privateView, preferences,
  changePassword, resetRecovery, openPrivate, backup, backupPath, backupError, busy }: {
  repository: string
  privateView: boolean
  preferences: ReturnType<typeof useAppPreferences>
  changePassword: () => void
  resetRecovery: () => void
  openPrivate: () => void
  backup: () => void
  backupPath: string
  backupError: UiMessage
  busy: boolean
}) {
  const { t, message } = useI18n()
  const name = repository.split(/[\\/]/).filter(Boolean).pop() || repository
  return <main className="main desktop-main vault-settings-page">
    <header className="desktop-toolbar"><h1>{t("设置")}</h1></header>
    <div className="settings-page-scroll">
      <div className="settings-page-content">
        <section className="settings-page-section" aria-label={t("应用设置")}>
          <h2>{t("应用设置")}</h2>
          <ThemePicker current={preferences.theme} update={preferences.updateTheme} loading={preferences.loading} />
          <MotionSetting value={preferences.motion} update={preferences.updateMotion} loading={preferences.loading} />
          <LanguageSelector value={preferences.language} update={preferences.updateLanguage} loading={preferences.loading} />
          <FocusLockSetting value={preferences.focusLock} update={preferences.updateFocusLock} loading={preferences.loading} />
          <VaultShortcutSettings bindings={preferences.bindings} update={preferences.update}
            loading={preferences.loading} loadError={preferences.loadError} />
        </section>
        <section className="settings-page-section" aria-label={t("当前仓库")}>
          <div className="settings-repo-heading">
            <h2>{t("当前仓库")}</h2>
            <p title={repository}>{name}</p>
          </div>
          <p className="settings-page-scope">{t("以下设置只影响这个仓库。")}</p>
          <div className="settings-page-rows">
            <Button variant="vault" className="settings-entry" onClick={backup} disabled={busy}>
              <Archive size={16} aria-hidden="true" />
              <span><strong>{t("备份保险箱")}</strong><small>{t("备份整个加密仓库，包括私密目录")}</small></span>
              <ChevronRight className="settings-entry-chevron" size={14} aria-hidden="true" />
            </Button>
            {backupPath && <div className="backup-result" role="status">
              <div>{t("加密备份已保存：")} <span title={backupPath}>{backupPath}</span></div>
              <small>{t("请保留备份时的密码和助记词；之后在原仓库内的重置不会改变这份备份。")}</small>
            </div>}
            {backupError && <p className="error" role="alert">{message(backupError)}</p>}
            <Button variant="vault" className="settings-entry" onClick={changePassword}>
              <KeyRound size={16} aria-hidden="true" />
              <span><strong>{t("修改密码")}</strong><small>{t("更新当前仓库的登录密码")}</small></span>
              <ChevronRight className="settings-entry-chevron" size={14} aria-hidden="true" />
            </Button>
            <Button variant="vault" className="settings-entry" onClick={resetRecovery}>
              <RefreshCw size={16} aria-hidden="true" />
              <span><strong>{t("重置恢复助记词")}</strong><small>{t("生成新的恢复助记词，旧助记词随之失效")}</small></span>
              <ChevronRight className="settings-entry-chevron" size={14} aria-hidden="true" />
            </Button>
            {!privateView && <Button variant="vault" className="settings-entry" onClick={openPrivate}>
              <FolderLock size={16} aria-hidden="true" />
              <span><strong>{t("进入私密目录")}</strong><small>{t("需要重新输入当前仓库的登录密码")}</small></span>
              <ChevronRight className="settings-entry-chevron" size={14} aria-hidden="true" />
            </Button>}
          </div>
        </section>
        <AppAbout />
      </div>
    </div>
  </main>
}
