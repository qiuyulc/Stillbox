export type Locale = 'zh-CN' | 'en'
export type PageKind = 'home' | 'guide'
export type WalkthroughChapter = {
  title: string
  copy: string
  src: string
  alt: string
  section: 'import' | 'preview' | 'search' | 'backup'
  // Percentages for the optional screenshot annotation.
  target: [centerX: number, centerY: number, width: number] | null
}
export type HomeContent = {
  title: string
  privacy: readonly (readonly [string, string])[]
  questions: readonly (readonly [string, string])[]
  chapters: readonly WalkthroughChapter[]
}
export function asLocale(value: string): Locale {
  return value === 'en' ? 'en' : 'zh-CN'
}

export function asPageKind(value: string | undefined): PageKind {
  return value === 'guide' ? 'guide' : 'home'
}
