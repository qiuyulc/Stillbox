import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { defaultShortcuts, readLegacyShortcuts } from '../lib/vault-shortcuts'
import type { ShortcutBindings } from '../lib/vault-shortcuts'
import type { LanguagePreference } from '../lib/locales'

export type AppTheme = 'dark' | 'light' | 'system'
export type MotionPreference = 'system' | 'on' | 'off'
export type FocusLockDelay = 'off' | '10s' | '30s' | '1m' | '5m'
type AppPreferences = {
  shortcuts: ShortcutBindings | null
  language: LanguagePreference
  theme: AppTheme
  motion: MotionPreference
  focusLock: FocusLockDelay
}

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
  const [theme, setTheme] = useState<AppTheme>(() => window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
  const [motion, setMotion] = useState<MotionPreference>('system')
  const [focusLock, setFocusLock] = useState<FocusLockDelay>('30s')
  useLayoutEffect(() => {
    const root = document.documentElement
    if (theme !== 'system') {
      root.dataset.theme = theme
      return
    }

    const system = window.matchMedia('(prefers-color-scheme: dark)')
    const sync = () => { root.dataset.theme = system.matches ? 'dark' : 'light' }
    sync()
    system.addEventListener('change', sync)
    window.addEventListener('focus', sync)
    return () => {
      system.removeEventListener('change', sync)
      window.removeEventListener('focus', sync)
    }
  }, [theme])
  useLayoutEffect(() => {
    const root = document.documentElement
    if (motion !== 'system') {
      root.dataset.motion = motion
      return
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => { root.dataset.motion = reduced.matches ? 'off' : 'on' }
    sync()
    reduced.addEventListener('change', sync)
    window.addEventListener('focus', sync)
    return () => {
      reduced.removeEventListener('change', sync)
      window.removeEventListener('focus', sync)
    }
  }, [motion])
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
        setTheme(stored.theme ?? 'dark')
        setMotion(stored.motion ?? 'system')
        setFocusLock(stored.focusLock ?? '30s')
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

  async function updateTheme(next: AppTheme) {
    const stored = await invoke<AppPreferences>('save_app_theme', { theme: next })
    setTheme(stored.theme)
    setLoadError('')
  }

  async function updateMotion(next: MotionPreference) {
    const stored = await invoke<AppPreferences>('save_app_motion', { motion: next })
    setMotion(stored.motion)
    setLoadError('')
  }

  async function updateFocusLock(delay: FocusLockDelay) {
    const stored = await invoke<AppPreferences>('save_focus_lock', { delay })
    setFocusLock(stored.focusLock)
    setLoadError('')
  }

  return { bindings, language, theme, motion, focusLock, loading, loadError,
    update, updateLanguage, updateTheme, updateMotion, updateFocusLock }
}
