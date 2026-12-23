import { guideCopy } from '../content/guideContent'
import type { Locale } from '../types'

export function GuidePage({ lang }: { lang: Locale }) {
  const zh = lang === 'zh-CN'
  const sections = guideCopy[lang]
  return <main className="wrap guide" id="main">
    <div className="guide-layout">
      <header className="guide-header">
        <p className="eyebrow">STILLBOX · v0.1.5</p>
        <h1>{zh ? '功能与使用指南' : 'Features and user guide'}</h1>
        <p className="hero-copy">{zh ? '从锁入第一份文件，到搜索、备份和恢复。' : 'From importing your first file to searching, backing up, and restoring your vault.'}</p>
      </header>
      <nav className="guide-toc" aria-label={zh ? '本页目录' : 'On this page'}>
        <p className="guide-index-label">{zh ? '目录' : 'On this page'}</p>
        <ol>{sections.map(({ id, label }, i) => <li key={id}>
          <a href={'#' + id}><span aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>{label}</a>
        </li>)}</ol>
      </nav>
      <div className="guide-content">
        {sections.map(({ id, title, body }, i) => <section key={id} id={id} aria-labelledby={id + '-heading'}>
          <h2 id={id + '-heading'}><span className="guide-chapter" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>{title}</h2>
          {body}
        </section>)}
      </div>
    </div>
  </main>
}
