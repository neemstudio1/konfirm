// Composants de base, portés de prototype/source/src/components/ui.tsx.
import { clsx } from 'clsx'
import { X } from 'lucide-react'
import type React from 'react'
import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { STATUTS, type Statut } from '../lib/statuts'

export const cx = clsx

export function ago(ts: number) {
  const m = Math.round((Date.now() - ts) / 60000)
  if (m < 1) return 'à l’instant'
  if (m < 60) return `il y a ${m} min`
  const h = Math.round(m / 60)
  if (h < 24) return `il y a ${h} h`
  const jours = Math.round(h / 24)
  if (jours === 1) return 'hier'
  return `il y a ${jours} j`
}
export const hm = (ts: number) =>
  new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
export const dhm = (ts: number) =>
  new Date(ts).toLocaleString('fr-FR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
export const pct = (n: number, d = 1) =>
  `${(Math.round(n * 10 ** d) / 10 ** d).toLocaleString('fr-FR')} %`
export const num = (n: number) => Math.round(n).toLocaleString('fr-FR')
export const initials = (n: string) =>
  n
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

export function Card({ className, children, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx('rounded-2xl border border-line bg-surface shadow-card', className)} {...p}>
      {children}
    </div>
  )
}
export function CardHead({
  title,
  sub,
  right,
}: {
  title: React.ReactNode
  sub?: React.ReactNode
  right?: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex flex-col gap-0.5">
        <h3 className="text-[15px] font-semibold">{title}</h3>
        {sub && <p className="text-xs text-muted">{sub}</p>}
      </div>
      {right}
    </div>
  )
}

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'brand' | 'ghost' | 'outline' | 'danger' | 'soft'
  size?: 'sm' | 'md'
}
export function Button({ variant = 'outline', size = 'md', className, children, ...p }: BtnProps) {
  return (
    <button
      className={cx(
        'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[10px] font-medium transition disabled:cursor-not-allowed disabled:opacity-50',
        size === 'md' ? 'h-10 px-3.5 text-[13px]' : 'h-8 px-2.5 text-xs',
        variant === 'primary' &&
          'bg-gold font-semibold text-goldink shadow-[inset_0_-1px_0_rgba(0,0,0,.12)] hover:brightness-105',
        variant === 'brand' && 'bg-brand text-white hover:brightness-110',
        variant === 'outline' && 'border border-line bg-surface hover:bg-surface2',
        variant === 'ghost' && 'hover:bg-surface2',
        variant === 'soft' && 'bg-brandsoft text-brandink hover:brightness-95',
        variant === 'danger' &&
          'border border-line bg-surface text-red-600 hover:bg-red-500/10 dark:text-red-300',
        className,
      )}
      {...p}
    >
      {children}
    </button>
  )
}

export function StatusBadge({ s, className }: { s: Statut; className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold',
        STATUTS[s].cls,
        className,
      )}
    >
      {STATUTS[s].label}
    </span>
  )
}
// Étiquette d'état (statut, segment, rôle), au dessin du prototype. Jamais pour un filtre : les
// filtres utilisent .ktag ou un Select (CLAUDE.md, section 4).
export function Etiquette({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold',
        className,
      )}
    >
      {children}
    </span>
  )
}
// Code du pays, et son nom si on le donne (les pays viennent du référentiel mondial, en base).
export function CountryTag({ c, nom }: { c: string; nom?: string }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <span className="inline-flex h-[22px] w-[30px] items-center justify-center rounded-md bg-brandsoft text-[11px] font-bold text-brandink">
        {c}
      </span>
      {nom && <span>{nom}</span>}
    </span>
  )
}
export function Risk({ v }: { v: number }) {
  const l = v < 30 ? 'Faible' : v < 60 ? 'Moyen' : 'Élevé'
  const c =
    v < 30
      ? 'text-emerald-700 dark:text-emerald-300'
      : v < 60
        ? 'text-amber-700 dark:text-amber-300'
        : 'text-red-700 dark:text-red-300'
  return (
    <span className={cx('inline-flex items-center gap-2 text-xs font-semibold', c)}>
      <span className="h-1.5 w-10 overflow-hidden rounded-full bg-surface2">
        <span
          className={cx(
            'block h-full rounded-full',
            v < 30 ? 'bg-emerald-500' : v < 60 ? 'bg-amber-500' : 'bg-red-500',
          )}
          style={{ width: `${v}%` }}
        />
      </span>
      {l}
    </span>
  )
}
export function Toggle({
  on,
  onChange,
  label,
}: {
  on: boolean
  onChange: (v: boolean) => void
  label: string
}) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={cx(
        'flex h-[26px] w-11 shrink-0 items-center rounded-full p-[3px] transition',
        on ? 'justify-end bg-brand' : 'justify-start bg-line',
      )}
    >
      <span className="h-5 w-5 rounded-full bg-white shadow" />
    </button>
  )
}
export function Seg<T extends string>({
  value,
  onChange,
  items,
}: {
  value: T
  onChange: (v: T) => void
  items: [T, string][]
}) {
  return (
    <div role="group" className="flex gap-1 rounded-[10px] border border-line bg-surface p-1">
      {items.map(([k, l]) => (
        <button
          key={k}
          aria-pressed={value === k}
          onClick={() => onChange(k)}
          className={cx(
            'h-8 rounded-[7px] px-3 text-[12.5px] font-semibold transition',
            value === k ? 'bg-brandsoft text-brandink' : 'text-muted hover:text-ink',
          )}
        >
          {l}
        </button>
      ))}
    </div>
  )
}
export function Select({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: string
  onChange: (v: string) => void
  options: [string, string][]
  label: string
  className?: string
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cx(
        'h-10 rounded-[10px] border border-line bg-surface px-3 text-[13px] outline-none focus:border-brand',
        className,
      )}
    >
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  )
}
export function Input(p: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...p}
      className={cx(
        'h-10 w-full rounded-[10px] border border-line bg-surface px-3 text-[13px] outline-none placeholder:text-muted focus:border-brand',
        p.className,
      )}
    />
  )
}
export function Avatar({ ini, className }: { ini: string; className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brandsoft text-xs font-bold text-brandink',
        className,
      )}
    >
      {ini}
    </span>
  )
}

export function Kpi({
  label,
  value,
  delta,
  good = true,
  sub,
  bars,
}: {
  label: string
  value: string
  delta?: string
  good?: boolean
  sub?: string
  bars?: number[]
}) {
  // sépare l'unité finale (%, F, min…) pour l'afficher en petit
  const m = value.match(/^(.*?)\s?(%|F|FCFA|min|j|h)$/)
  const v = m ? m[1] : value
  const u = m ? (m[2] === 'F' ? 'FCFA' : m[2]) : undefined
  return (
    <Card className="flex flex-col gap-2.5 p-5">
      <span className="text-[13px] text-muted">{label}</span>
      <span className="tnum flex items-baseline gap-1.5">
        <span className="text-[28px] font-bold leading-none tracking-[-0.025em]">{v}</span>
        {u && <span className="text-[13px] font-semibold text-muted">{u}</span>}
      </span>
      {bars && bars.length > 1 && <MiniLine data={bars} />}
      <span className="flex flex-wrap items-center gap-2">
        {delta && (
          <span
            className={cx(
              'tnum inline-flex items-center rounded-md px-1.5 py-[3px] text-[11.5px] font-semibold',
              good ? 'bg-pos/10 text-pos' : 'bg-neg/10 text-neg',
            )}
          >
            {delta}
          </span>
        )}
        {sub && <span className="text-xs text-muted">{sub}</span>}
      </span>
    </Card>
  )
}
function MiniLine({ data, w = 130, h = 26 }: { data: number[]; w?: number; h?: number }) {
  const lo = Math.min(...data)
  const hi = Math.max(...data) === lo ? lo + 1 : Math.max(...data)
  const pts = data.map((v, i) => [
    3 + (i * (w - 6)) / (data.length - 1),
    3 + (1 - (v - lo) / (hi - lo)) * (h - 6),
  ])
  const last = pts[pts.length - 1] ?? [0, 0]
  return (
    <svg width={w} height={h} aria-hidden>
      <polyline
        points={pts.map((p) => p.join(',')).join(' ')}
        fill="none"
        stroke="rgb(var(--c1))"
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      <circle cx={last[0]} cy={last[1]} r={2.6} fill="rgb(var(--c1))" />
    </svg>
  )
}

function useEchap(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [open, onClose])
}

export function Modal({
  open,
  onClose,
  title,
  children,
  width = 'max-w-lg',
  footer,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: React.ReactNode
  width?: string
  footer?: React.ReactNode
}) {
  useEchap(open, onClose)
  if (!open) return null
  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 pt-[8vh]"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-label={title}
        className={cx('w-full rounded-2xl border border-line bg-surface shadow-2xl', width)}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="text-base font-semibold">{title}</h2>
          <button
            aria-label="Fermer"
            onClick={onClose}
            className="rounded-lg p-2 hover:bg-surface2"
          >
            <X size={16} />
          </button>
        </div>
        <div className="p-5">{children}</div>
        {footer && (
          <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>
        )}
      </div>
    </div>
  )
}

export function Drawer({
  open,
  onClose,
  children,
  title,
}: {
  open: boolean
  onClose: () => void
  children: React.ReactNode
  title: React.ReactNode
}) {
  useEchap(open, onClose)
  if (!open) return null
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onMouseDown={onClose}>
      <aside
        role="dialog"
        className="flex h-full w-full max-w-[560px] flex-col border-l border-line bg-surface shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-line px-5 py-4">
          <div className="flex-1">{title}</div>
          <button
            aria-label="Fermer"
            onClick={onClose}
            className="rounded-lg p-2 hover:bg-surface2"
          >
            <X size={16} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto">{children}</div>
      </aside>
    </div>
  )
}

const SECTION: [RegExp, string][] = [
  [/^\/saisie/, 'Saisie de la semaine'],
  [
    /^\/(commandes|a-traiter|conversations|relances|formulaires|livraisons|clients|appels|performance|analyse)/,
    'Ventes',
  ],
  [
    /^\/($|journee|statistiques|observatoire|rapports|sante|previsions|objectifs|finances|comptes|pub$)/,
    'Pilotage',
  ],
  [/^\/(produits|matrice|pub|tests|stock|expeditions)/, 'Produits'],
  [/^\/aide/, 'Aide'],
  [/./, 'Configuration'],
]
export function PageHeader({
  title,
  sub,
  right,
  eyebrow,
}: {
  title: string
  sub?: string
  right?: React.ReactNode
  eyebrow?: string
}) {
  const { pathname } = useLocation()
  const eb = eyebrow ?? SECTION.find(([r]) => r.test(pathname))?.[1]
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-col gap-1.5">
        {eb && <span className="eyebrow">{eb}</span>}
        <h1 className="text-[28px] font-bold leading-tight tracking-[-0.02em]">{title}</h1>
        {sub && <p className="text-[13.5px] text-muted">{sub}</p>}
      </div>
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </div>
  )
}

// Grand numéro de section doré à contour bleu nuit (motif signature).
export function SectionNumber({ n, size = 44 }: { n: number; size?: number }) {
  return (
    <span
      className="tnum font-extrabold leading-none text-gold [-webkit-text-stroke:1.5px_rgb(var(--navy))]"
      style={{ fontSize: size }}
    >
      {n}
    </span>
  )
}

export function Empty({ text }: { text: string }) {
  return <div className="px-6 py-12 text-center text-sm text-muted">{text}</div>
}

export function Table({
  head,
  children,
  min = 800,
  cols,
}: {
  head: React.ReactNode[]
  children: React.ReactNode
  min?: number
  cols: string
}) {
  return (
    <div className="overflow-x-auto">
      <div style={{ minWidth: min }}>
        <div
          className="grid gap-3 border-b border-line bg-surface2 px-4 py-2.5"
          style={{ gridTemplateColumns: cols }}
        >
          {head.map((h, i) => (
            <span key={i} className="th">
              {h}
            </span>
          ))}
        </div>
        {children}
      </div>
    </div>
  )
}
export function Row({
  cols,
  children,
  onClick,
  active,
  className,
}: {
  cols: string
  children: React.ReactNode
  onClick?: () => void
  active?: boolean
  className?: string
}) {
  const cls = cx(
    'grid w-full items-center gap-3 border-b border-line px-4 py-3 text-left text-[13px]',
    onClick && 'hover:bg-surface2',
    active && 'bg-brandsoft',
    className,
  )
  return onClick ? (
    <button onClick={onClick} className={cls} style={{ gridTemplateColumns: cols }}>
      {children}
    </button>
  ) : (
    <div className={cls} style={{ gridTemplateColumns: cols }}>
      {children}
    </div>
  )
}
