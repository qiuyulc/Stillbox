import { useEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { defaultShortcuts, readLegacyShortcuts } from '../lib/vault-shortcuts'
import type { ShortcutBindings } from '../lib/vault-shortcuts'

const save = (shortcuts: ShortcutBindings, onlyIfMissing: boolean) =>
  invoke<ShortcutBindings>('save_app_preferences', { shortcuts, onlyIfMissing })

async function loadPreferences(): Promise<ShortcutBindings | null> {
  const stored = await invoke<ShortcutBindings | null>('get_app_preferences')
  if (stored) return stored
  const legacy = readLegacyShortcuts()
  return legacy ? save(legacy, true) : null
}

export function useAppPreferences() {
  const [initial] = useState(readLegacyShortcuts)
  const [bindings, setBindings] = useState(initial ?? defaultShortcuts)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const initialRequest = useRef<Promise<ShortcutBindings | null> | null>(null)

  useEffect(() => {
    let active = true
    const request = initialRequest.current ??= loadPreferences()
    request.then(
      stored => { if (active && stored) setBindings(stored) },
      () => { if (active) setLoadError('未能读取应用配置，暂用现有快捷键。重新保存可更新本机配置。') },
    ).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  async function update(next: ShortcutBindings) {
    const stored = await save(next, false)
    setBindings(stored)
    setLoadError('')
  }

  return { bindings, loading, loadError, update }
}
