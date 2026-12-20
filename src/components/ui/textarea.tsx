import type { ComponentProps } from 'react'
import { cn } from '../../lib/utils'

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea {...props} data-slot="textarea" className={cn('vault-form-control vault-textarea', className)} />
}
