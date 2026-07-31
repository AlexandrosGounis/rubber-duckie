import type { HTMLAttributes } from 'react'

export function GlassDiv({
  className,
  children,
  ...props
}: HTMLAttributes<HTMLDivElement>): React.JSX.Element {
  return (
    <div className={`glass-div ${className || ''}`} {...props}>
      {children}
    </div>
  )
}
