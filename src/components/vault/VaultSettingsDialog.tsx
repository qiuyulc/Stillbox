import type { ComponentProps } from 'react'
import { CompactDialog } from '../ui/compact-dialog'
import './vault-settings-dialog.css'

export function VaultSettingsDialog({ className = '', ...props }: ComponentProps<typeof CompactDialog>) {
  return <CompactDialog {...props} className={('vault-settings-compact ' + className).trim()} />
}
