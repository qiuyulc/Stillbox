import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { Icon } from './Icons'

// Decorative screen print only. The slider never handles user files or runs encryption.
function drawPattern(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const cols = 60, rows = 40, size = canvas.width / cols
  const inks = ['#131416', '#242325', '#36312e', '#583831', '#a94930', '#e96639', '#fe9757', '#ffd599']
  const symbols = '0123456789ABCDEF+#*/'
  ctx.font = 'bold 17px monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = col * size, y = row * size
      const sky = row < 21 + Math.sin(col * .35) * 2
      const tone = sky ? 3.6 : 1.3
      const level = Math.max(0, Math.min(7, Math.floor(tone + (Math.random() - .5) * 6)))
      ctx.fillStyle = inks[level]
      ctx.fillRect(x, y, size, size)
      if (Math.random() < .7) {
        ctx.fillStyle = inks[Math.random() < .22 ? 7 : (level + 3) % 7]
        ctx.fillText(symbols[Math.floor(Math.random() * symbols.length)], x + size / 2, y + size / 2)
      }
    }
  }
}

export function PrivatePrint({ zh }: { zh: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [reveal, setReveal] = useState(61)
  const [dragging, setDragging] = useState(false)
  const [untouched, setUntouched] = useState(true)
  const hidden = reveal === 0
  const toggleLabel = hidden ? (zh ? '解锁样片' : 'Unlock sample') : (zh ? '锁住样片' : 'Lock sample')
  const hint = zh ? '向左拖动加密，向右还原' : 'Slide left to hide, right to reveal'

  useEffect(() => {
    if (canvas.current) drawPattern(canvas.current)
  }, [])

  return <figure className="print-stack" aria-label={zh ? '照片加密效果演示' : 'Photo privacy simulation'}>
    <div className="negative" aria-hidden="true">
      <span>STILLBOX  400　 ▸　 24A</span>
    </div>
    <div className="print">
      <div className="photograph" data-dragging={dragging} data-intro={untouched}
        style={{ '--reveal': reveal + '%' } as CSSProperties}>
        <img src="./coast.webp" alt={zh ? '海边日落样片' : 'Sample sunset at the coast'}
          width="1536" height="1024" fetchPriority="high" draggable="false" />
        <canvas ref={canvas} width="1440" height="960" aria-hidden="true" />
        <span className="scanner" aria-hidden="true">
          <span className="grip">
            <svg width="36" height="24" viewBox="0 0 36 24" fill="none" stroke="currentColor"
              strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="m5 9-3 3 3 3m26-6 3 3-3 3"/>
              <rect x="11.5" y="10" width="13" height="10" rx="2.4" fill="currentColor" />
              <path d={reveal === 100 ? 'M14 10V7a4 4 0 0 1 8 0' : 'M14 10V7a4 4 0 0 1 8 0v3'} />
              <path d="M18 14v2" stroke="white"/>
            </svg>
          </span>
        </span>
        <input type="range" min="0" max="100" value={reveal} aria-label={hint}
          aria-valuetext={zh ? '照片可见 ' + reveal + '%' : reveal + '% visible'}
          onPointerDown={() => { setUntouched(false); setDragging(true) }}
          onLostPointerCapture={() => setDragging(false)}
          onPointerUp={() => setDragging(false)}
          onPointerCancel={() => setDragging(false)}
          onChange={event => { setUntouched(false); setReveal(event.currentTarget.valueAsNumber) }} />
      </div>
      <div className="print-caption">
        <span className="file-name">{hidden ? 'F78A90B1-3C24' : 'IMG_0724.JPG'}</span>
        <button type="button" onClick={() => {
          setUntouched(false)
          setReveal(hidden ? 100 : 0)
        }}>
          <Icon name={hidden ? 'unlock' : 'timer'} size={14} />{toggleLabel}
        </button>
      </div>
    </div>
    <figcaption className="annotation">
      <svg aria-hidden="true" width="53" height="32" viewBox="0 0 53 32" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M50 28C27 29 9 22 7 4M2 14 7 3l9 9" />
      </svg>
      {hint}
    </figcaption>
  </figure>
}
