import { X } from '@phosphor-icons/react'
import { useEffect, useRef, type ReactNode } from 'react'
import { useApp } from '../store'
import { IconButton } from './ui'

export function Modal({ title, subtitle, children, wide, onClose }: { title: string; subtitle?: string; children: ReactNode; wide?: boolean; onClose?: () => void }) {
  const set = useApp((s) => s.set)
  const close = onClose ?? (() => set({ modal: null }))
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.focus()
  }, [])
  return (
    <div className="pointer-events-auto fixed inset-0 z-50 grid place-items-center bg-black/55 p-6" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`glass flex max-h-full w-full flex-col overflow-hidden rounded-2xl outline-none rise-in ${wide ? 'max-w-6xl' : 'max-w-2xl'}`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/5 px-6 py-4">
          <div>
            <h2 className="text-xl font-semibold text-fg">{title}</h2>
            {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
          </div>
          <IconButton label="Close (Esc)" onClick={close}>
            <X size={18} />
          </IconButton>
        </div>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-6 py-6">{children}</div>
      </div>
    </div>
  )
}
