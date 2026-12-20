/** Called only from an explicit Copy button. */
export async function copyPlainText(value: string) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value)
      return
    }
  } catch {
    // The desktop WebView may not expose the async clipboard API on its custom origin.
  }

  const active = document.activeElement
  const input = document.createElement('textarea')
  input.value = value
  input.readOnly = true
  input.tabIndex = -1
  input.style.cssText = 'position:fixed;inset:0 auto auto 0;opacity:0;pointer-events:none;user-select:text;-webkit-user-select:text'
  document.body.append(input)
  try {
    input.focus({ preventScroll: true })
    input.select()
    if (!document.execCommand('copy')) throw new Error('Clipboard unavailable')
  } finally {
    input.remove()
    if (active instanceof HTMLElement) active.focus({ preventScroll: true })
  }
}
