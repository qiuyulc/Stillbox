import { getCurrentWindow } from '@tauri-apps/api/window'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

export function useVaultDrop(
  area: RefObject<HTMLElement | null>,
  enabled: boolean,
  onDrop: (paths: string[]) => void,
) {
  const [hovering, setHovering] = useState(false)
  const latest = useRef({ enabled, onDrop })
  useLayoutEffect(() => {
    latest.current = { enabled, onDrop }
    if (!enabled) setHovering(false)
  }, [enabled, onDrop])

  useEffect(() => {
    let disposed = false
    let draggingFiles = false

    function hitsList(position: { x: number; y: number }) {
      if (!latest.current.enabled || !area.current || document.querySelector('dialog[open]')) return false
      // Wry's WKWebView sends AppKit points; WebView2 sends Win32 client pixels.
      const scale = /Windows/i.test(navigator.userAgent) ? window.devicePixelRatio || 1 : 1
      const x = position.x / scale
      const y = position.y / scale
      const bounds = area.current.getBoundingClientRect()
      return x >= bounds.left && x < bounds.right && y >= bounds.top && y < bounds.bottom
    }

    const registration = Promise.resolve().then(() => getCurrentWindow().onDragDropEvent(({ payload }) => {
      if (disposed) return
      if (payload.type === 'leave') {
        draggingFiles = false
        setHovering(false)
      } else if (payload.type === 'drop') {
        draggingFiles = false
        setHovering(false)
        if (payload.paths.length && hitsList(payload.position)) latest.current.onDrop(payload.paths)
      } else {
        if (payload.type === 'enter') draggingFiles = payload.paths.length > 0
        setHovering(draggingFiles && hitsList(payload.position))
      }
    })).catch(() => undefined)

    return () => {
      disposed = true
      void registration.then(unlisten => unlisten?.()).catch(() => {})
    }
  }, [area])

  return enabled && hovering
}
