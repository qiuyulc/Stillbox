import type { FormEvent } from 'react'
import { FormError, OnboardingFrame } from '../components/OnboardingFrame'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Textarea } from '../components/ui/textarea'
import type { RecoveryInput } from '../lib/vault-api'

export function RecoverPage({ error, busy, onBack, onSubmit }: {
  error: string
  busy: boolean
  onBack: () => void
  onSubmit: (input: RecoveryInput) => void
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    onSubmit({
      recovery: String(fields.get('recovery') ?? ''),
      password: String(fields.get('password') ?? ''),
      confirm: String(fields.get('confirm') ?? ''),
    })
  }

  return <OnboardingFrame>
    <div className="step">恢复访问权限</div>
    <h2>使用恢复码重置密码</h2>
    <p>输入最近一次保存的 12 个英文单词。</p>
    <form onSubmit={submit}>
      <label>恢复码<Textarea id="rc" name="recovery" rows={3} placeholder="输入或粘贴 12 个英文单词" required /></label>
      <label>新密码<Input id="rp" name="password" type="password" autoComplete="new-password" placeholder="至少 10 个字符" required /></label>
      <label>确认新密码<Input id="rpc" name="confirm" type="password" autoComplete="new-password" placeholder="再输入一次新密码" required /></label>
      <FormError message={error} />
      <div className="actions">
        <Button variant="vault" disabled={busy} onClick={onBack}>返回</Button>
        <Button variant="vault" type="submit" className="primary" disabled={busy}>重置密码</Button>
      </div>
    </form>
  </OnboardingFrame>
}
