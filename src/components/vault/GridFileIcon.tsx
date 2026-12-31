import { useId } from 'react'
import type { Entry } from '../../lib/vault-api'

export function GridFileIcon({ entry }: { entry: Entry }) {
  const paint = useId()
  if (entry.is_dir) return <svg className="grid-file-icon" width="86" height="72" viewBox="0 0 86 72" aria-hidden="true">
    <defs>
      <linearGradient id={paint} x2="0" y2="1">
        <stop stopColor="var(--folder-light)" />
        <stop offset="1" stopColor="var(--folder-base)" />
      </linearGradient>
    </defs>
    <path fill="var(--folder-back)" d="M3 13a7 7 0 0 1 7-7h18c6 0 8 7 14 7h34a7 7 0 0 1 7 7v39H3z" />
    <rect x="7" y="18" width="72" height="36" rx="4" fill="var(--file-paper)" />
    <rect x="2" y="21" width="82" height="45" rx="6" fill={`url(#${paint})`} />
    <path d="M4 24q1-2.5 5-2.5h68q4 0 5 2.5" fill="none" stroke="var(--file-paper)" opacity=".5" />
  </svg>

  const extension = /\.([a-z0-9]{1,5})$/i.exec(entry.name)?.[1].toUpperCase()
  return <svg className="grid-file-icon" width="68" height="82" viewBox="0 0 68 82" aria-hidden="true">
    <path fill="var(--file-paper)" d="M11 3h32l18 18v52a6 6 0 0 1-6 6H11a6 6 0 0 1-6-6V9a6 6 0 0 1 6-6Z" />
    <path fill="var(--file-fold)" d="M43 3v13a5 5 0 0 0 5 5h13Z" />
    <path d="M17 29h32M17 36h32M17 43h21" stroke="var(--file-fold)" strokeWidth="3" strokeLinecap="round" />
    {extension && <>
      <rect x="10" y="52" width="46" height="18" rx="4" fill={extension === 'PDF' ? 'var(--file-pdf)' : 'var(--file-type)'} />
      <text x="33" y="65" textAnchor="middle" fill="var(--media-ink)" fontSize="11" fontWeight="600">{extension}</text>
    </>}
  </svg>
}
