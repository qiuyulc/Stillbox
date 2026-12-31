import { useEffect } from 'react'
import type { RefObject } from 'react'
import { equalShortcut, modifierMatches, shortcutActions } from '../lib/vault-shortcuts'
import type { ShortcutBindings } from '../lib/vault-shortcuts'

export function useVaultShortcuts({ bindings, searchInput, newFolder, lock, blocked }: {
  bindings: ShortcutBindings
  searchInput: RefObject<HTMLInputElement | null>
  newFolder: () => void
  lock: () => void
  blocked: boolean
}) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (blocked || event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
          !modifierMatches(event) || document.fullscreenElement || document.querySelector('.vault-video-expanded')) return

      const key = { key: event.key.toLowerCase(), shift: event.shiftKey }
      const action = shortcutActions.find(action => equalShortcut(bindings[action], key))
      if (!action) return
      // A grid preview replaces the side pane. Keep manual locking available there.
      const modal = action === 'lock' ? 'dialog[open]:not(.grid-preview-dialog)' : 'dialog[open]'
      if (document.querySelector(modal)) return

      // Handle only the focused vault window; never register global OS shortcuts.
      event.preventDefault()
      if (event.repeat) return

      if (action === 'search') {
        searchInput.current?.focus()
        searchInput.current?.select()
      } else if (action === 'newFolder') newFolder()
      else if (action === 'lock') lock()
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [bindings, searchInput, newFolder, lock, blocked])
}
