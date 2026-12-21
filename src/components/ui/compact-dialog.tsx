import { useEffect, useId, useRef } from 'react'
import type { ReactNode, RefObject } from 'react'

export function CompactDialog({ title, children, close, initialFocus, busy = false, alert = false,
  description, icon, className = '' }: {
  title: string
  children: ReactNode
  close: () => void
  initialFocus?: RefObject<HTMLElement | null>
  busy?: boolean
  alert?: boolean
  description?: string
  icon?: ReactNode
  className?: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    initialFocus?.current?.focus()
    return () => element?.close()
  }, [initialFocus])

  return <dialog ref={dialog} className={'recovery-key-dialog compact-dialog ' + className}
    role={alert ? 'alertdialog' : undefined} aria-labelledby={titleId} aria-describedby={description}
    aria-busy={busy} onCancel={event => { event.preventDefault(); if (!busy) close() }}>
    {icon ? <header className="compact-dialog-heading">
      <span className="compact-dialog-icon" aria-hidden="true">{icon}</span>
      <h2 id={titleId}>{title}</h2>
    </header> : <h2 id={titleId}>{title}</h2>}
    {children}
  </dialog>
}
