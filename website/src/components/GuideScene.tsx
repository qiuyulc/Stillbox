import { useRef, useState, type CSSProperties } from 'react'
import type { Locale } from '../types'
import { Icon } from './Icons'

function Installer({ zh, cue }: { zh: boolean; cue: number }) {
  return <div className="g-installer" aria-hidden="true">
    <div className="g-window">
      <div className="g-titlebar"><i/>{cue === 2 ? zh ? '应用程序' : 'Applications' : 'Stillbox'}</div>
      <div className="g-desktop" key={cue}>
        <div><img className="g-app" src="./site-icon.png" alt=""/>Stillbox</div>
        {cue === 2 ? <svg className="g-launch" viewBox="0 0 120 110">
          <path pathLength="1" d="M93 9C36 -6 -1 21 5 63S102 122 114 63C123 9 64 0 26 17"/>
        </svg> : <>
          <svg className="g-drag-path" viewBox="0 0 140 65">
            <path d="M4 54Q63 -18 131 38" strokeDasharray="5 8"/>
            <path d="M123 18Q129 33 135 40L111 42"/>
          </svg>
          <div>
            <svg viewBox="0 0 100 90" className="g-folder">
              <defs>
                <linearGradient id="folderBlue" x2="0" y2="1">
                  <stop stopColor="#97e1ff"/><stop offset="1" stopColor="#47a8f4"/>
                </linearGradient>
              </defs>
              <path fill="#288dd4" d="M3 77V13Q3 6 10 6H33L44 15H90Q97 15 97 23V77Z"/>
              <rect x="7" y="19" width="86" height="38" rx="4" fill="white"/>
              <rect x="3" y="23" width="94" height="61" rx="6" fill="url(#folderBlue)" stroke="#60b3ee"/>
              <path d="M44 33L64 70M54 33L33 70M28 59H72" fill="none" stroke="#187aba" strokeLinecap="round" strokeWidth="5.5"/>
            </svg>
            {zh ? '应用程序' : 'Applications'}
          </div>
          <span className="g-drag"><img src="./site-icon.png" alt=""/>
            <svg viewBox="0 0 24 26"><path d="M3 2v19l5-5 4 9 5-2-4-9h8Z" stroke="white" strokeLinejoin="round" strokeWidth="1.6"/></svg>
          </span>
        </>}
      </div>
    </div>
  </div>
}

function Recovery({ zh, cue }: { zh: boolean; cue: number }) {
  return <div className="g-recovery" aria-hidden="true">
    <div className="g-paper" data-cue={cue}>
      <strong><Icon name="timer" size={20}/> {zh ? '保存恢复码' : 'Recovery phrase'}</strong>
      <span>STILLBOX / 12</span>
      <div className="g-words">{Array.from({length: 12}, (_, i) =>
        <span key={i} style={{ animationDelay: i * 55 + 'ms' }}><small>{String(i+1).padStart(2,'0')}</small>•••••</span>
      )}</div>
      <b>{zh ? '复制并进入保险箱' : 'Copy and enter vault'}</b>
    </div>
  </div>
}

// Coordinates on the bilingual 2200 × 1380 app captures, in percent.
type Frame = [asset: string, x: number, y: number, width: number, height: number]
function frames(zh: boolean): Record<string, Frame[]> {
  return {
    setup: [
      ['setup', zh ? 68 : 66, 41.7, zh ? 9 : 12, 8],
      ['setup', 50, 59, 45, 20],
      ['setup', 50, 74, 45, 8],
    ],
    import: [
      ['hero', 40, 51, 44, 48],
      ['import', 50, zh ? 49.7 : 48.5, 45, 11],
      ['import', zh ? 66.6 : 63.8, zh ? 70.4 : 71.6, zh ? 12 : 18, 8],
    ],
    preview: [
      ['preview', 58, zh ? 41 : 21.4, 8, 6],
      ['preview', 6, 95.6, 11, 7],
      ['login', 50, 63, 39, 14],
    ],
  }
}

function AppCapture({ frame, lang, cue, alt }: { frame: Frame; lang: Locale; cue: number; alt: string }) {
  const [asset, x, y, w, h] = frame
  const style = {
    '--cx': x + '%', '--cy': y + '%', '--cw': w + '%', '--ch': h + '%',
    '--zoom': asset === 'preview' && !cue ? 1.03 : asset === 'hero' ? 1 : 1.18,
  } as CSSProperties
  return <div className="g-capture" style={style} data-asset={asset} data-cue={cue}>
    <img src={screenshot(asset, lang)} width="2200" height="1380" alt={alt}/>
    {asset === 'preview' && !cue && <canvas className="g-mosaic" width="17" height="11" ref={canvas => {
      if (!canvas) return
      const img = canvas.previousElementSibling as HTMLImageElement
      const paint = () => canvas.getContext('2d')?.drawImage(img, 1395, 236, 780, 522, 0, 0, 17, 11)
      if (img.complete && img.naturalWidth) paint()
      else img.addEventListener('load', paint, { once: true })
      return () => img.removeEventListener('load', paint)
    }}/>}
    {asset === 'hero' && <div className="g-polaroid"><img src="./coast.webp" alt=""/></div>}
    <div className="g-focus">
      {asset !== 'hero' && <svg key={cue} className="g-pointer" viewBox="0 0 90 56" aria-hidden="true">
        <path pathLength="1" d="M85 5Q60 50 6 41M25 29L5 41L21 52"/>
      </svg>}
    </div>
  </div>
}

export function screenshot(asset: string, lang: Locale) {
  return './screenshots/' + (asset === 'hero' ? '' : 'guide-') + asset + '-' + lang + '.png'
}

export function GuideScene({ id, lang, cue, caption }: { id: string; lang: Locale; cue: number; caption: string }) {
  const zh = lang === 'zh-CN'
  const [replay, setReplay] = useState(0)
  const dialog = useRef<HTMLDialogElement>(null)
  const frame = frames(zh)[id]?.[cue]
  const enlarge = zh ? '查看原图' : 'Full image'
  return <figure className="g-scene">
    <div className="g-print">
      <div className="g-screen" key={replay}>
        {id === 'install' ? <Installer zh={zh} cue={cue}/> : id === 'recovery' ? <Recovery zh={zh} cue={cue}/> :
          <AppCapture frame={frame} lang={lang} cue={cue} alt={caption}/>}
        {frame && <button className="g-zoom" aria-label={enlarge} title={enlarge} onClick={() => dialog.current?.showModal()}><Icon name="zoom" size={17}/></button>}
      </div>
    </div>
    <figcaption>
      <span>{frame ? zh ? '应用截图 · 部分为旧版界面' : 'App screenshots · some from earlier versions' : id === 'install' ? zh ? '安装示意' : 'Installation' : zh ? '示意图 · 已隐藏恢复码' : 'Illustration · words hidden'}</span>
      <button onClick={() => setReplay(n => n + 1)}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M3 4v6h6M3 10a9 9 0 1 1 1 7"/></svg>
        {zh ? '重播' : 'Replay'}
      </button>
    </figcaption>
    {frame && <dialog className="g-full" ref={dialog} aria-label={caption} onClick={() => dialog.current?.close()}>
      <button aria-label={zh ? '关闭' : 'Close'}>×</button>
      <img src={screenshot(frame[0], lang)} alt={caption} width="2200" height="1380"/>
    </dialog>}
  </figure>
}
