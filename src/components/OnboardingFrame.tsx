import type { UiMessage } from '../lib/i18n/messages'
import { useI18n } from '../lib/i18n'
import { useEffect, useState, type ReactNode } from 'react'
import { BrandHeader } from './BrandHeader'

export function OnboardingFrame({ children, login = false }: { children: ReactNode; login?: boolean }) {
  const content = <><BrandHeader /><section className={'card narrow' + (login ? ' login' : '')}>
    {children}
  </section></>
  return login
    ? <main className="onboard-login-frame"><div className="onboard onboard-login-content">{content}</div></main>
    : <main className="onboard">{content}</main>
}

export function FormError({ message, busy }: { message: UiMessage; busy: boolean }) {
  const { message: localized } = useI18n()
  // Reserve the previous error's space during retries so the submit button stays put.
  const [previous, setPrevious] = useState(message)
  useEffect(() => {
    if (!busy) setPrevious(message)
  }, [busy, message])
  const shown = busy ? previous : message
  return shown ? <div className="error" role="alert" aria-hidden={busy}>{localized(shown)}</div> : null
}
