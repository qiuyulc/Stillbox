import { useId, useLayoutEffect, useRef } from 'react'
import type { ReactNode, RefObject } from 'react'
import type { LucideIcon } from 'lucide-react'
import './compact-dialog.css'

export function CompactDialog({ title, children, close, initialFocus, busy = false, alert = false,
  description, className = '', dialogRef }: {
  title: string
  children: ReactNode
  close: () => void
  initialFocus?: RefObject<HTMLElement | null>
  busy?: boolean
  alert?: boolean
  description?: string
  className?: string
  dialogRef?: RefObject<HTMLDialogElement | null>
}) {
  const internalRef = useRef<HTMLDialogElement>(null)
  const dialog = dialogRef ?? internalRef
  const titleId = useId()

  useLayoutEffect(() => {
    const element = dialog.current
    if (!element) return
    element.showModal()
    initialFocus?.current?.focus({ preventScroll: true })
    return () => element.close()
  }, [dialog, initialFocus])

  return <dialog ref={dialog} className={('compact-dialog ' + className).trim()}
    role={alert ? 'alertdialog' : undefined} aria-labelledby={titleId} aria-describedby={description}
    aria-busy={busy} onCancel={event => { event.preventDefault(); if (!busy) close() }}>
    <h2 id={titleId}>{title}</h2>
    {children}
  </dialog>
}

export function DialogItem({ icon: Icon, label, id, detail }: {
  icon: LucideIcon
  label: string
  id?: string
  detail?: string
}) {
  return <div className="compact-dialog-item" id={id}>
    <Icon size={16} aria-hidden="true" />
    <div>
      <bdi title={label}>{label}</bdi>
      {detail && <small><bdi>{detail}</bdi></small>}
    </div>
  </div>
}
