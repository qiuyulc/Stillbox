// Keep selection and keyboard ranges in full-list coordinates. Only the DOM is windowed.
export function vaultWindow(count: number, search: boolean, scrollTop: number, viewport: number) {
  const height = search ? 44 : 34
  const overscan = 10
  const top = Math.min(Math.max(0, scrollTop), Math.max(0, count * height - viewport))
  const start = count <= 100 ? 0 : Math.max(0, Math.floor(top / height) - overscan)
  const end = count <= 100 ? count : Math.min(count, Math.ceil((top + viewport) / height) + overscan)
  return { height, start, end, before: start * height, after: (count - end) * height }
}
