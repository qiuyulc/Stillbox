import type { UiMessage } from '../lib/i18n/messages'
import { useI18n } from '../lib/i18n'
import type { ReactNode } from 'react'
import { BrandHeader } from './BrandHeader'

export function OnboardingFrame({ children, login = false }: { children: ReactNode; login?: boolean }) {
  const content = <><BrandHeader /><section className={'card narrow' + (login ? ' login' : '')}>
    {children}
  </section></>
  return login
    ? <main className="onboard-login-frame"><div className="onboard onboard-login-content">{content}</div></main>
    : <main className="onboard">{content}</main>
}

export function FormError({ message }: { message: UiMessage }) {
  const { message: localized } = useI18n()
  return message ? <div className="error" role="alert">{localized(message)}</div> : null
}
