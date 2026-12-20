import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Globe, Search, Tag, X, Shapes } from 'lucide-react'
import { CMAP, COUNTRIES, REGIONS, STORES } from '../data/mock'
import { useApp } from '../store'
import { cx } from './ui'
import { NicheArt } from './nicheArt'
import { weekStart, wFull, wDate, wLabel, NICHES, nicheOf } from '../data/lifecycle'

// ---------------------------------------------------------------- dates
const DAY = 86_400_000
export const sod = (t: number | Date) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime() }
export const eod = (t: number | Date) => { const d = new Date(t); d.setHours(23, 59, 59, 999); return d.getTime() }
const monday = (t: number) => { const d = new Date(sod(t)); const wd = (d.getDay() + 6) % 7; return d.getTime() - wd * DAY }
export function isoWeek(t: number) {
  const d = new Date(sod(t)); d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7))
  const w1 = new Date(d.getFullYear(), 0, 4)
  return 1 + Math.round(((d.getTime() - w1.getTime()) / DAY - 3 + ((w1.getDay() + 6) % 7)) / 7)
}
export const fmtD = (t: number) => new Date(t).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })
const parseD = (s: string) => { const m = s.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (!m) return null; const d = new Date(+m[3], +m[2] - 1, +m[1]); return isNaN(d.getTime()) ? null : d.getTime() }

export type Period = { key: string; label: string; from: number; to: number }
export function preset(key: string): Period {
  const now = Date.now(), t = sod(now)
  const d = new Date(t)
  switch (key) {
    case 'today': return { key, label: 'Aujourd’hui', from: t, to: eod(t) }
    case 'yesterday': return { key, label: 'Hier', from: t - DAY, to: eod(t - DAY) }
    case 'thisWeek': { const w = weekStart(t); return { key, label: `Cette semaine · ${wFull(w)}`, from: w, to: eod(w + 6 * DAY) } }
    case 'lastWeek': { const w = weekStart(t) - 7 * DAY; return { key, label: `Semaine passée · ${wFull(w)}`, from: w, to: eod(w + 6 * DAY) } }
    case 'last90': return { key, label: '90 derniers jours', from: t - 89 * DAY, to: eod(t) }
    case 'thisMonth': return { key, label: 'Ce mois', from: new Date(d.getFullYear(), d.getMonth(), 1).getTime(), to: eod(new Date(d.getFullYear(), d.getMonth() + 1, 0)) }
    case 'last30': return { key, label: '30 derniers jours', from: t - 29 * DAY, to: eod(t) }
    case 'all': return { key, label: 'Tout l’historique', from: 0, to: eod(t) }
    default: if (key.startsWith('week:')) { const w = +key.slice(5); return { key, label: `Semaine ${wFull(w)}`, from: w, to: eod(w + 6 * DAY) } }
      return { key: 'last7', label: '7 derniers jours', from: t - 6 * DAY, to: eod(t) }
  }
}
const PRESETS = ['today', 'yesterday', 'thisWeek', 'lastWeek', 'last7', 'last30', 'thisMonth', 'last90', 'all']

function Popover({ open, onClose, children, align = 'left', className }: { open: boolean; onClose: () => void; children: React.ReactNode; align?: 'left' | 'right'; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    const m = (e: MouseEvent) => { if (ref.current && !ref.current.parentElement!.contains(e.target as Node)) onClose() }
    window.addEventListener('keydown', k); window.addEventListener('mousedown', m)
    return () => { window.removeEventListener('keydown', k); window.removeEventListener('mousedown', m) }
  }, [open])
  if (!open) return null
  return <div ref={ref} className={cx('absolute top-full z-40 mt-2 rounded-2xl border border-line bg-surface shadow-2xl', align === 'right' ? 'right-0' : 'left-0', className)}>{children}</div>
}

const triggerCls = 'flex h-10 items-center gap-2 rounded-[10px] border border-line bg-surface px-3 text-[13px] font-medium hover:border-muted'

// ---------------------------------------------------------------- période
function Month({ y, m, from, to, onPick, hidden }: { y: number; m: number; from: number; to: number | null; onPick: (t: number) => void; hidden?: boolean }) {
  const first = new Date(y, m, 1).getTime()
  const days = new Date(y, m + 1, 0).getDate()
  const offset = (new Date(first).getDay() + 6) % 7
  const cells: (number | null)[] = [...Array(offset).fill(null), ...Array.from({ length: days }, (_, i) => new Date(y, m, i + 1).getTime())]
  while (cells.length % 7) cells.push(null)
  const rows = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7))
  const today = sod(Date.now())
  const end = to ?? from
  return (
    <div className={cx('flex-1', hidden && 'hidden md:block')}>
      <div className="mb-2 text-center text-[13.5px] font-semibold capitalize">{new Date(first).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</div>
      <div className="grid grid-cols-8 text-center text-[11px] text-muted"><span>S.</span>{['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => <span key={i}>{d}</span>)}</div>
      {rows.map((r, i) => {
        const anyDay = r.find((x) => x) as number
        return (
          <div key={i} className="grid grid-cols-8 items-center text-center">
            <span className="text-[11px] text-muted">{isoWeek(anyDay)}</span>
            {r.map((t, j) => {
              if (!t) return <span key={j} />
              const inR = t >= sod(from) && t <= sod(end)
              const edge = t === sod(from) || t === sod(end)
              const we = j >= 5
              return (
                <button key={j} onClick={() => onPick(t)} className={cx('relative my-0.5 h-8 text-[13px] transition',
                  edge ? 'rounded-lg bg-brand font-semibold text-white' : inR ? 'bg-brandsoft text-brandink' : 'rounded-lg hover:bg-surface2', !inR && we && 'text-muted')}>
                  {new Date(t).getDate()}
                  {t === today && !edge && <span className="absolute bottom-1 left-1/2 h-0.5 w-3 -translate-x-1/2 rounded bg-accent" />}
                </button>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}

export function PeriodPicker() {
  const { filters, setFilters } = useApp()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<{ key: string; from: number; to: number | null }>({ key: filters.period.key, from: filters.period.from, to: filters.period.to })
  const [view, setView] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() } })
  const [txt, setTxt] = useState({ from: '', to: '' })
  useEffect(() => {
    if (!open) return
    const p = filters.period
    setDraft({ key: p.key, from: p.from || sod(Date.now()) - 29 * DAY, to: p.to })
    const d = new Date(p.to); setView({ y: d.getFullYear(), m: d.getMonth() })
  }, [open])
  useEffect(() => { setTxt({ from: fmtD(draft.from), to: draft.to ? fmtD(draft.to) : '' }) }, [draft.from, draft.to])
  const pick = (t: number) => {
    if (draft.to === null) { const [a, b] = t < draft.from ? [t, draft.from] : [draft.from, t]; setDraft({ key: 'custom', from: a, to: eod(b) }) }
    else setDraft({ key: 'custom', from: t, to: null })
  }
  const choose = (k: string) => { const p = preset(k); setDraft({ key: k, from: p.from || sod(Date.now()) - 365 * DAY, to: p.to }); const d = new Date(p.to); setView({ y: d.getFullYear(), m: d.getMonth() }) }
  const apply = () => {
    const to = draft.to ?? eod(draft.from)
    const label = draft.key !== 'custom' ? preset(draft.key).label : 'Période personnalisée'
    setFilters({ period: draft.key !== 'custom' ? preset(draft.key) : { key: 'custom', label, from: draft.from, to } })
    setOpen(false)
  }
  const months = [-2, -1, 0].map((o) => { const d = new Date(view.y, view.m + o, 1); return { y: d.getFullYear(), m: d.getMonth() } })
  const nDays = Math.round(((draft.to ?? eod(draft.from)) - draft.from) / DAY)
  const p = filters.period
  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} className={triggerCls} aria-expanded={open}>
        <CalendarDays size={16} /><span>{p.label}</span>
        {p.key !== 'all' && <span className="hidden text-muted 2xl:inline">{fmtD(p.from)} → {fmtD(p.to)}</span>}
        <ChevronDown size={15} className="text-muted" />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} className="w-[min(780px,calc(100vw-2rem))] p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex flex-wrap items-baseline gap-2"><b className="text-[15px]">Choisir une période</b><span className="text-xs text-muted">Semaines du mercredi au mardi (W49-26) · heure locale</span></div>
          <button aria-label="Fermer" onClick={() => setOpen(false)} className="rounded-lg p-1.5 hover:bg-surface2"><X size={16} /></button>
        </div>
        <div className="mb-4 flex flex-wrap gap-2">
          {PRESETS.map((k) => <button key={k} onClick={() => choose(k)} className={cx('h-9 rounded-full border px-3.5 text-[13px] font-medium', draft.key === k ? 'border-brandsoft bg-brandsoft text-brandink' : 'border-line hover:border-muted')}>{preset(k).label}</button>)}
        </div>
        {(() => { const cw = weekStart(Date.now()), last8 = Array.from({ length: 8 }, (_, i) => cw - i * 7 * DAY)
          const older = Array.from({ length: 96 }, (_, i) => cw - (i + 8) * 7 * DAY)
          const byMonth = older.reduce((acc, w) => { const k = new Date(w).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }); (acc[k] ??= []).push(w); return acc }, {} as Record<string, number[]>)
          const olderOn = draft.key.startsWith('week:') && !last8.includes(+draft.key.slice(5))
          const dd = (t: number) => new Date(t).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })
          return (
            <div className="mb-4 flex flex-col gap-2">
              <span className="flex items-center justify-between text-xs font-semibold text-muted"><span>Choisir une semaine · les 8 dernières</span><span className="flex items-center gap-1.5 font-normal"><span className="h-2 w-2 rounded-full bg-gold" />semaine en cours</span></span>
              <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8">
                {last8.map((w, i) => { const k = `week:${w}`, on = draft.key === k
                  return <button key={w} title={wDate(w)} onClick={() => choose(k)} className={cx('flex flex-col items-start rounded-xl px-2 py-2 text-left transition', on ? 'bg-navy text-white' : 'bg-surface2 hover:bg-line')}>
                    <span className="flex w-full items-center justify-between"><b className="tnum text-[14px]">{wLabel(w)}</b>{i === 0 && <span title="Semaine en cours" className="h-2 w-2 rounded-full bg-gold" />}</span>
                    <span className={cx('tnum whitespace-nowrap text-[10.5px]', on ? 'text-white/70' : 'text-muted')}>{dd(w)}–{dd(w + 6 * DAY)}</span>
                  </button> })}
              </div>
              <label className="flex flex-wrap items-center gap-2 text-[12.5px] text-muted">Une semaine plus ancienne
                <select value={olderOn ? draft.key : ''} onChange={(e) => e.target.value && choose(e.target.value)} className={cx('h-9 min-w-[260px] rounded-[10px] border bg-surface px-2.5 text-[13px] text-ink outline-none focus:border-brand', olderOn ? 'border-brand' : 'border-line')}>
                  <option value="">Choisir dans la liste…</option>
                  {Object.entries(byMonth).map(([m, ws]) => <optgroup key={m} label={m}>{ws.map((w) => <option key={w} value={`week:${w}`}>{wFull(w)} · {dd(w)} → {dd(w + 6 * DAY)}</option>)}</optgroup>)}
                </select>
              </label>
            </div>) })()}
        <div className="mb-4 grid grid-cols-4 overflow-hidden rounded-xl border border-line text-[13px]">
          {[2025, 2026, 2027].map((y) => <button key={y} onClick={() => setView({ y, m: y === new Date().getFullYear() ? new Date().getMonth() : 11 })} className={cx('h-9 border-r border-line last:border-r-0', view.y === y ? 'bg-brandsoft font-semibold text-brandink shadow-[inset_0_-2px_0_rgb(var(--brand))]' : 'text-muted hover:bg-surface2')}>{y}</button>)}
          <span className="flex h-9 items-center justify-center text-xs text-muted">Données : 30 j</span>
        </div>
        <div className="flex items-start gap-2">
          <button aria-label="Mois précédent" onClick={() => setView(({ y, m }) => (m === 0 ? { y: y - 1, m: 11 } : { y, m: m - 1 }))} className="mt-0.5 rounded-lg p-1 hover:bg-surface2"><ChevronLeft size={16} /></button>
          <div className="flex flex-1 gap-5">{months.map((mm, i) => <Month key={`${mm.y}-${mm.m}`} {...mm} from={draft.from} to={draft.to} onPick={pick} hidden={i < 2} />)}</div>
          <button aria-label="Mois suivant" onClick={() => setView(({ y, m }) => (m === 11 ? { y: y + 1, m: 0 } : { y, m: m + 1 }))} className="mt-0.5 rounded-lg p-1 hover:bg-surface2"><ChevronRight size={16} /></button>
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-line pt-4">
          <span className="mr-auto text-xs text-muted">{draft.to === null ? 'Choisis la date de fin…' : `${nDays + 1} jour(s) · ${wFull(weekStart(draft.from))} → ${wFull(weekStart(draft.to))}`}</span>
          <label className="flex flex-col gap-1 text-xs font-semibold">Du<input value={txt.from} onChange={(e) => setTxt({ ...txt, from: e.target.value })} onBlur={() => { const t = parseD(txt.from); if (t) setDraft({ key: 'custom', from: t, to: draft.to && draft.to >= t ? draft.to : eod(t) }) }} className="h-10 w-32 rounded-[10px] border border-line bg-surface px-3 text-[13px] font-normal outline-none focus:border-brand" /></label>
          <label className="flex flex-col gap-1 text-xs font-semibold">Au<input value={txt.to} onChange={(e) => setTxt({ ...txt, to: e.target.value })} onBlur={() => { const t = parseD(txt.to); if (t && t >= draft.from) setDraft({ key: 'custom', from: draft.from, to: eod(t) }) }} className="h-10 w-32 rounded-[10px] border border-line bg-surface px-3 text-[13px] font-normal outline-none focus:border-brand" /></label>
          <button onClick={() => choose('last7')} className="h-10 rounded-[10px] border border-line px-3.5 text-[13px] font-medium hover:bg-surface2">Réinitialiser</button>
          <button onClick={apply} className="h-10 rounded-[10px] bg-brand px-4 text-[13px] font-semibold text-white hover:brightness-110">Appliquer</button>
        </div>
      </Popover>
    </div>
  )
}

// ---------------------------------------------------------------- multi-sélection
type Item = { id: string; label: string; sub?: string; muted?: boolean; art?: React.ReactNode }
export function MultiSelect({ icon: I, allLabel, unit, groups, value, onChange, search }: { icon: any; allLabel: string; unit: string; groups: { title: string; items: Item[] }[]; value: string[]; onChange: (v: string[]) => void; search: string }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const all = groups.flatMap((g) => g.items.map((i) => i.id))
  const isAll = value.length === 0 || value.length === all.length
  const has = (id: string) => isAll || value.includes(id)
  const toggle = (id: string) => {
    const cur = isAll ? all : value
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]
    onChange(next.length === all.length || next.length === 0 ? [] : next)
  }
  const label = isAll ? allLabel : value.length === 1 ? groups.flatMap((g) => g.items).find((i) => i.id === value[0])?.label : `${value.length} ${unit}`
  const shown = groups.map((g) => ({ ...g, items: g.items.filter((i) => !q || i.label.toLowerCase().includes(q.toLowerCase())) })).filter((g) => g.items.length)
  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className={cx(triggerCls, !isAll && 'border-brand bg-brandsoft text-brandink')}>
        <I size={15} />{label}<ChevronDown size={15} className="opacity-60" />
      </button>
      <Popover open={open} onClose={() => { setOpen(false); setQ('') }} className="w-[320px] overflow-hidden">
        <label className="flex items-center gap-2 border-b border-line px-3.5 text-muted"><Search size={15} /><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={search} className="h-11 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-muted" /></label>
        <div className="max-h-[380px] overflow-y-auto py-1.5">
          {shown.map((g) => (
            <div key={g.title} className="pb-1">
              <div className="px-3.5 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-[.06em] text-muted">{g.title}</div>
              {g.items.map((i) => (
                <div key={i.id} className="group flex items-center gap-2.5 px-3.5 py-1.5 hover:bg-surface2">
                  <button role="checkbox" aria-checked={has(i.id)} onClick={() => toggle(i.id)} className="flex flex-1 items-center gap-2.5 text-left">
                    <span className={cx('flex h-[18px] w-[18px] items-center justify-center rounded-[5px] border', has(i.id) ? 'border-brand bg-brand text-white' : 'border-line bg-surface')}>{has(i.id) && <Check size={12} strokeWidth={3} />}</span>
                    {i.art}<span className={cx('flex flex-col text-[13.5px]', has(i.id) ? 'font-semibold' : i.muted ? 'text-muted' : '')}>{i.label}{i.sub && <span className="text-[11px] font-normal text-muted">{i.sub}</span>}</span>
                  </button>
                  <button onClick={() => onChange([i.id])} className="invisible rounded px-1.5 py-0.5 text-[11px] font-semibold text-brandink hover:bg-brandsoft group-hover:visible">Seul</button>
                </div>
              ))}
            </div>
          ))}
          {!shown.length && <div className="px-4 py-6 text-center text-[13px] text-muted">Aucun résultat</div>}
        </div>
        <div className="flex justify-between border-t border-line px-3.5 py-2.5 text-[12.5px]">
          <span className="text-muted">{isAll ? 'Tout est sélectionné' : `${value.length} sur ${all.length}`}</span>
          <button onClick={() => onChange([])} className="font-semibold text-brandink hover:underline">Tout sélectionner</button>
        </div>
      </Popover>
    </div>
  )
}

export function StoreFilter() {
  const { filters, setFilters, state } = useApp()
  const counts = useMemo(() => { const c: Record<string, number> = {}; state.orders.forEach((o) => (c[o.store] = (c[o.store] || 0) + 1)); return c }, [state.orders])
  return <MultiSelect icon={Tag} allLabel="Toutes les boutiques" unit="boutiques" search="Rechercher une boutique" value={filters.stores} onChange={(v) => setFilters({ stores: v })}
    groups={[{ title: 'Boutiques', items: STORES.map((s) => ({ id: s.id, label: s.name, sub: `${counts[s.id] || 0} commandes · ${s.markets.length} marchés` })) }]} />
}

export function MarketFilter() {
  const { filters, setFilters } = useApp()
  const storeSel = filters.stores.length ? STORES.filter((s) => filters.stores.includes(s.id)) : STORES
  const active = new Set(storeSel.flatMap((s) => s.markets))
  const groups = REGIONS.map((r) => ({ title: r.title, items: r.codes.filter((c) => active.has(c)).map((c) => ({ id: c, label: CMAP[c].n })) })).filter((g) => g.items.length)
  const inactive = COUNTRIES.filter((c) => !active.has(c.c)).map((c) => ({ id: c.c, label: c.n, muted: true }))
  if (inactive.length) groups.push({ title: 'Ouverts sans activité', items: inactive })
  return <MultiSelect icon={Globe} allLabel="Tous les marchés" unit="marchés" search="Rechercher un marché" value={filters.markets} onChange={(v) => setFilters({ markets: v })} groups={groups} />
}

export function NicheFilter() {
  const { state, filters, setFilters } = useApp()
  const counts: Record<string, number> = {}
  state.orders.forEach((o) => { if (o.test || o.createdAt < filters.period.from || o.createdAt > filters.period.to) return; const n = nicheOf(o.product.name); counts[n] = (counts[n] ?? 0) + 1 })
  return <MultiSelect icon={Shapes} allLabel="Toutes les niches" unit="niches" search="Rechercher une niche" value={filters.niches} onChange={(v) => setFilters({ niches: v })}
    groups={[{ title: 'Niches', items: [...NICHES].sort((a, b) => (counts[b] || 0) - (counts[a] || 0)).map((n) => ({ id: n, label: n, art: <NicheArt n={n} size={30} />, sub: `${counts[n] || 0} commandes`, muted: !counts[n] })) }]} />
}

export function ActiveFilters({ count, tests = 0 }: { count: number; tests?: number }) {
  const { filters, setFilters } = useApp()
  const dirty = filters.stores.length || filters.markets.length || filters.niches.length || filters.period.key !== 'last7'
  return (
    <div className="flex items-center gap-2 text-[12.5px] text-muted">
      <span><b className="text-ink">{count.toLocaleString('fr-FR')}</b> commandes reçues dans la sélection{tests ? ` · + ${tests.toLocaleString('fr-FR')} de test` : ''}</span>
      {dirty ? <button onClick={() => setFilters({ stores: [], markets: [], niches: [], period: preset('last7') })} className="font-semibold text-brandink hover:underline">Réinitialiser les filtres</button> : null}
    </div>
  )
}
