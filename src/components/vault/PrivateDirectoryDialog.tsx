import type { UiMessage } from '../../lib/i18n/messages'
import { useI18n } from '../../lib/i18n'
import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { CompactDialog } from '../ui/compact-dialog'
import { errorMessage } from '../../lib/vault-api'

export function PrivateDirectoryDialog({ close, enterPrivate }: {
  close: () => void
  enterPrivate: (password: string) => Promise<boolean>
}) {
  const { t, message } = useI18n()
  const passwordInput = useRef<HTMLInputElement>(null)
  const noteId = useId()
  const errorId = useId()
  const inputId = useId()
  const pending = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<UiMessage>(null)

  useEffect(() => {
    if (!busy && error) passwordInput.current?.focus()
  }, [busy, error])

  async function enter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    const form = event.currentTarget
    const password = new FormData(form).get('password')
    if (typeof password !== 'string' || !password) return
    form.reset()
    pending.current = true
    setBusy(true)
    setError(null)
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

  return <CompactDialog title={t("进入私密目录")}
    description={noteId} initialFocus={passwordInput} busy={busy}
    close={() => { if (!pending.current) close() }}>
    <p id={noteId} className="compact-dialog-note">{t("请重新输入当前仓库的登录密码。")}</p>
    <form onSubmit={enter}>
      <div className="compact-dialog-fields">
        <label htmlFor={inputId}>{t("登录密码")}
          <Input ref={passwordInput} id={inputId} name="password" type="password" autoComplete="off" placeholder={t("输入登录密码")}
            disabled={busy} required aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined} />
        </label>
      </div>
      {error && <p id={errorId} className="compact-dialog-error" role="alert">{message(error)}</p>}
      <footer className="compact-dialog-actions">
        <Button variant="vault" disabled={busy} onClick={close}>{t("取消")}</Button>
        <Button variant="vault" type="submit" className="primary" loadingLabel={busy && t("正在验证…")}>{t("进入私密目录")}</Button>
      </footer>
    </form>
  </CompactDialog>
}
