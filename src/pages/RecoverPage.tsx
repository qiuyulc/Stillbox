import type { UiMessage } from '../lib/i18n/messages'
import { useI18n } from '../lib/i18n'
import type { FormEvent } from 'react'
import { FormError, OnboardingFrame } from '../components/OnboardingFrame'
import { UserGuideButton } from '../components/UserGuide'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Textarea } from '../components/ui/textarea'
import type { RecoveryInput } from '../lib/vault-api'

export function RecoverPage({ error, busy, onBack, onSubmit }: {
  error: UiMessage
  busy: boolean
  onBack: () => void
  onSubmit: (input: RecoveryInput) => void
}) {
  const { t } = useI18n()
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
    <div className="step">{t("恢复访问权限")}</div>
    <h2>{t("使用恢复码重置密码")}</h2>
    <p>{t("输入最近一次保存的 12 个英文单词。")}</p>
    <form onSubmit={submit}>
      <label>{t("恢复码")}<Textarea id="rc" name="recovery" rows={3} placeholder={t("输入或粘贴 12 个英文单词")} required /></label>
      <label>{t("新密码")}<Input id="rp" name="password" type="password" autoComplete="new-password" placeholder={t("至少 10 个字符")} required /></label>
      <label>{t("确认新密码")}<Input id="rpc" name="confirm" type="password" autoComplete="new-password" placeholder={t("再输入一次新密码")} required /></label>
      <FormError busy={busy} message={error} />
      <div className="actions">
        <Button variant="vault" disabled={busy} onClick={onBack}>{t("返回")}</Button>
        <Button variant="vault" type="submit" className="primary" loadingLabel={busy && t("正在重置密码…")}>{t("重置密码")}</Button>
      </div>
    </form>
    <div className="user-guide-onboarding"><UserGuideButton disabled={busy} /></div>
  </OnboardingFrame>
}
