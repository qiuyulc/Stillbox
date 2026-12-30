import { useId, useState } from 'react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select'
import type { FocusLockDelay } from '../hooks/useAppPreferences'
import { useI18n } from '../lib/i18n'

const choices = {
  off: '不自动锁定',
  '10s': '10 秒后',
  '30s': '30 秒后',
  '1m': '1 分钟后',
  '5m': '5 分钟后',
} as const satisfies Record<FocusLockDelay, string>

export function FocusLockSetting({ value, update, loading }: {
  value: FocusLockDelay
  update: (delay: FocusLockDelay) => Promise<void>
  loading: boolean
}) {
  const { t } = useI18n()
  const id = useId()
  const hint = useId()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function choose(next: string) {
    if (loading || busy || next === value || !Object.prototype.hasOwnProperty.call(choices, next)) return
    setBusy(true)
    setFailed(false)
    try { await update(next as FocusLockDelay) } catch { setFailed(true) } finally { setBusy(false) }
  }

  return <div className="language-panel focus-lock-setting">
    <label htmlFor={id}>{t('失焦自动锁定')}</label>
    <Select value={value} disabled={loading || busy} onValueChange={next => void choose(next)}>
      <SelectTrigger id={id} busy={loading || busy} aria-describedby={hint}><SelectValue /></SelectTrigger>
      <SelectContent align="start">
        {Object.entries(choices).map(([delay, label]) => <SelectItem key={delay} value={delay}>{t(label)}</SelectItem>)}
      </SelectContent>
    </Select>
    <small id={hint} className="focus-lock-hint">{t('切换到其他窗口后计时，返回时取消。')}</small>
    {failed && <p className="error" role="alert">{t('无法保存自动锁定设置，原设置未变。')}</p>}
  </div>
}
