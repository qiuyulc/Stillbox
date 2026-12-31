// Keep selection and keyboard ranges in full-list coordinates. Only the DOM is windowed.
export function vaultWindow(count: number, search: boolean, scrollTop: number, viewport: number, gridWidth?: number) {
  const grid = gridWidth !== undefined
  const columns = grid ? Math.max(1, Math.floor(gridWidth / 144)) : 1
  // Include both margins in each virtual row so spacer heights stay exact.
  const margin = grid ? 4 : 0
  const itemHeight = grid ? (search ? 174 : 156) : (search ? 44 : 34)
  const height = itemHeight + 2 * margin
  const rows = Math.ceil(count / columns)
  const overscan = grid ? 1 : 10
  const top = Math.min(Math.max(0, scrollTop), Math.max(0, rows * height - viewport))
  const all = !grid && count <= 100
  const first = all ? 0 : Math.max(0, Math.floor(top / height) - overscan)
  const last = all ? rows : Math.min(rows, Math.ceil((top + viewport) / height) + overscan)
  return {
    height, itemHeight, margin, columns, start: first * columns, end: Math.min(count, last * columns),
    before: first * height, after: (rows - last) * height,
  }
}

type Layout = Pick<ReturnType<typeof vaultWindow>, 'columns' | 'height'>

// Resizing the window can change the column count. Keep a visible selection on screen
// without jumping back to a selection the user has already scrolled past.
export function reflowTop(previous: Layout, next: Layout, top: number, viewport: number, selected: number) {
  const first = Math.floor(top / previous.height) * previous.columns
  const anchor = Math.floor(first / next.columns) * next.height
  if (selected < first || Math.floor(selected / previous.columns) * previous.height >= top + viewport) return anchor
  const bottom = (Math.floor(selected / next.columns) + 1) * next.height
  return Math.max(anchor, bottom - viewport)
}
