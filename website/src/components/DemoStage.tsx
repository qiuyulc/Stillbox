import { useEffect, useState } from 'react'
import type { RefObject } from 'react'
import type { WalkthroughChapter } from '../types'
import { AnimatePresence, LazyMotion, domAnimation, m } from 'motion/react'

export default function DemoStage({ area, photos, onReady }: { area: RefObject<HTMLElement | null>; photos: readonly WalkthroughChapter[]; onReady: (ready: boolean) => void }) {
  const [active, setActive] = useState(0)
  useEffect(() => {
    const container = area.current
    if (!container) return
    const chapters = [...container.querySelectorAll('.story-chapter')]
    let pending = 0
    const update = () => {
      pending = 0
      const line = window.innerHeight * .51
      let next = 0
      chapters.forEach((chapter, index) => {
        if (chapter.getBoundingClientRect().top <= line) next = index
      })
      setActive(next)
    }
    const schedule = () => { if (!pending) pending = requestAnimationFrame(update) }
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule, { passive: true })
    onReady(true)
    update()
    return () => {
      cancelAnimationFrame(pending)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      onReady(false)
    }
  }, [area, onReady])
  const photo = photos[active]
  return <div className="story-stage" aria-hidden="true">
    <LazyMotion features={domAnimation}>
      <AnimatePresence initial={false}>
        <m.figure key={photo.src} data-frame={active} className="story-frame story-motion-frame"
          initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -7 }}
          transition={{ duration: .24, ease: [.22, .61, .36, 1] }}>
          <img src={photo.src} alt="" width="2200" height="1380" decoding="async" />
        </m.figure>
      </AnimatePresence>
    </LazyMotion>
  </div>
}
