export type AppLanguage = 'zh-CN' | 'en'
export type LanguagePreference = AppLanguage | 'system'

export function resolveLanguage(preferred: readonly string[], regionalLocale = ''): AppLanguage {
  const normalized = preferred.map(tag => tag.trim().toLowerCase().replace(/_/g, '-'))
  for (const tag of normalized) {
    const base = tag.split('-')[0]
    if (base === 'zh') return 'zh-CN'
    if (base === 'en') return 'en'
  }
  // Regional locale is a fallback only: e.g. an explicit en-HK stays English.
  const regional = regionalLocale.trim().toLowerCase().replace(/_/g, '-')
  const chineseRegion = /^[a-z]{2,3}(?:-[a-z]{4})?-(cn|hk|mo|tw)(?:-|$)/
  return normalized.concat(regional).some(tag => chineseRegion.test(tag)) ? 'zh-CN' : 'en'
}

export function systemLanguage(): AppLanguage {
  const preferred = navigator.languages
  return resolveLanguage(preferred?.length ? preferred : [navigator.language || ''], Intl.DateTimeFormat().resolvedOptions().locale)
}
