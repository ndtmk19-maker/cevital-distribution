import { Info, Warning, WarningOctagon, X } from '@phosphor-icons/react'
import { useApp } from '../store'
import { cx } from './ui'

export function Toasts() {
  const toasts = useApp((s) => s.toasts)
  const dismiss = useApp((s) => s.dismissToast)
  return (
    <div className="pointer-events-none absolute top-20 left-1/2 z-[60] flex w-[min(32rem,calc(100%-2rem))] -translate-x-1/2 flex-col gap-2" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="glass pointer-events-auto flex items-start gap-3 rounded-xl px-4 py-3 rise-in">
          {t.tone === 'error' ? <WarningOctagon size={18} className="mt-0.5 shrink-0 text-unverified" /> : t.tone === 'warning' ? <Warning size={18} className="mt-0.5 shrink-0 text-historical" /> : <Info size={18} className="mt-0.5 shrink-0 text-accent" />}
          <p className={cx('flex-1 text-sm text-fg')}>{t.text}</p>
          <button type="button" aria-label="Dismiss" onClick={() => dismiss(t.id)} className="rounded p-1 text-faint hover:text-fg">
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  )
}
