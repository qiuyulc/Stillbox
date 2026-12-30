import type { AppLanguage } from '../locales'
import zh from './zh-CN.json' with { type: 'json' }
import en from './en.json' with { type: 'json' }

export type MessageCode = keyof typeof zh
const catalogs: Record<AppLanguage, Record<MessageCode, string>> = { 'zh-CN': zh, en }

// Rust serializes Message as { code, params? }. Keep it intact until render so
// that a language change also updates existing notices and open dialogs.
export type BackendMessage = {
  code: MessageCode
  params?: Record<string, string | number | BackendMessage | BackendMessage[]>
}
export type UiMessage = string | BackendMessage | null

export function isBackendMessage(value: unknown): value is BackendMessage {
  return typeof value === 'object' && value !== null && 'code' in value &&
    typeof value.code === 'string' && Object.prototype.hasOwnProperty.call(zh, value.code)
}

export function errorMessage(reason: unknown, fallback?: string): UiMessage {
  if (isBackendMessage(reason) || typeof reason === 'string') return reason
  if (fallback) return fallback
  return reason instanceof Error ? reason.message : { code: 'unknown_message' }
}

export function formatMessage(value: BackendMessage, locale: AppLanguage): string {
  const catalog = catalogs[locale]
  if (!isBackendMessage(value)) return catalog.unknown_message
  // One replacement pass. A filename may itself contain braces or a translation key.
  return catalog[value.code].replace(/\{(\w+)\}/g, (_, key: string) => {
    const argument = value.params?.[key]
    if (typeof argument === 'string' || typeof argument === 'number') return String(argument)
    if (Array.isArray(argument)) {
      return argument.map(item => formatMessage(item, locale)).join(locale === 'en' ? '; ' : '；')
    }
    return isBackendMessage(argument) ? formatMessage(argument, locale) : catalog.unknown_message
  })
}
