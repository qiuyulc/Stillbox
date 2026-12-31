import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '../../lib/utils'
import { Spinner } from './loading'

const buttonVariants = cva('inline-flex items-center justify-center rounded-md text-sm font-normal transition-colors disabled:pointer-events-none disabled:opacity-50', {variants:{variant:{vault:'inline-block',default:'bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-hover)]',secondary:'bg-[var(--control)] text-[var(--ink)] hover:bg-[var(--hover)]',ghost:'hover:bg-[var(--hover)] text-[var(--soft)]'},size:{default:'h-10 px-4 py-2',sm:'h-9 px-3',lg:'h-11 px-8'}},defaultVariants:{variant:'default',size:'default'}})
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  loadingLabel?: string | false
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({
  className, variant, size, type = 'button', loadingLabel, children, ...props
}, ref) => (
  <button {...props} ref={ref} type={type} data-slot="button"
    disabled={Boolean(loadingLabel) || props.disabled}
    aria-busy={loadingLabel ? true : props['aria-busy']}
    aria-label={loadingLabel || props['aria-label']}
    className={cn(buttonVariants({ variant, size: variant === 'vault' && size === undefined ? null : size, className }))}>
    {loadingLabel ? <>
      <span className="loading-original" aria-hidden="true">{children}</span>
      <span className="loading-overlay loading-delay" aria-hidden="true">
        <span className="loading-icon"><Spinner /></span>
        <span className="loading-caption">{loadingLabel}</span>
      </span>
    </> : children}
  </button>
))
Button.displayName = 'Button'
