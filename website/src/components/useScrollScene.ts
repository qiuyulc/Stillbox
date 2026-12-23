import { useEffect, useRef } from 'react'

// The same media query disables both the sticky layout and scroll-driven updates.
export function useScrollScene<T extends HTMLElement>(update: (node: T, height: number) => void) {
  const ref = useRef<T>(null)
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const motion = window.matchMedia('(prefers-reduced-motion: no-preference)')
    let frame = 0
    function render() {
      frame = 0
      if (node) update(node, window.innerHeight)
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(render)
    }
    function stop() {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      cancelAnimationFrame(frame)
      frame = 0
    }
    function sync() {
      stop()
      if (!motion.matches) return
      window.addEventListener('scroll', schedule, { passive: true })
      window.addEventListener('resize', schedule)
      schedule()
    }
    sync()
    motion.addEventListener('change', sync)
    return () => {
      stop()
      motion.removeEventListener('change', sync)
    }
  }, [update])
  return ref
}
