import { useI18n } from '../../lib/i18n'
import { useId, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { LoadingStatus } from '../ui/loading'
import { Button } from '../ui/button'
import { defaultShortcuts, describeShortcut, equalShortcut, isSupportedShortcut,
  modifierMatches, shortcutActions, shortcutModifier, shortcutNames } from '../../lib/vault-shortcuts'
import type { ShortcutAction, ShortcutBindings } from '../../lib/vault-shortcuts'

export function VaultShortcutSettings({ bindings, update, loading, loadError }: {
  bindings: ShortcutBindings
  update: (value: ShortcutBindings) => Promise<void>
  loading: boolean
  loadError: string
}) {
  const { t, message } = useI18n()
  const description = useId()
  const heading = useId()
  const [recording, setRecording] = useState<ShortcutAction | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  function cancelRecording() {
    setRecording(null)
    setError('')
  }

  async function apply(next: ShortcutBindings) {
    if (loading || saving) return
    setSaving(true)
    setRecording(null)
    setError('')
    try {
      await update(next)
    } catch {
      setError(t("无法保存快捷键，原来的设置未变。"))
    } finally {
      setSaving(false)
    }
  }

  function record(event: KeyboardEvent<HTMLButtonElement>, action: ShortcutAction) {
    if (recording !== action || event.key === 'Tab' || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
    event.preventDefault()
    event.stopPropagation()
    if (event.repeat) return
    if (event.key === 'Escape') {
      cancelRecording()
      return
    }
    if (['Meta', 'Control', 'Shift', 'Alt'].includes(event.key)) return
    if (!modifierMatches(event)) {
      setError(t("请按住 {0}，再按一个字母或数字，可以加 Shift。", shortcutModifier))
      return
    }
    const binding = { key: event.key.toLowerCase(), shift: event.shiftKey }
    if (!isSupportedShortcut(binding)) {
      setError(t("这个组合不能使用，请换一个字母或数字组合。"))
      return
    }
    const conflict = shortcutActions.find(other => other !== action && equalShortcut(bindings[other], binding))
    if (conflict) {
      setError(t("该组合已用于「{0}」，请换一个。", t(shortcutNames[conflict])))
      return
    }
    void apply({ ...bindings, [action]: binding })
  }

  return <div className="shortcut-settings-body" role="group" aria-labelledby={heading} aria-describedby={description}>
      <div className="shortcut-settings-heading">
        <h3 id={heading}>{t("快捷键")}</h3>
        {(loading || saving) && <LoadingStatus>{saving ? t("正在保存…") : t("正在读取设置…")}</LoadingStatus>}
        <Button variant="vault" className="settings-text-button" disabled={loading || saving}
          onClick={() => void apply(defaultShortcuts)}>{t("恢复默认")}</Button>
      </div>
      <p id={description} className="sr-only">{t("点击右侧按键，再按新的组合。所有仓库共用。")}</p>
      <ul className="shortcut-settings-list">
        {shortcutActions.map(action => <li key={action}>
          <span>{t(shortcutNames[action])}</span>
          <Button variant="vault" className="shortcut-binding" aria-label={t("修改{0}快捷键", t(shortcutNames[action]))}
            disabled={loading || saving} aria-pressed={recording === action} onClick={event => {
              // WebKit on macOS does not reliably focus a button after a mouse click.
              event.currentTarget.focus()
              setRecording(action)
              setError('')
            }}
            onBlur={() => { if (recording === action) setRecording(null) }}
            onKeyDown={event => record(event, action)}>
            {recording === action ? t("按下新组合…") : <kbd>{describeShortcut(bindings[action]).label}</kbd>}
          </Button>
        </li>)}
      </ul>
      {error && <p className="error" role="alert">{message(error)}</p>}
      {loadError && !error && <p className="error" role="status">{message(loadError)}</p>}
    </div>
}
