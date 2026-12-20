import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '../../lib/utils'
const buttonVariants = cva('inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:pointer-events-none disabled:opacity-50', {variants:{variant:{vault:'inline-block',default:'bg-blue-500 text-white hover:bg-blue-400',secondary:'bg-slate-800 text-slate-100 hover:bg-slate-700',ghost:'hover:bg-slate-800 text-slate-300'},size:{default:'h-10 px-4 py-2',sm:'h-9 px-3',lg:'h-11 px-8'}},defaultVariants:{variant:'default',size:'default'}})
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}
export const Button = React.forwardRef<HTMLButtonElement,ButtonProps>(({className,variant,size,type='button',...props},ref)=><button {...props} ref={ref} type={type} data-slot="button" className={cn(buttonVariants({variant,size:variant==='vault'&&size===undefined?null:size,className}))}/>)
Button.displayName='Button'
