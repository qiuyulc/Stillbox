import { useState } from 'react'
import { DownloadActions, HomeHero } from '../components/HomeHero'
import { Envelope } from '../components/Envelope'
import { Icon } from '../components/Icons'
import { Walkthrough } from '../components/Walkthrough'
import { github, release, tag } from '../release'
import { homeCopy } from '../content/homeContent'
import type { Locale } from '../types'
import '../styles/home.css'
import '../styles/story.css'
import '../styles/showcase.css'

export function HomePage({ lang }: { lang: Locale }) {
  const [playback, setPlayback] = useState(0)
  const data = homeCopy[lang]
  const zh = lang === 'zh-CN'
  return <main id="main">
    <HomeHero lang={lang} onPlay={() => setPlayback(id => id + 1)} />
    <Envelope zh={zh}/>
    <Walkthrough key={playback} autoPlay={playback > 0} lang={lang} data={data} />
    <section className="wrap release-updates" aria-labelledby="release-heading">
      <header>
        <div><p className="release-kicker">{tag} · {zh ? '预发行版' : 'PRE-RELEASE'}</p>
          <h2 id="release-heading">{zh ? '本次更新' : 'What’s new'}</h2></div>
        <a className="text-link" href={release}>{zh ? '完整发布说明' : 'Release notes'} <Icon name="arrow" size={16}/></a>
      </header>
      <ul>
        {(zh ? [
          ['照片网格', '切换列表与照片网格，使用内存缩略图和居中预览。'],
          ['锁入时改名', '默认原名，支持批量逐项修改保险箱内名称，不改原件。'],
          ['可取消的传输', '在安全阶段取消锁入与恢复，并查看实时进度。'],
          ['更顺手的界面', '内置离线使用手册、动画设置与统一弹窗。'],
        ] : [
          ['Photo grid', 'Switch views with in-memory thumbnails and centered previews.'],
          ['Rename on import', 'Edit individual vault names without renaming source files.'],
          ['Cancelable transfers', 'Cancel imports and restores during the safe phase, with progress feedback.'],
          ['A smoother interface', 'Built-in offline guide, motion preferences and consistent dialogs.'],
        ]).map(([title, copy]) => <li key={title}><h3>{title}</h3><p>{copy}</p></li>)}
      </ul>
    </section>
    <section className="wrap privacy" id="faq" aria-labelledby="faq-heading">
      <header>
        <h2 id="faq-heading">{zh ? '关于你的隐私' : 'Your privacy'}</h2>
        <a className="text-link" href={github + '/issues'}>{zh ? '在 GitHub 上提问' : 'Ask on GitHub'}<Icon name="arrow" size={16}/></a>
      </header>
      <div className="privacy-columns">
        {data.privacy.map(([question, answer], i) => <article key={question}>
          <div className="sketch" aria-hidden="true" style={{ backgroundImage: 'url(./privacy.webp)', backgroundPosition: (50 * i) + '% center' }}/>
          <h3>{question}</h3><p>{answer}</p>
        </article>)}
      </div>
      {data.questions.map(([question, answer]) => <details key={question}>
        <summary>{question}<Icon name="plus" size={17}/></summary>
        <p>{answer}</p>
      </details>)}
    </section>
    <section className="wrap end-print" aria-labelledby="last-title">
      <figure aria-hidden="true">
        <img src="./coast.webp" alt="" width="1536" height="1024" />
        <figcaption>IMG_0724.JPG
          <svg viewBox="0 0 44 36" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
            <path d="M19 31C13 24-1 8 6 5Q13 1 21 15C31-3 42 3 38 12Q34 22 17 33"/>
          </svg>
        </figcaption>
      </figure>
      <div>
        <h2 id="last-title">{zh ? '留给自己，就好。' : 'Just for you.'}</h2>
        <DownloadActions zh={zh}/>
      </div>
    </section>
  </main>
}
