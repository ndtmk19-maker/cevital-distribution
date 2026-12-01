import type { ButtonHTMLAttributes, ReactNode } from 'react'
import type { Verification } from '../data/types'
import { SOURCE_BY_ID } from '../data/sources'
import { ArrowSquareOut, Translate } from '@phosphor-icons/react'
import { setLang, useLang, type Lang } from '../i18n'

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(' ')
}

const ease = 'transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'sm' | 'md' }) {
  return (
    <button
      type="button"
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-lg font-semibold whitespace-nowrap select-none',
        ease,
        'active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100',
        size === 'md' ? 'px-3 py-2 text-base' : 'px-3 py-1 text-sm',
        variant === 'primary' && 'bg-accent text-black hover:bg-[#5BC77A]',
        variant === 'secondary' && 'border border-white/10 bg-white/5 text-fg hover:bg-white/10',
        variant === 'ghost' && 'text-muted hover:bg-white/5 hover:text-fg',
        variant === 'danger' && 'border border-unverified/40 bg-unverified/10 text-[#F2A48F] hover:bg-unverified/20',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
}

export function IconButton({
  label,
  active,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={cx(
        'inline-flex size-8 items-center justify-center rounded-lg text-muted',
        ease,
        'hover:bg-white/10 hover:text-fg active:scale-[0.98]',
        active && 'bg-accent/15 text-accent hover:bg-accent/20 hover:text-accent',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
}

export const VERIFICATION_META: Record<Verification, { label: string; dot: string; text: string; help: string }> = {
  official: { label: 'Official', dot: 'bg-official', text: 'text-official', help: 'Confirmed by an official company or government source.' },
  historical: { label: 'Historical', dot: 'bg-historical', text: 'text-historical', help: 'From an official but undated or older publication. Not confirmed as current.' },
  unverified: { label: 'Unverified', dot: 'bg-unverified', text: 'text-unverified', help: 'Not sufficiently confirmed by an official source.' },
  unavailable: { label: 'Unavailable', dot: 'bg-unavailable', text: 'text-unavailable', help: 'No reliable public information found.' },
  simulation: { label: 'Simulation', dot: 'bg-simulation', text: 'text-simulation', help: 'Created for this educational simulation.' },
}

export function VerificationBadge({ status, className }: { status: Verification; className?: string }) {
  const meta = VERIFICATION_META[status]
  return (
    <span
      title={meta.help}
      className={cx('inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-xs font-medium', meta.text, className)}
    >
      <span className={cx('size-1.5 rounded-full', meta.dot)} />
      {meta.label}
    </span>
  )
}

export function SourceLink({ id, compact }: { id: string; compact?: boolean }) {
  const source = SOURCE_BY_ID[id]
  if (!source) return null
  return (
    <a
      href={source.url}
      target="_blank"
      rel="noreferrer"
      className={cx('group inline-flex items-center gap-1 text-xs text-muted hover:text-fg', ease)}
      title={`${source.publisher}: ${source.title}`}
    >
      <span className="underline decoration-white/20 underline-offset-2 group-hover:decoration-white/60">
        {compact ? source.publisher : `${source.publisher}, ${source.title}`}
      </span>
      <ArrowSquareOut size={12} />
    </a>
  )
}

export function SectionLabel({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 px-1">
      <h3 className="text-xs font-medium tracking-wide text-faint uppercase">{children}</h3>
      {action}
    </div>
  )
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-1">
      <span className="min-w-0">
        <span className="block text-sm text-fg">{label}</span>
        {hint && <span className="block text-xs text-faint">{hint}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={cx('relative h-5 w-9 shrink-0 rounded-full', ease, checked ? 'bg-accent' : 'bg-surface-4')}
      >
        <span className={cx('absolute top-0.5 start-0.5 size-4 rounded-full bg-white', ease, 'duration-500', checked && 'translate-x-4 rtl:-translate-x-4')} />
      </button>
    </label>
  )
}

export function Select({
  value,
  onChange,
  label,
  children,
  className,
}: {
  value: string
  onChange: (v: string) => void
  label: string
  children: ReactNode
  className?: string
}) {
  return (
    <label className={cx('flex min-w-0 flex-col gap-1', className)}>
      <span className="text-xs text-faint">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cx('h-9 w-full min-w-0 rounded-lg border border-white/10 bg-surface-2 px-2 text-sm text-fg hover:border-white/20', ease)}
      >
        {children}
      </select>
    </label>
  )
}

export function Stat({ label, value, unit, mono = true }: { label: string; value: ReactNode; unit?: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-faint">{label}</div>
      <div className={cx('truncate text-sm text-fg', mono && 'font-mono tabular')}>
        {value}
        {unit && <span className="ms-1 text-xs text-muted">{unit}</span>}
      </div>
    </div>
  )
}

export function km(meters: number) {
  return `${Math.round(meters / 1000).toLocaleString('en-US')} km`
}

const BASE = import.meta.env.BASE_URL

/** Cevital brand mark (official logo supplied by the project owner). */
export function BrandMark({ size = 32, full, className }: { size?: number; full?: boolean; className?: string }) {
  return (
    <span
      className={cx('inline-flex shrink-0 items-center justify-center', className)}
      style={{ width: size, height: size }}
      translate="no"
    >
      <img src={`${BASE}brand/${full ? 'cevital-logo.png' : 'cevital-y.png'}`} alt="Cevital" className="max-h-full max-w-full object-contain" draggable={false} />
    </span>
  )
}

/** Language switch: English, French, Arabic (right to left). */
export function LangToggle({ className }: { className?: string }) {
  const lang = useLang((s) => s.lang)
  const opts: { id: Lang; label: string; name: string }[] = [
    { id: 'en', label: 'EN', name: 'English' },
    { id: 'fr', label: 'FR', name: 'Français' },
    { id: 'ar', label: 'ع', name: 'العربية' },
  ]
  return (
    <div role="group" aria-label="Language" translate="no" className={cx('inline-flex h-8 items-center rounded-lg border border-white/10 p-0.5', className)}>
      <Translate size={14} className="mx-1 text-muted" aria-hidden />
      {opts.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={lang === o.id}
          title={o.name}
          aria-label={o.name}
          onClick={() => lang !== o.id && setLang(o.id)}
          className={cx('h-full rounded-md px-1.5 text-xs font-semibold transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]', lang === o.id ? 'bg-white/15 text-fg' : 'text-muted hover:text-fg')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
