import { useI18n } from '../lib/i18n'
import { KeyRound } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from './ui/button'
import { Input } from './ui/input'

import type { PasswordChange } from '../lib/vault-api'

export function PasswordDialog({ onClose, onChange }: {
  onClose: () => void
  onChange: (input: PasswordChange) => Promise<void>
}) {
  const { t, message } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const pending = useRef(false)
  const title = useId()
  const errorId = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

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
    setError('')
    try {
      await onChange(input)
      form.reset()
      onClose()
    } catch (cause) {
      setError(typeof cause === 'string' ? cause : t("无法保存密码，请重试。"))
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return <dialog ref={dialog} className="recovery-key-dialog password-dialog" aria-labelledby={title}
    onCancel={event => { event.preventDefault(); if (!pending.current) onClose() }}>
    <form onSubmit={save}>
      <header className="recovery-key-header">
        <KeyRound size={19} aria-hidden="true" />
        <h2 id={title}>{t("修改登录密码")}</h2>
      </header>
      <div className="recovery-key-body">
        <p>{t("文件内容不需要重新加密。")}</p>
        <label>{t("当前密码")}<Input name="current" type="password" autoComplete="current-password" placeholder={t("输入当前密码")} disabled={busy} required /></label>
        <label>{t("新密码")}<Input name="password" type="password" autoComplete="new-password" placeholder={t("至少 10 个字符")} disabled={busy} required /></label>
        <label>{t("确认新密码")}<Input name="confirm" type="password" autoComplete="new-password" placeholder={t("再输入一次新密码")} disabled={busy} required /></label>
        {error && <p className="error password-dialog-error" id={errorId} role="alert">{message(error)}</p>}
      </div>
      <footer className="recovery-key-footer">
        <Button variant="vault" disabled={busy} onClick={onClose}>{t("取消")}</Button>
        <Button variant="vault" type="submit" className="primary" disabled={busy}>{busy ? t("正在保存…") : t("保存")}</Button>
      </footer>
    </form>
  </dialog>
}
