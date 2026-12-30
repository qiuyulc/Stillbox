import { useLayoutEffect, useState } from 'react'
import type { RefObject } from 'react'
import { vaultWindow } from '../lib/vault-window'

export function useVaultWindow(list: RefObject<HTMLDivElement | null>, count: number, search: boolean) {
  const [viewport, setViewport] = useState({ top: 0, height: 600 })
  useLayoutEffect(() => {
    const element = list.current
    if (!element) return
    function measure() {
      if (!element) return
      const top = element.scrollTop
      const height = element.clientHeight
      setViewport(previous => previous.top === top && previous.height === height ? previous : { top, height })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    element.addEventListener('scroll', measure, { passive: true })
    return () => {
      observer.disconnect()
      element.removeEventListener('scroll', measure)
    }
  }, [list, count, search])

  return vaultWindow(count, search, viewport.top, viewport.height)
}
