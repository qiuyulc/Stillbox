import type { FormEvent } from 'react'
import { FormError, OnboardingFrame } from '../components/OnboardingFrame'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import type { PasswordInput } from '../lib/vault-api'

export function SetupPage({ repository, error, busy, onChoose, onSubmit }: {
  repository: string
  error: string
  busy: boolean
  onChoose: () => void
  onSubmit: (input: PasswordInput) => void
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    onSubmit({ password: String(fields.get('password') ?? ''), confirm: String(fields.get('confirm') ?? '') })
  }

  return <OnboardingFrame>
    <div className="step">01 / 初始化仓库</div>
    <h2>把私密文件放进一个安静的空间</h2>
    <p>加密文件只保存在本机，登录密码不会写入磁盘。</p>
    <form onSubmit={submit}>
      <label>仓库目录<div className="path"><span title={repository}>{repository}</span>
        <Button variant="vault" disabled={busy} onClick={onChoose}>选择目录</Button>
      </div></label>
      <label>登录密码<Input id="p" name="password" type="password" autoComplete="new-password" placeholder="至少 10 个字符" required /></label>
      <label>再次输入密码<Input id="pc" name="confirm" type="password" autoComplete="new-password" placeholder="再输入一次密码" required /></label>
      <FormError message={error} />
      <Button variant="vault" type="submit" className="primary full" disabled={busy}>创建保险箱</Button>
    </form>
  </OnboardingFrame>
}
