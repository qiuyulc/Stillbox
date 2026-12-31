import { useId, useState } from 'react'
import type { MotionPreference } from '../hooks/useAppPreferences'
import { useI18n } from '../lib/i18n'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select'

export function MotionSetting({ value, update, loading }: {
  value: MotionPreference
  update: (next: MotionPreference) => Promise<void>
  loading: boolean
}) {
  const { t } = useI18n()
  const id = useId()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function choose(next: string) {
    if (loading || busy || next === value) return
    if (next !== 'system' && next !== 'on' && next !== 'off') return
    setBusy(true)
    setFailed(false)
    try { await update(next) } catch { setFailed(true) } finally { setBusy(false) }
  }

  return <div className="language-panel motion-setting">
    <label htmlFor={id}>{t('动画效果')}</label>
    <Select value={value} disabled={loading || busy} onValueChange={next => void choose(next)}>
      <SelectTrigger id={id} busy={loading || busy}><SelectValue /></SelectTrigger>
      <SelectContent align="start">
        <SelectItem value="system">{t('跟随系统')}</SelectItem>
        <SelectItem value="on">{t('始终开启')}</SelectItem>
        <SelectItem value="off">{t('始终关闭')}</SelectItem>
      </SelectContent>
    </Select>
    {failed && <p className="error" role="alert">{t('无法保存动画设置，原设置未变。')}</p>}
  </div>
}
