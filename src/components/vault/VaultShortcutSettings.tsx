import { useId, useState } from 'react'
import type { KeyboardEvent } from 'react'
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
  const description = useId()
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
      setError('无法保存快捷键，原来的设置未变。')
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
      setError(`请按住 ${shortcutModifier}，再按一个字母或数字，可以加 Shift。`)
      return
    }
    const binding = { key: event.key.toLowerCase(), shift: event.shiftKey }
    if (!isSupportedShortcut(binding)) {
      setError('这个组合不能使用，请换一个字母或数字组合。')
      return
    }
    const conflict = shortcutActions.find(other => other !== action && equalShortcut(bindings[other], binding))
    if (conflict) {
      setError(`该组合已用于「${shortcutNames[conflict]}」，请换一个。`)
      return
    }
    void apply({ ...bindings, [action]: binding })
  }

  return <div className="shortcut-settings-body" aria-describedby={description}>
      <p id={description}>点击右侧按键，再按新的组合。所有仓库共用。</p>
      <ul className="shortcut-settings-list">
        {shortcutActions.map(action => <li key={action}>
          <span>{shortcutNames[action]}</span>
          <Button variant="vault" className="shortcut-binding" aria-label={`修改${shortcutNames[action]}快捷键`}
            disabled={loading || saving} aria-pressed={recording === action} onClick={event => {
              // WebKit on macOS does not reliably focus a button after a mouse click.
              event.currentTarget.focus()
              setRecording(action)
              setError('')
            }}
            onBlur={() => { if (recording === action) setRecording(null) }}
            onKeyDown={event => record(event, action)}>
            {recording === action ? '按下新组合…' : <kbd>{describeShortcut(bindings[action]).label}</kbd>}
          </Button>
        </li>)}
      </ul>
      {error && <p className="error" role="alert">{error}</p>}
      {loadError && !error && <p className="error" role="status">{loadError}</p>}
      <div className="shortcut-settings-actions">
        <Button variant="vault" disabled={loading || saving} onClick={() => void apply(defaultShortcuts)}>恢复默认</Button>
        {(loading || saving) && <small role="status">{saving ? '正在保存…' : '正在读取设置…'}</small>}
      </div>
    </div>
}
