import type { ReactNode } from 'react'

export function Spinner() {
  return <span className="loading-spinner" aria-hidden="true" />
}

export function LoadingStatus({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={`loading-status loading-delay ${className}`} role="status">
    <Spinner />{children}
  </span>
}
