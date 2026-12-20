import type { ComponentProps } from 'react'
import { cn } from '../../lib/utils'

export function Input({ className, type = 'text', ...props }: ComponentProps<'input'>) {
  return <input {...props} type={type} data-slot="input" className={cn('vault-form-control', className)} />
}
