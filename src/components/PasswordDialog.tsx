import type { UiMessage } from '../lib/i18n/messages'
import { errorMessage } from '../lib/vault-api'
import { useI18n } from '../lib/i18n'
import { KeyRound } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { VaultSettingsDialog } from './vault/VaultSettingsDialog'

import type { PasswordChange } from '../lib/vault-api'

export function PasswordDialog({ onClose, onChange }: {
  onClose: () => void
  onChange: (input: PasswordChange) => Promise<void>
}) {
  const { t, message } = useI18n()
  const currentPassword = useRef<HTMLInputElement>(null)
  const pending = useRef(false)
  const noteId = useId()
  const errorId = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<UiMessage>(null)

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const input = {
      current: String(fields.get('current') ?? ''),
      password: String(fields.get('password') ?? ''),
      confirm: String(fields.get('confirm') ?? ''),
    }
    pending.current = true
    setBusy(true)
    setError(null)
    try {
      await onChange(input)
      form.reset()
      onClose()
    } catch (cause) {
      setError(errorMessage(cause, "无法保存密码，请重试。"))
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return <VaultSettingsDialog title={t("修改登录密码")} icon={<KeyRound size={17} />}
    description={noteId} initialFocus={currentPassword} busy={busy}
    close={() => { if (!pending.current) onClose() }}>
    <p className="vault-dialog-note" id={noteId}>{t("文件内容不需要重新加密。")}</p>
    <form onSubmit={save} aria-describedby={error ? errorId : undefined}>
      <div className="vault-dialog-fields">
        <label>{t("当前密码")}<Input ref={currentPassword} name="current" type="password" autoComplete="current-password" placeholder={t("输入当前密码")} disabled={busy} required /></label>
        <label>{t("新密码")}<Input name="password" type="password" autoComplete="new-password" placeholder={t("至少 10 个字符")} disabled={busy} required /></label>
        <label>{t("确认新密码")}<Input name="confirm" type="password" autoComplete="new-password" placeholder={t("再输入一次新密码")} disabled={busy} required /></label>
      </div>
      {error && <p className="compact-dialog-error" id={errorId} role="alert">{message(error)}</p>}
      <footer className="compact-dialog-actions">
        <Button variant="vault" disabled={busy} onClick={onClose}>{t("取消")}</Button>
        <Button variant="vault" type="submit" className="primary" disabled={busy}>{busy ? t("正在保存…") : t("保存")}</Button>
      </footer>
    </form>
  </VaultSettingsDialog>
}
