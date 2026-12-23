import { Header, Footer } from './components/SiteLayout'
import { GuidePage } from './pages/GuidePage'
import { HomePage } from './pages/HomePage'
import type { Locale, PageKind } from './types'

export function Site({ lang, page }: { lang: Locale; page: PageKind }) {
  const isGuide = page === 'guide'
  return <>
    <Header lang={lang} isGuide={isGuide} />
    {isGuide ? <GuidePage lang={lang} /> : <HomePage lang={lang} />}
    <Footer zh={lang === 'zh-CN'} />
  </>
}
