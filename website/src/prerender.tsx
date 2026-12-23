import { renderToString } from 'react-dom/server'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Site } from './Site'

const pages = [
  ['index', 'zh-CN', 'home'], ['en', 'en', 'home'],
  ['guide', 'zh-CN', 'guide'], ['guide-en', 'en', 'guide'],
] as const
for (const [name, lang, page] of pages) {
  const file = join('..', 'docs', name + '.html')
  const html = readFileSync(file, 'utf8')
  if (!html.includes('<!--app-html-->')) throw Error('Missing content marker for ' + file)
  const rendered = renderToString(<Site lang={lang} page={page} />)
  writeFileSync(file, html.replace('<!--app-html-->', () => rendered))
}
