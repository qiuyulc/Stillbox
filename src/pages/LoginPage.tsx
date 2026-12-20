import { useI18n } from '../lib/i18n'
import type { FormEvent, ReactNode } from 'react'
import { FormError, OnboardingFrame } from '../components/OnboardingFrame'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'

export function LoginPage({ error, status, busy, onUnlock, onRecover, onChoose, languageControl }: {
  error: string
  status: string
  busy: boolean
  onUnlock: (password: string) => void
  onRecover: () => void
  onChoose: () => void
  languageControl: ReactNode
}) {
  const { t, message } = useI18n()
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const password = new FormData(event.currentTarget).get('password')
    if (!busy && typeof password === 'string') onUnlock(password)
  }

  return <OnboardingFrame login>
    <div className="login-card-top">
      <div className="step">{t("保险箱已锁定")}</div>
      {languageControl}
    </div>
    <h2>{t("欢迎回来")}</h2>
    <p>{["离开窗口过久，保险箱已自动锁定", "已创建新仓库，请使用备份时的密码解锁。"].includes(status) ? message(status) : t("输入密码，继续访问你的保险箱。")}</p>
    <form onSubmit={submit}>
      <label>{t("登录密码")}<Input id="login" name="password" type="password" autoComplete="current-password" placeholder={t("输入密码")} required /></label>
      <FormError message={error} />
      <Button variant="vault" type="submit" className="primary full" disabled={busy}>{busy ? t("正在解锁…") : t("解锁保险箱")}</Button>
    </form>
    <div className="links">
      <Button variant="vault" disabled={busy} onClick={onRecover}>{t("忘记密码")}</Button>
      <Button variant="vault" className="subtle" disabled={busy} onClick={onChoose}>{t("切换仓库")}</Button>
    </div>
  </OnboardingFrame>
}
