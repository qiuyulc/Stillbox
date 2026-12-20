export type Shortcut = { key: string; shift: boolean }
export const shortcutNames = {
  search: '搜索当前目录',
  newFolder: '新建文件夹',
  lock: '立即锁定',
}
export type ShortcutAction = keyof typeof shortcutNames
export type ShortcutBindings = Record<ShortcutAction, Shortcut>

export const shortcutActions: ShortcutAction[] = ['search', 'newFolder', 'lock']
export const defaultShortcuts: ShortcutBindings = {
  search: { key: 'f', shift: false },
  newFolder: { key: 'n', shift: true },
  lock: { key: 'l', shift: true },
}

const storageKey = 'stillbox.shortcuts.v1'
export const isMac = /Mac/i.test(navigator.platform || navigator.userAgent)
export const shortcutModifier = isMac ? '⌘ Command' : 'Ctrl'

// Keep common native editing and window commands available.
const reserved = new Set(['a', 'c', 'h', 'm', 'q', 'v', 'w', 'x', 'z'])
const reservedShifted = new Set(['h', 'q', 'w', 'z'])

export function isSupportedShortcut(binding: Shortcut) {
  return /^[a-z0-9]$/.test(binding.key) && typeof binding.shift === 'boolean' &&
    !((binding.shift ? reservedShifted : reserved).has(binding.key))
}

export function equalShortcut(left: Shortcut, right: Shortcut) {
  return left.key === right.key && left.shift === right.shift
}

export function readLegacyShortcuts(): ShortcutBindings | null {
  try {
    const data: Partial<ShortcutBindings> | null = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    if (!data || typeof data !== 'object') return null
    const values = { ...defaultShortcuts }
    for (const action of shortcutActions) {
      const binding = data[action]
      if (binding && isSupportedShortcut(binding)) values[action] = binding
    }
    return shortcutActions.some((action, i) => shortcutActions.slice(0, i)
      .some(other => equalShortcut(values[action], values[other]))) ? null : values
  } catch {
    return null
  }
}

export function modifierMatches(event: Pick<KeyboardEvent, 'metaKey' | 'ctrlKey' | 'altKey'>) {
  return !event.altKey && (isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey)
}

export function describeShortcut({ key, shift }: Shortcut) {
  const letter = key.toUpperCase()
  return {
    aria: [isMac ? 'Meta' : 'Control', ...(shift ? ['Shift'] : []), letter].join('+'),
    label: isMac ? '⌘' + (shift ? '⇧' : '') + letter : 'Ctrl+' + (shift ? 'Shift+' : '') + letter,
  }
}
