import * as SelectPrimitive from '@radix-ui/react-select'
import { Check, ChevronDown, ChevronUp } from 'lucide-react'
import type { ComponentProps } from 'react'
import { Spinner } from './loading'
import { cn } from '../../lib/utils'

export const Select = SelectPrimitive.Root
export const SelectValue = SelectPrimitive.Value

export function SelectTrigger({ className, children, busy, ...props }: ComponentProps<typeof SelectPrimitive.Trigger> & { busy?: boolean }) {
  return <SelectPrimitive.Trigger aria-busy={busy} data-slot="select-trigger" className={cn('stillbox-select-trigger', className)} {...props}>
    {children}
    <SelectPrimitive.Icon asChild>
      <span className="select-indicator">
        <ChevronDown size={14} className={busy ? 'loading-original' : undefined} aria-hidden="true" />
        {busy && <span className="loading-overlay loading-delay"><Spinner /></span>}
      </span>
    </SelectPrimitive.Icon>
  </SelectPrimitive.Trigger>
}

export function SelectContent({ className, children, position = 'popper', ...props }: ComponentProps<typeof SelectPrimitive.Content>) {
  return <SelectPrimitive.Portal>
    <SelectPrimitive.Content data-slot="select-content" className={cn('stillbox-select-content', className)}
      position={position} sideOffset={5} {...props}>
      <SelectPrimitive.ScrollUpButton className="stillbox-select-scroll"><ChevronUp size={13} /></SelectPrimitive.ScrollUpButton>
      <SelectPrimitive.Viewport>{children}</SelectPrimitive.Viewport>
      <SelectPrimitive.ScrollDownButton className="stillbox-select-scroll"><ChevronDown size={13} /></SelectPrimitive.ScrollDownButton>
    </SelectPrimitive.Content>
  </SelectPrimitive.Portal>
}

export function SelectItem({ className, children, ...props }: ComponentProps<typeof SelectPrimitive.Item>) {
  return <SelectPrimitive.Item data-slot="select-item" className={cn('stillbox-select-item', className)} {...props}>
    <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    <SelectPrimitive.ItemIndicator className="stillbox-select-indicator"><Check size={14} aria-hidden="true" /></SelectPrimitive.ItemIndicator>
  </SelectPrimitive.Item>
}
