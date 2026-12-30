import { Languages } from 'lucide-react'
import { useId, useState } from 'react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select'
import { useI18n } from '../lib/i18n'
import type { LanguagePreference } from '../lib/locales'

export function LanguageSelector({ value, update, loading, compact = false }: {
  value: LanguagePreference
  update: (value: LanguagePreference) => Promise<void>
  loading: boolean
  compact?: boolean
}) {
  const { t } = useI18n()
  const id = useId()
  const currentLabel = value === 'system' ? t('跟随系统') : value === 'zh-CN' ? '简体中文' : 'English'
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function select(next: LanguagePreference) {
    if (busy || loading || next === value) return
    setBusy(true)
    setFailed(false)
    try { await update(next) } catch { setFailed(true) } finally { setBusy(false) }
  }

  return <div className={compact ? 'language-panel language-panel-compact' : 'language-panel'}>
    <label htmlFor={id}><Languages size={15} aria-hidden="true" />{t('界面语言')}</label>
    <Select value={value} disabled={loading || busy} onValueChange={next => {
      if (next === 'system' || next === 'zh-CN' || next === 'en') void select(next)
    }}>
      <SelectTrigger id={id} busy={loading || busy}><SelectValue>{currentLabel}</SelectValue></SelectTrigger>
      <SelectContent align="start">
        <SelectItem value="system">{t('跟随系统')}</SelectItem>
        <SelectItem value="zh-CN" lang="zh-CN">简体中文</SelectItem>
        <SelectItem value="en" lang="en">English</SelectItem>
      </SelectContent>
    </Select>
    {failed && <p className="error" role="alert">{t('无法保存语言设置，原设置未变。')}</p>}
  </div>
}
