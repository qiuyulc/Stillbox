export type SelectionGesture = 'toggle' | 'range' | 'extend'

export function selectVisible(
  visible: readonly string[],
  current: ReadonlySet<string>,
  anchor: string | null,
  id: string,
  gesture: SelectionGesture,
): Set<string> {
  const next = new Set(visible.filter(value => current.has(value)))
  const end = visible.indexOf(id)
  if (end < 0) return next
  if (gesture === 'toggle') {
    if (!next.delete(id)) next.add(id)
    return next
  }
  const start = anchor === null ? -1 : visible.indexOf(anchor)
  const range = start < 0 ? [id] : visible.slice(Math.min(start, end), Math.max(start, end) + 1)
  return gesture === 'extend' ? new Set([...next, ...range]) : new Set(range)
}

export function acceptsSelectionShortcut(target: EventTarget | null) {
  return !(target instanceof Element && target.closest(
    'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"]',
  ))
}
