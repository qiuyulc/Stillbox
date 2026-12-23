import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { PhotoEnvelope } from '../components/Envelope'
import { GuideScene, screenshot } from '../components/GuideScene'
import { Icon } from '../components/Icons'
import { download, release } from '../components/HomeHero'
import { guideSteps, guideTopics } from '../content/guideContent'
import type { Locale } from '../types'

const storageKey = 'stillbox.guide.v1'

function GuideSketch({ id }: { id: string }) {
  const strokes: Record<string, string> = {
    search: 'M31 24C35 14 22 6 14 12C4 19 10 34 20 33C27 33 32 27 31 20M28 30L39 42M17 16Q14 17 14 21',
    privacy: 'M5 36V12Q6 9 18 10L23 15H41L42 36Q29 39 5 36ZM17 34V25H30V34M20 25Q20 14 27 22V25M24 29V31',
    backup: 'M6 28L13 10L35 9L42 28L41 38L7 39ZM6 28L42 27M34 33H36M17 21L24 14L31 20M24 15V25',
    settings: 'M7 22C6 6 39 3 40 23C43 45 7 47 7 22ZM23 14V25L30 30M6 10L13 5M33 5L41 10',
  }
  return <svg width="46" height="46" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" aria-hidden="true">
    <path d="M6 32Q21 22 39 24" stroke="var(--accent)" strokeWidth="10" opacity=".28"/>
    <path d={strokes[id]}/>
  </svg>
}

export function GuidePage({ lang }: { lang: Locale }) {
  const zh = lang === 'zh-CN'
  const steps = guideSteps(zh)
  const topics = guideTopics(zh)
  const [index, setIndex] = useState(0)
  const [cue, setCue] = useState(0)
  const [backwards, setBackwards] = useState(false)
  const [done, setDone] = useState<number[]>([])
  const [compact, setCompact] = useState(false)
  const [help, setHelp] = useState(false)
  const [topic, setTopic] = useState('')
  const [ready, setReady] = useState(false)
  const start = useRef<HTMLElement>(null)
  const extra = useRef<HTMLElement>(null)
  const step = steps[index]
  const article = topics.find(item => item.id === topic)
  const firstMissing = steps.findIndex((_, i) => !done.includes(i))

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) || '{}')
      const valid = (n: number) => Number.isInteger(n) && n >= 0 && n < steps.length
      if (Array.isArray(saved.done)) setDone(saved.done.filter(valid))
      if (valid(saved.index) || saved.index === steps.length) setIndex(saved.index)
      if (Number.isInteger(saved.cue) && saved.cue >= 0 && saved.cue < 3) setCue(saved.cue)
      setCompact(saved.compact === true)
    } catch { /* The guide also works with storage disabled. */ }

    function followHash() {
      const id = location.hash.slice(1)
      const next = steps.findIndex(item => item.id === id)
      const advanced = topics.some(item => item.id === id)
      if (next >= 0 || id === 'first-open') {
        setIndex(next < 0 ? 0 : next)
        setCue(0)
        setTopic('')
        setHelp(id === 'first-open')
      } else if (advanced || id === 'more') {
        setTopic(advanced ? id : '')
        requestAnimationFrame(() => extra.current?.scrollIntoView({ block: 'start' }))
      }
    }
    followHash()
    setReady(true)
    window.addEventListener('hashchange', followHash)
    return () => window.removeEventListener('hashchange', followHash)
  }, [lang])

  useEffect(() => {
    if (!ready) return
    try {
      sessionStorage.setItem(storageKey, JSON.stringify({ index, done, compact, cue }))
    } catch { /* Session storage is optional. */ }
  }, [ready, index, done, compact, cue])

  function go(next: number) {
    setBackwards(next < index)
    setIndex(next)
    setCue(0)
    setHelp(false)
    setTopic('')
    history.replaceState(null, '', steps[next] ? '#' + steps[next].id : location.pathname + location.search)
    if (start.current && start.current.getBoundingClientRect().top < 0) start.current.scrollIntoView()
  }

  function selectTopic(id: string) {
    setTopic(id)
    history.replaceState(null, '', '#' + (id || 'more'))
    requestAnimationFrame(() => extra.current?.scrollIntoView({ block: 'start' }))
  }

  return <main className={'wrap g-guide' + (compact ? ' is-compact' : '')} id="main" ref={start}>
    <div className="g-bar">
      <h1>{zh ? '新手指南' : 'Getting started'}<svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path d="M2 8Q48 -1 98 5Q63 4 37 9"/></svg></h1>
      <button className="g-follow" aria-pressed={compact} onClick={() => setCompact(!compact)}>
        <svg width="16" height="16" viewBox="0 0 20 20" stroke="currentColor" fill="none" strokeWidth="1.5" aria-hidden="true"><rect x="1.5" y="3" width="17" height="14" rx="2"/><path d="M8 3V17"/></svg>
        {compact ? zh ? '退出跟随' : 'Exit compact view' : zh ? '跟随模式' : 'Compact view'}
      </button>
      <button onClick={() => selectTopic(topic)}>{zh ? '进阶指南' : 'More guides'} <span aria-hidden="true">↓</span></button>
    </div>
    {compact && <p className="g-hint">{zh ? '把浏览器窗口缩窄，放在 Stillbox 旁边，边看边做。' : 'Place this narrow guide beside Stillbox to follow along.'}</p>}
    <nav className="g-track" aria-label={zh ? '引导步骤' : 'Guide steps'}>
      {steps.map(({ id, label }, i) => <button key={id} aria-current={i === index ? 'step' : undefined}
        data-passed={i < index} data-done={done.includes(i)} onClick={() => go(i)}>
        <span className="g-dot">{done.includes(i) ? <svg viewBox="0 0 20 20" width="16" height="16" aria-label={zh ? '已完成' : 'Completed'}><path pathLength="1" d="M3 10L8 15L17 5"/></svg> : i + 1}</span>
        {label}
      </button>)}
    </nav>

    {step ? <>
      <section className="g-stage" key={step.id} data-back={backwards} aria-labelledby="step-heading">
        <div className="g-heading" aria-live="polite">
          <div className="g-counter">0{index + 1} <span>/ 05</span></div>
          <h2 id="step-heading">{step.title}</h2>
          <p>{step.intro}</p>
        </div>
        <GuideScene id={step.id} lang={lang} cue={cue} caption={step.actions[cue][0]}/>
        <div className="g-actions">
          {step.actions.map(([title, description], i) =>
            <button key={title} aria-pressed={i === cue} onClick={() => setCue(i)} style={{ '--i': i } as CSSProperties}>
              <span aria-hidden="true">{i+1}</span>
              <span><strong>{title}</strong><small>{description}</small></span>
            </button>)}
          {index === 0 && <div className="g-get">
            <a href={download}><Icon name="apple" size={15}/>{zh ? '下载 Mac 版' : 'Download for Mac'}</a>
            <a href={release}>{zh ? 'v0.1.5 预发行版 · 仅限 Apple 芯片' : 'v0.1.5 pre-release · Apple silicon only'}</a>
          </div>}
        </div>
      </section>
      <div className="g-controls">
        {index > 0 && <button className="g-back" onClick={() => go(index-1)}><Icon name="arrow" size={17}/>{zh ? '上一步' : 'Back'}</button>}
        <button className="g-help" aria-expanded={help} aria-controls="guide-help" onClick={() => {
          setHelp(!help)
          if (!index) history.replaceState(null, '', help ? '#install' : '#first-open')
        }}><Icon name="plus" size={16}/>{step.help}</button>
        <button className="g-next" onClick={() => {
          if (!done.includes(index)) setDone([...done, index])
          go(index+1)
        }}>{step.next}<Icon name="arrow" size={18}/></button>
      </div>
      <div id="guide-help" className="g-note" hidden={!help}>{step.note}</div>
    </> : <section className="g-finish" aria-live="polite">
      <div>
        <div className="g-counter">{done.length} / 5</div>
        <h2>{firstMissing < 0 ? zh ? '好了，这是你的私人空间了。' : 'Your space is ready.' : zh ? '你已走到最后一步。' : 'You reached the final step.'}</h2>
        <p>{firstMissing < 0 ? zh ? '照片已经锁入。别忘了，保留在原位置的那份仍能被直接打开。' : 'Your photo is in the vault. The original is still accessible outside it.' : zh ? '还有跳过的步骤，可以随时回去看看。' : 'You can revisit skipped steps at any time.'}</p>
        <button className="g-next" onClick={() => {
          if (firstMissing < 0) setDone([])
          go(Math.max(0, firstMissing))
        }}>{firstMissing < 0 ? zh ? '重新开始' : 'Start again' : zh ? '回到未完成步骤' : 'Review skipped steps'}<Icon name="arrow" size={18}/></button>
      </div>
      <div className="mailer g-mail"><PhotoEnvelope/></div>
    </section>}

    <section className="g-more" ref={extra} aria-labelledby="more-heading">
      <h2 id="more-heading">{zh ? '进阶指南' : 'More guides'}</h2>
      <div className="g-topics">
        {topics.map(item => <button key={item.id} aria-expanded={topic === item.id} aria-controls="guide-topic"
          onClick={() => selectTopic(topic === item.id ? '' : item.id)}>
          <GuideSketch id={item.id}/>{item.title}<Icon name="plus" size={15}/>
        </button>)}
      </div>
      <div id="guide-topic" hidden={!article}>
        {article && <article key={topic}>
          <div><h3>{article.title}</h3>{article.text.map(p => <p key={p}>{p}</p>)}</div>
          <a href={screenshot(article.image, lang)} target="_blank" rel="noopener noreferrer">
            <img src={screenshot(article.image, lang)} width="2200" height="1380" alt={article.title}/>
            <Icon name="zoom" size={18}/>
          </a>
        </article>}
      </div>
    </section>
  </main>
}
