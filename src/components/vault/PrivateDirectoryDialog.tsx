import { useI18n } from '../../lib/i18n'
import { FolderLock, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { errorMessage } from '../../lib/vault-api'

export function PrivateDirectoryDialog({ close, enterPrivate }: {
  close: () => void
  enterPrivate: (password: string) => Promise<boolean>
}) {
  const { t, message } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  const errorId = useId()
  const inputId = useId()
  const pending = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  useEffect(() => {
    if (!busy) dialog.current?.querySelector<HTMLInputElement>('input[type=password]')?.focus()
  }, [busy])

  async function enter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    const form = event.currentTarget
    const password = new FormData(form).get('password')
    if (typeof password !== 'string' || !password) return
    form.reset()
    pending.current = true
    setBusy(true)
    setError('')
    try {
      if (await enterPrivate(password)) close()
      else setError(t("暂时无法进入，请重试。"))
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return <dialog ref={dialog} className="recovery-key-dialog vault-settings-dialog" aria-labelledby={title}
    onCancel={event => {
      event.preventDefault()
      if (!pending.current) close()
    }}>
    <header className="recovery-key-header">
      <FolderLock size={18} aria-hidden="true" />
      <h2 id={title}>{t("进入私密目录")}</h2>
      <Button variant="vault" className="settings-close" aria-label={t("关闭私密目录验证")} onClick={close} disabled={busy}>
        <X size={17} aria-hidden="true" />
      </Button>
    </header>
    <form onSubmit={enter}>
      <div className="recovery-key-body private-password-body">
        <p>{t("请重新输入当前仓库的登录密码。")}</p>
        <label htmlFor={inputId}>{t("登录密码")}</label>
        <Input id={inputId} name="password" type="password" autoComplete="off" placeholder={t("输入登录密码")}
          disabled={busy} required aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined} />
        {error && <p id={errorId} className="error" role="alert">{message(error)}</p>}
      </div>
      <footer className="recovery-key-footer">
        <Button variant="vault" disabled={busy} onClick={close}>{t("返回")}</Button>
        <Button variant="vault" type="submit" className="primary" disabled={busy}>{busy ? t("正在验证…") : t("进入私密目录")}</Button>
      </footer>
    </form>
  </dialog>
}
