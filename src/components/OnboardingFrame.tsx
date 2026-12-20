import type { ReactNode } from 'react'
import { BrandHeader } from './BrandHeader'

export function OnboardingFrame({ children, login = false }: { children: ReactNode; login?: boolean }) {
  return <main className="onboard"><BrandHeader /><section className={'card narrow' + (login ? ' login' : '')}>
    {children}
  </section></main>
}

export function FormError({ message }: { message: string }) {
  return message ? <div className="error" role="alert">{message}</div> : null
}
