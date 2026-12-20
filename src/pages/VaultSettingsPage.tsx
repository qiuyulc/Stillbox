import { useI18n } from '../lib/i18n'
import { FolderLock, Keyboard, KeyRound, RefreshCw } from 'lucide-react'
import { Button } from '../components/ui/button'
import { VaultShortcutSettings } from '../components/vault/VaultShortcutSettings'
import { LanguageSelector } from '../components/LanguageSelector'
import type { useAppPreferences } from '../hooks/useAppPreferences'

export function VaultSettingsPage({ repository, privateView, preferences,
  changePassword, resetRecovery, openPrivate }: {
  repository: string
  privateView: boolean
  preferences: ReturnType<typeof useAppPreferences>
  changePassword: () => void
  resetRecovery: () => void
  openPrivate: () => void
}) {
  const { t } = useI18n()
  const name = repository.split(/[\\/]/).filter(Boolean).pop() || repository
  return <main className="main vault-settings-page">
    <header><div><h1>{t("设置")}</h1><p>{t("管理应用偏好与当前仓库的安全设置。")}</p></div></header>
    <div className="settings-page-content">
      <section className="card settings-page-section" aria-label={t("应用设置")}>
        <h2><Keyboard size={18} aria-hidden="true" />{t("应用设置")}</h2>
        <LanguageSelector value={preferences.language} update={preferences.updateLanguage} loading={preferences.loading} />
        <h3>{t("快捷键")}</h3>
        <VaultShortcutSettings bindings={preferences.bindings} update={preferences.update}
          loading={preferences.loading} loadError={preferences.loadError} />
      </section>
      <section className="card settings-page-section" aria-label={t("当前仓库")}>
        <div className="settings-repo-heading">
          <h2><FolderLock size={18} aria-hidden="true" />{t("当前仓库")}</h2>
          <p title={repository}>{name}</p>
        </div>
        <p className="settings-page-scope">{t("以下设置只影响这个仓库。")}</p>
        <div className="settings-page-rows">
          <Button variant="vault" className="settings-entry" onClick={changePassword}>
            <KeyRound size={16} aria-hidden="true" />
            <span><strong>{t("修改密码")}</strong><small>{t("更新当前仓库的登录密码")}</small></span>
          </Button>
          <Button variant="vault" className="settings-entry" onClick={resetRecovery}>
            <RefreshCw size={16} aria-hidden="true" />
            <span><strong>{t("重置恢复助记词")}</strong><small>{t("生成新的恢复助记词，旧助记词随之失效")}</small></span>
          </Button>
          {!privateView && <Button variant="vault" className="settings-entry" onClick={openPrivate}>
            <FolderLock size={16} aria-hidden="true" />
            <span><strong>{t("进入私密目录")}</strong><small>{t("需要重新输入当前仓库的登录密码")}</small></span>
          </Button>}
        </div>
      </section>
    </div>
  </main>
}
