import { useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { reflowTop, vaultWindow } from '../lib/vault-window'

export function useVaultWindow(list: RefObject<HTMLDivElement | null>, count: number, search: boolean, grid: boolean, selected: number) {
  const [viewport, setViewport] = useState({ top: 0, height: 600, width: 0 })
  const rows = vaultWindow(count, search, viewport.top, viewport.height, grid ? viewport.width : undefined)
  const previousLayout = useRef(rows)
  useLayoutEffect(() => {
    const element = list.current
    if (!element) return
    const previous = previousLayout.current
    previousLayout.current = rows
    if (previous.columns !== rows.columns || previous.height !== rows.height) {
      element.scrollTop = reflowTop(previous, rows, viewport.top, element.clientHeight, selected)
    }
  }, [list, rows, viewport.top, selected])

  useLayoutEffect(() => {
    const element = list.current
    if (!element) return
    function measure() {
      if (!element) return
      const { scrollTop: top, clientHeight: height, clientWidth: width } = element
      setViewport(previous => previous.top === top && previous.height === height && previous.width === width
        ? previous : { top, height, width })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    element.addEventListener('scroll', measure, { passive: true })
    return () => {
      observer.disconnect()
      element.removeEventListener('scroll', measure)
    }
  }, [list, count, rows.columns, rows.height])

  return rows
}
