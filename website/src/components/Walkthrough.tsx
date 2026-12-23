import { useCallback, useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { Locale, HomeContent } from '../types'
import { useScrollScene } from './useScrollScene'
import { Icon } from './Icons'

type Props = { lang: Locale; data: HomeContent; autoPlay: boolean }
const duration = 6000
const number = (n: number) => String(n).padStart(2, '0')

export function Walkthrough({ lang, data, autoPlay }: Props) {
  const zh = lang === 'zh-CN'
  const [active, setActive] = useState(0)
  const [mode, setMode] = useState<'manual' | 'playing' | 'paused'>(autoPlay ? 'playing' : 'manual')
  const playing = mode === 'playing'
  const tabs = useRef<(HTMLButtonElement | null)[]>([])
  const dialog = useRef<HTMLDialogElement>(null)
  const enlarged = useRef<HTMLDivElement>(null)
  const current = data.chapters[active]
  const total = data.chapters.length

  const lastStep = useRef(0)
  const track = useScrollScene(useCallback((node: HTMLElement) => {
    const panel = node.firstElementChild
    if (!panel || dialog.current?.open) return
    const distance = node.offsetHeight - panel.clientHeight
    if (distance <= 0) return
    const ratio = (panel.getBoundingClientRect().top - node.getBoundingClientRect().top) / distance
    const step = Math.max(0, Math.min(total - 1, Math.floor(ratio * total)))
    if (step !== lastStep.current) {
      lastStep.current = step
      setMode('manual')
      setActive(step)
    }
  }, [total]))

  useEffect(() => {
    if (!playing) return
    const timer = window.setTimeout(() => {
      if (active < total - 1) setActive(active + 1)
      else setMode('paused')
    }, duration)
    return () => window.clearTimeout(timer)
  }, [active, playing, total])

  function select(index: number, focus = false) {
    const next = (index + total) % total
    setMode('manual')
    setActive(next)
    if (focus) tabs.current[next]?.focus()
  }

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = index + 1
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = index - 1
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = total - 1
    else return
    event.preventDefault()
    select(next, true)
  }

  function toggle() {
    if (playing) setMode('paused')
    else {
      if (active === total - 1) setActive(0)
      setMode('playing')
    }
  }

  function enlarge() {
    setMode('manual')
    dialog.current?.showModal()
    const view = enlarged.current
    if (view) {
      const center = (current.target?.[0] ?? 50) / 100
      view.scrollLeft = view.scrollWidth * center - view.clientWidth / 2
    }
  }

  const screen = <span className="demo-frame">
    <img src={current.src} alt={current.alt} width="2200" height="1380"/>
    {current.target === null
      ? <span className="photo-preview" aria-hidden="true">
          <span>IMG_0724.JPG</span>
          <img src="./coast.webp" width="1536" height="1024" alt=""/>
        </span>
      : <svg key={active} className="focus-ring" aria-hidden="true" viewBox="0 0 122 60" preserveAspectRatio="none"
          style={{ left: current.target[0] + '%', top: current.target[1] + '%', width: current.target[2] + '%' }}>
          <path pathLength="1" d="M91 10C64-1 8 6 4 31S72 60 103 45C135 30 108 4 64 6"/>
        </svg>}
  </span>

  return <section className="darkroom" id="try" ref={track} aria-labelledby="demo-heading">
    <div className="darkroom-panel">
      <div className="wrap tour">
        <header>
          <h2 id="demo-heading">{zh ? '想看的时候，随时打开。' : 'Open it whenever you like.'}</h2>
          <button className="tour-toggle" type="button" onClick={toggle} aria-pressed={playing}>
            <Icon name={playing ? 'pause' : 'play'} size={14} />
            {playing ? (zh ? '暂停播放' : 'Pause tour') : (zh ? '自动播放' : 'Play tour')}
          </button>
        </header>
        <div className="tour-tabs" role="tablist" aria-label={data.title}>
          {data.chapters.map((chapter, i) => <button key={chapter.src} type="button" role="tab"
            ref={el => { tabs.current[i] = el }} id={'step-' + i} aria-controls="showcase-panel"
            aria-selected={active === i} tabIndex={active === i ? 0 : -1}
            onKeyDown={event => navigate(event, i)} onClick={() => select(i)}>
            <span>{number(i + 1)}</span>{chapter.title}
            {active === i && playing && <i aria-hidden="true" style={{ animationDuration: duration + 'ms' }} />}
          </button>)}
        </div>
        <div className="tour-caption" id="showcase-panel" role="tabpanel" aria-labelledby={'step-' + active}>
          {data.chapters.map((chapter, i) =>
            <p key={chapter.src} aria-hidden={active !== i}>{chapter.copy}</p>)}
          <button type="button" className="screen-image" onClick={enlarge}
            aria-label={zh ? '放大查看应用截图' : 'Enlarge app screenshot'}>
            {screen}
            <span className="zoom-icon"><Icon name="zoom" size={17} /></span>
          </button>
        </div>
        <a className="text-link guide-link" href={zh ? './guide.html' : './guide-en.html'}>
          {zh ? '查看完整使用指南' : 'Read the full user guide'}<Icon name="arrow" size={16} />
        </a>
        <div className="film-counter">
          <span>STILLBOX　▸　{number(active + 1)} / {number(total)}</span>
          <div>
            <button type="button" onClick={() => select(active - 1)} aria-label={zh ? '上一步' : 'Previous step'}>
              <Icon name="arrow" size={18} />
            </button>
            <button type="button" onClick={() => select(active + 1)} aria-label={zh ? '下一步' : 'Next step'}>
              <Icon name="arrow" size={18} />
            </button>
          </div>
        </div>
      </div>
    </div>
    <dialog className="image-dialog" ref={dialog} onClick={event => {
      if (event.target === event.currentTarget) dialog.current?.close()
    }} aria-label={zh ? '应用截图' : 'App screenshot'}>
      <div className="dialog-bar">
        <span>{current.title}</span>
        <button type="button" onClick={() => dialog.current?.close()}>{zh ? '关闭' : 'Close'} <span aria-hidden="true">×</span></button>
      </div>
      <div className="enlarged-view" ref={enlarged}>{screen}</div>
    </dialog>
  </section>
}
