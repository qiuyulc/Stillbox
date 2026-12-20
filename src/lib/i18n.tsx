import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { setFileDialogLocale } from './vault-api'
import { systemLanguage } from './locales'
import type { AppLanguage, LanguagePreference } from './locales'
import { english, backendPatterns } from './translations/en'

type Value = string | number
const interpolate = (text: string, values: readonly Value[]) =>
  text.replace(/\{(\d+)\}/g, (token, index: string) => values[Number(index)] === undefined ? token : String(values[Number(index)]))

function forLanguage(locale: AppLanguage) {
  const t = (key: string, ...values: Value[]) =>
    interpolate(locale === 'en' ? english.get(key) ?? key : key, values)

  function message(value: string, depth = 0): string {
    if (locale !== 'en' || !value || depth > 2) return value
    const exact = english.get(value)
    if (exact) return exact
    for (const [pattern, replacement] of backendPatterns) {
      const match = pattern.exec(value)
      if (match) return interpolate(replacement, match.slice(1).map(item => message(item, depth + 1)))
    }
    return value
  }

  return { locale, t, message }
}

const LocaleContext = createContext(forLanguage('en'))

export function I18nProvider({ preference, children }: { preference: LanguagePreference; children: ReactNode }) {
  const [detected, setDetected] = useState(systemLanguage)
  useEffect(() => {
    const refresh = () => setDetected(systemLanguage())
    window.addEventListener('languagechange', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      window.removeEventListener('languagechange', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  const locale = preference === 'system' ? detected : preference
  useEffect(() => {
    document.documentElement.lang = locale
    setFileDialogLocale(locale)
  }, [locale])
  const value = useMemo(() => forLanguage(locale), [locale])
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
}

export const useI18n = () => useContext(LocaleContext)
