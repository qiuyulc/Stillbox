import { PrivatePrint } from './PrivatePrint'
import type { Locale } from '../types'
import { Icon } from './Icons'
import { github } from './SiteLayout'

export const release = github + '/releases/tag/v0.1.5'
export const download = github + '/releases/download/v0.1.5/Stillbox_0.1.5_aarch64.dmg'

export function HomeHero({ lang, onPlay }: { lang: Locale; onPlay: () => void }) {
  const zh = lang === 'zh-CN'
  const features = [
    ['shield', '本地加密', '文件内容和名称一起加密', 'Local encryption', 'Protect files and filenames'],
    ['offline', '完全离线', '无需账号，无需上传', 'Fully offline', 'No accounts or uploads'],
    ['eye', '直接预览', '查看文件，无需导出', 'Built-in previews', 'View files without exporting'],
    ['timer', '自动锁定', '离开窗口后定时上锁', 'Auto-lock', 'Lock after switching away'],
  ] as const
  return <section className="hero" aria-labelledby="hero-heading">
    <div className="wrap hero-main">
      <div className="intro">
        <span className="edition">{zh ? '免费开源  /  macOS' : 'Free & open source  /  macOS'}</span>
        <h1 id="hero-heading">
          {zh ? '有些文件，' : 'Some files are'}<br />
          {zh ? '只想' : 'just for '}<em>{zh ? '自己' : 'you'}
            <svg viewBox="0 0 156 84" preserveAspectRatio="none" aria-hidden="true">
              <path pathLength="1" d="M121 10C92 2 21 7 8 37-5 68 45 83 102 73 154 64 161 38 140 21 117 1 60 9 32 22"/>
            </svg>
          </em>{zh ? '看。' : '.'}
        </h1>
        <p className="description">{zh ? <>
          Stillbox 是一款 Mac 文件保险箱。<br />
          照片、视频和文档在本地加密，解锁就能看。
        </> : <>
          Stillbox is a local file vault for Mac. Encrypt photos, videos and documents, then unlock to preview them.
        </>}</p>
        <DownloadActions zh={zh} onPlay={onPlay} />
      </div>
      <PrivatePrint zh={zh} />
    </div>
    <ul className="wrap benefits">
      {features.map(([icon, title, copy, titleEn, copyEn]) =>
        <li key={icon}>
          <span><Icon name={icon} size={24}/></span>
          <div><strong>{zh ? title : titleEn}</strong><p>{zh ? copy : copyEn}</p></div>
        </li>)}
    </ul>
  </section>
}

export function DownloadActions({ zh, onPlay }: { zh: boolean; onPlay?: () => void }) {
  return <>
    <div className="hero-actions">
      <a className="download" href={download}>
        <Icon name="apple" size={19} />{zh ? '下载 Mac 版' : 'Download for Mac'}
      </a>
      {onPlay && <a href="#try" className="watch" onClick={onPlay}>
        <Icon name="playCircle" size={18} />{zh ? '观看演示' : 'Watch demo'}
      </a>}
    </div>
    <p className="compatibility">
      <a href={release}>{zh ? 'v0.1.5 预发行版' : 'v0.1.5 pre-release'}</a>
      {' · '}{zh ? '仅限 Apple 芯片 · 未经 Apple 公证' : 'Apple silicon only · Not notarized by Apple'}
      {' · '}
      <a className="install-help" href={zh ? './guide.html#first-open' : './guide-en.html#first-open'}>
        {zh ? '首次打开遇到提示？' : 'Blocked on first launch?'}
      </a>
    </p>
  </>
}
