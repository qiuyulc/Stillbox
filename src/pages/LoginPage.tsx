import type { FormEvent } from 'react'
import { FormError, OnboardingFrame } from '../components/OnboardingFrame'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'

export function LoginPage({ error, busy, onUnlock, onRecover, onChoose }: {
  error: string
  busy: boolean
  onUnlock: (password: string) => void
  onRecover: () => void
  onChoose: () => void
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const password = new FormData(event.currentTarget).get('password')
    if (!busy && typeof password === 'string') onUnlock(password)
  }

  return <OnboardingFrame login>
    <div className="step">保险箱已锁定</div>
    <h2>欢迎回来</h2>
    <p>输入密码，继续访问你的保险箱。</p>
    <form onSubmit={submit}>
      <label>登录密码<Input id="login" name="password" type="password" autoComplete="current-password" placeholder="输入密码" required /></label>
      <FormError message={error} />
      <Button variant="vault" type="submit" className="primary full" disabled={busy}>{busy ? '正在解锁…' : '解锁保险箱'}</Button>
    </form>
    <div className="links">
      <Button variant="vault" disabled={busy} onClick={onRecover}>忘记密码</Button>
      <Button variant="vault" className="subtle" disabled={busy} onClick={onChoose}>切换仓库</Button>
    </div>
  </OnboardingFrame>
}
