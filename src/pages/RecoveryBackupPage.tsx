import type { UiMessage } from '../lib/i18n/messages'
import { useI18n } from '../lib/i18n'
import { useState } from 'react'
import { FormError, OnboardingFrame } from '../components/OnboardingFrame'
import { Button } from '../components/ui/button'
import { copyPlainText } from '../lib/clipboard'

export function RecoveryBackupPage({ phrase, error, busy, onDone }: {
  phrase: string
  error: UiMessage
  busy: boolean
  onDone: () => void
}) {
  const { t } = useI18n()
  const [copyError, setCopyError] = useState('')
  const [copying, setCopying] = useState(false)

  async function copyAndContinue() {
    setCopyError('')
    setCopying(true)
    try {
      await copyPlainText(phrase)
      onDone()
    } catch {
      setCopyError(t("无法复制，请按顺序抄写助记词，再继续。"))
    } finally {
      setCopying(false)
    }
  }

  return <OnboardingFrame>
    <div className="step">{t("02 / 保存恢复码")}</div>
    <h2>{t("先保存这串恢复码")}</h2>
    <p>{t("它是忘记密码后的唯一找回方式，不会再次显示。")}</p>
    <div className="code">{phrase}</div>
    <FormError busy={busy || copying} message={copyError || error} />
    <Button variant="vault" className="primary full" disabled={busy || !phrase} loadingLabel={copying ? t("正在复制…") : busy && !copyError && t("正在打开保险箱…")} onClick={copyAndContinue}>{t("复制并进入保险箱")}</Button>
    {copyError && <div className="actions"><Button variant="vault" loadingLabel={busy && t("正在打开保险箱…")} onClick={onDone}>{t("我已抄写")}</Button></div>}
  </OnboardingFrame>
}
