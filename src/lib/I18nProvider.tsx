import type { UiMessage } from './i18n/messages'
import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { LocaleContext } from './i18n'
import { setFileDialogLocale } from './vault-api'
import { systemLanguage } from './locales'
import type { AppLanguage, LanguagePreference } from './locales'
import { formatMessage } from './i18n/messages'
import { english } from './translations/en'

type Value = string | number
const interpolate = (text: string, values: readonly Value[]) =>
  text.replace(/\{(\d+)\}/g, (token, index: string) => values[Number(index)] === undefined ? token : String(values[Number(index)]))

function forLanguage(locale: AppLanguage) {
  const t = (key: string, ...values: Value[]) =>
    interpolate(locale === 'en' ? english.get(key) ?? key : key, values)

  function message(value: UiMessage): string {
    if (!value) return ''
    if (typeof value === 'string') return locale === 'en' ? english.get(value) ?? value : value
    return formatMessage(value, locale)
  }

  return { locale, t, message }
}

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
  useLayoutEffect(() => {
    document.documentElement.lang = locale
    setFileDialogLocale(locale)
  }, [locale])
  const value = useMemo(() => forLanguage(locale), [locale])
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
}
