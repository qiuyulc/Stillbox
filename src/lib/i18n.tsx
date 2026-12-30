import type { UiMessage } from './i18n/messages'
import { createContext, useContext } from 'react'
import type { AppLanguage } from './locales'

type TranslationValue = string | number
type LocaleStrings = {
  locale: AppLanguage
  t: (key: string, ...values: TranslationValue[]) => string
  message: (value: UiMessage) => string
}

// One stable context for all consumers, including components mounted after a dev refresh.
export const LocaleContext = createContext<LocaleStrings | null>(null)

export function useI18n() {
  const strings = useContext(LocaleContext)
  if (!strings) throw new Error('Missing Stillbox language provider')
  return strings
}
