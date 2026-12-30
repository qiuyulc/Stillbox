import React from 'react'
import ReactDOM from 'react-dom/client'
import { MemoryRouter } from 'react-router'
import App from './App'
import './App.css'
import './desktop.css'
const root = document.getElementById('root')!
const overlayTitleBar = '__TAURI_INTERNALS__' in window && /Macintosh/.test(navigator.userAgent)
root.classList.toggle('mac-window-overlay', overlayTitleBar)

// WebKit can start a selection on container whitespace and paint over unselectable children.
function preventAccidentalSelection(event: Event) {
  const node = event.target
  const element = node instanceof Element ? node : node instanceof Node ? node.parentElement : null
  const selectable = element?.closest(
    'input:not([type="range"]), textarea, [contenteditable="true"], .viewerBody pre, .error, ' +
    '.recovery-words, .code, .repository-error, .move-destination-error, .recovery-key-error, ' +
    '.image-fallback, .preview-message[role="alert"]',
  )
  if (!selectable) event.preventDefault()
}
// WebKit may treat showModal() and explicit focus() as keyboard focus after a click.
function keyboardNavigation(event: KeyboardEvent) {
  if (event.key === 'Tab' || event.key.startsWith('Arrow')) {
    document.documentElement.dataset.keyboardNavigation = ''
  }
}
function pointerNavigation() {
  delete document.documentElement.dataset.keyboardNavigation
}
document.addEventListener('keydown', keyboardNavigation, true)
document.addEventListener('pointerdown', pointerNavigation, true)

const preventNativeContextMenu = (event: MouseEvent) => event.preventDefault()
root.addEventListener('selectstart', preventAccidentalSelection)
root.addEventListener('contextmenu', preventNativeContextMenu)
import.meta.hot?.dispose(() => {
  document.removeEventListener('keydown', keyboardNavigation, true)
  document.removeEventListener('pointerdown', pointerNavigation, true)
  root.removeEventListener('selectstart', preventAccidentalSelection)
  root.removeEventListener('contextmenu', preventNativeContextMenu)
})


ReactDOM.createRoot(root).render(
  <React.StrictMode>
    {overlayTitleBar && <div className="window-drag-region" data-tauri-drag-region aria-hidden="true" />}
    <MemoryRouter><App /></MemoryRouter>
  </React.StrictMode>,
)
