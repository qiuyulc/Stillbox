import type { Locale } from '../types'
import { Icon } from './Icons'

export const github = 'https://github.com/qiuyulc/Stillbox'

export function Header({ lang, isGuide }: { lang: Locale; isGuide: boolean }) {
  const zh = lang === 'zh-CN'
  const home = zh ? './index.html' : './en.html'
  const guide = zh ? './guide.html' : './guide-en.html'
  const other = zh ? (isGuide ? './guide-en.html' : './en.html') : (isGuide ? './guide.html' : './index.html')
  const prefix = isGuide ? home : ''
  return <>
    <a href="#main" className="skip">{zh ? '跳到主要内容' : 'Skip to content'}</a>
    <header className="top">
      <nav className="wrap nav" aria-label={zh ? '主导航' : 'Main navigation'}>
        <a className="brand" href={home}><img src="./site-icon.png" width="35" height="35" alt="" />Stillbox</a>
        <a className="demo-link" href={prefix + '#try'}>{zh ? '功能演示' : 'Demo'}</a>
        <a href={guide} aria-current={isGuide ? 'page' : undefined}>{zh ? '使用指南' : 'Guide'}</a>
        <a href={prefix + '#faq'}>{zh ? '常见问题' : 'FAQ'}</a>
        <a href={github} aria-label="GitHub"><Icon name="github" size={18} /><span>GitHub</span></a>
        <a className="language" href={other} lang={zh ? 'en' : 'zh-CN'} hrefLang={zh ? 'en' : 'zh-CN'}>
          <Icon name="globe" size={16} />{zh ? 'EN' : '中文'}
        </a>
      </nav>
    </header>
  </>
}

export function Footer({ zh }: { zh: boolean }) {
  return <footer className="foot">
    <div className="wrap"><p>Stillbox · {zh ? '由 qiuyulc 开发' : 'by qiuyulc'}</p>
      <div className="foot-links">
        <a href={github + '/releases'}>{zh ? '发布记录' : 'Release history'}</a>
        <a href={github + '/issues'}>{zh ? '反馈问题' : 'Report an issue'}</a>
        <a href={github + '/blob/main/LICENSE'}>GPL-3.0-only</a>
        <a href={github}>GitHub</a>
      </div>
    </div>
  </footer>
}
