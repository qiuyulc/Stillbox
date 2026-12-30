import { Check, Monitor, Moon, Sun } from 'lucide-react'
import { useId, useState } from 'react'
import { useI18n } from '../lib/i18n'
import type { AppTheme } from '../hooks/useAppPreferences'
import { Button } from './ui/button'

export function ThemePicker({ current, loading, update }: {
  current: AppTheme
  loading: boolean
  update: (value: AppTheme) => Promise<void>
}) {
  const { t } = useI18n()
  const heading = useId()
  const [saving, setSaving] = useState<AppTheme | null>(null)
  const [failed, setFailed] = useState(false)

  async function choose(value: AppTheme) {
    if (saving || loading || value === current) return
    setSaving(value)
    setFailed(false)
    try {
      await update(value)
    } catch {
      setFailed(true)
    } finally {
      setSaving(null)
    }
  }

  return <div className="theme-picker">
    <span id={heading} className="settings-row-label">{t("外观主题")}</span>
    <div className="theme-options" role="group" aria-labelledby={heading}>
      {(['dark', 'light', 'system'] as const).map(theme => {
        const selected = theme === current
        const Icon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor
        return <Button key={theme} variant="vault" className="theme-option" aria-pressed={selected}
          disabled={loading || saving !== null} loadingLabel={saving === theme && t("正在保存…")} onClick={() => void choose(theme)}>
          <span className="theme-option-title">
            <Icon size={14} aria-hidden="true" />
            {theme === 'dark' ? t("暗色") : theme === 'light' ? t("亮色") : t("跟随系统")}
            {selected && <Check size={13} className="theme-selected" aria-hidden="true" />}
          </span>
        </Button>
      })}
    </div>
    {failed && <p className="error" role="alert">{t("无法保存主题，原设置未变。")}</p>}
  </div>
}
