import { useEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { defaultShortcuts, readLegacyShortcuts } from '../lib/vault-shortcuts'
import type { ShortcutBindings } from '../lib/vault-shortcuts'
import type { LanguagePreference } from '../lib/locales'

type AppPreferences = { shortcuts: ShortcutBindings | null; language: LanguagePreference }

const save = (shortcuts: ShortcutBindings, onlyIfMissing: boolean) =>
  invoke<AppPreferences>('save_app_preferences', { shortcuts, onlyIfMissing })

async function loadPreferences(): Promise<AppPreferences> {
  const stored = await invoke<AppPreferences>('get_app_preferences')
  const legacy = stored.shortcuts ? null : readLegacyShortcuts()
  return legacy ? save(legacy, true) : stored
}

export function useAppPreferences() {
  const [bindings, setBindings] = useState(() => readLegacyShortcuts() ?? defaultShortcuts)
  const [language, setLanguage] = useState<LanguagePreference>('system')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const initialRequest = useRef<Promise<AppPreferences> | null>(null)

  useEffect(() => {
    let active = true
    const request = initialRequest.current ??= loadPreferences()
    request.then(
      stored => {
        if (!active) return
        setLanguage(stored.language)
        if (stored.shortcuts) setBindings(stored.shortcuts)
      },
      () => { if (active) setLoadError('未能读取应用配置，暂用现有快捷键。重新保存可更新本机配置。') },
    ).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  async function update(next: ShortcutBindings) {
    const stored = await save(next, false)
    setBindings(stored.shortcuts ?? defaultShortcuts)
    setLoadError('')
  }

  async function updateLanguage(next: LanguagePreference) {
    const stored = await invoke<AppPreferences>('save_app_language', { language: next })
    setLanguage(stored.language)
    setLoadError('')
  }

  return { bindings, language, loading, loadError, update, updateLanguage }
}
