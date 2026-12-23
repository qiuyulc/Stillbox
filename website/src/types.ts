import type { ReactNode } from 'react'

export type Locale = 'zh-CN' | 'en'
export type PageKind = 'home' | 'guide'
export type WalkthroughChapter = {
  title: string
  copy: string
  src: string
  alt: string
  // Percentages of the screenshot. The photo preview has its own overlay.
  target: [centerX: number, centerY: number, width: number] | null
}
export type HomeContent = {
  title: string
  privacy: readonly (readonly [string, string])[]
  questions: readonly (readonly [string, string])[]
  chapters: readonly WalkthroughChapter[]
}
export type GuideChapter = {
  id: string
  label: string
  title: string
  body: ReactNode
}

export function asLocale(value: string): Locale {
  return value === 'en' ? 'en' : 'zh-CN'
}

export function asPageKind(value: string | undefined): PageKind {
  return value === 'guide' ? 'guide' : 'home'
}
