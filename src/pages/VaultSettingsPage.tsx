import { FolderLock, Keyboard, KeyRound, RefreshCw } from 'lucide-react'
import { Button } from '../components/ui/button'
import { VaultShortcutSettings } from '../components/vault/VaultShortcutSettings'
import type { ShortcutBindings } from '../lib/vault-shortcuts'

export function VaultSettingsPage({ repository, privateView, bindings, update, loading, loadError,
  changePassword, resetRecovery, openPrivate }: {
  repository: string
  privateView: boolean
  bindings: ShortcutBindings
  update: (value: ShortcutBindings) => Promise<void>
  loading: boolean
  loadError: string
  changePassword: () => void
  resetRecovery: () => void
  openPrivate: () => void
}) {
  const name = repository.split(/[\\/]/).filter(Boolean).pop() || repository
  return <main className="main vault-settings-page">
    <header><div><h1>设置</h1><p>管理应用偏好与当前仓库的安全设置。</p></div></header>
    <div className="settings-page-content">
      <section className="card settings-page-section" aria-label="应用设置">
        <h2><Keyboard size={18} aria-hidden="true" />应用设置</h2>
        <h3>快捷键</h3>
        <VaultShortcutSettings bindings={bindings} update={update} loading={loading} loadError={loadError} />
      </section>
      <section className="card settings-page-section" aria-label="当前仓库">
        <div className="settings-repo-heading">
          <h2><FolderLock size={18} aria-hidden="true" />当前仓库</h2>
          <p title={repository}>{name}</p>
        </div>
        <p className="settings-page-scope">以下设置只影响这个仓库。</p>
        <div className="settings-page-rows">
          <Button variant="vault" className="settings-entry" onClick={changePassword}>
            <KeyRound size={16} aria-hidden="true" />
            <span><strong>修改密码</strong><small>更新当前仓库的登录密码</small></span>
          </Button>
          <Button variant="vault" className="settings-entry" onClick={resetRecovery}>
            <RefreshCw size={16} aria-hidden="true" />
            <span><strong>重置恢复助记词</strong><small>生成新的恢复助记词，旧助记词随之失效</small></span>
          </Button>
          {!privateView && <Button variant="vault" className="settings-entry" onClick={openPrivate}>
            <FolderLock size={16} aria-hidden="true" />
            <span><strong>进入私密目录</strong><small>需要重新输入当前仓库的登录密码</small></span>
          </Button>}
        </div>
      </section>
    </div>
  </main>
}
