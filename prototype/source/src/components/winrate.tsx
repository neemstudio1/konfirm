import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Trophy } from 'lucide-react'
import { useApp, useCat } from '../store'
import { CMAP, SMAP } from '../data/mock'
import { Cat, TICKET, Test, ticketOf, nicheOk } from '../data/lifecycle'
import { cx } from './ui'
import { nf } from './viz'
import { Ring } from './gamify'

export type WR = { k: string; tested: number; winners: number; running: number; rate: number | null }
// Win rate = produits gagnants ÷ produits testés (tests conclus). Un produit compte une fois par groupe.
export function winRate(cat: Cat, tests: Test[], key: (t: Test) => string): WR[] {
  const g = new Map<string, { t: Set<string>; w: Set<string>; r: Set<string> }>()
  tests.forEach((t) => { const k = key(t); const o = g.get(k) ?? { t: new Set(), w: new Set(), r: new Set() }
    if (t.verdict === 'valide') { o.t.add(t.productId); o.w.add(t.productId) } else if (t.verdict === 'rejete') o.t.add(t.productId); else o.r.add(t.productId)
    g.set(k, o) })
  void cat
  return [...g.entries()].map(([k, o]) => ({ k, tested: o.t.size, winners: o.w.size, running: [...o.r].filter((p) => !o.t.has(p)).length, rate: o.t.size ? o.w.size / o.t.size : null }))
}
export function useScopedTests() {
  const { cat } = useCat()
  const { filters } = useApp()
  const p = filters.period
  return useMemo(() => {
    const scoped = cat.tests.filter((t) => (!filters.stores.length || filters.stores.includes(t.store)) && (!filters.markets.length || filters.markets.includes(t.market)) && nicheOk(filters.niches, t.productId))
    const done = (t: Test) => t.verdict === 'valide' || t.verdict === 'rejete'
    const inP = scoped.filter((t) => { const at = done(t) ? (t.decidedAt ?? t.start + 2 * 86_400_000) : t.start; return at >= p.from && at <= p.to })
    const fallback = !inP.some(done)
    return Object.assign(fallback ? scoped : inP, { fallback })
  }, [cat.tests, filters])
}

const Bar = ({ r, label, to }: { r: WR; label: React.ReactNode; to?: string }) => (
  <div className="grid grid-cols-[minmax(90px,1fr)_minmax(80px,1.4fr)_auto] items-center gap-2.5 text-[12.5px]">
    <span className="truncate">{label}</span>
    <span className="h-2.5 overflow-hidden rounded-full bg-surface2"><span className={cx('block h-full rounded-full', (r.rate ?? 0) >= 0.3 ? 'bg-pos' : (r.rate ?? 0) >= 0.15 ? 'bg-warn' : 'bg-neg')} style={{ width: `${(r.rate ?? 0) * 100}%` }} /></span>
    <span className="tnum w-[92px] text-right"><b>{r.rate === null ? '—' : `${nf(r.rate * 100, 0)} %`}</b> <span className="text-muted">{r.winners}/{r.tested}</span></span>
    {to && <Link to={to} className="sr-only">Voir</Link>}
  </div>
)

// Bloc win rate : global, par boutique, par marché (et option par niche / ticket)
export function WinRatePanel({ detail = false }: { detail?: boolean }) {
  const { cat, ix } = useCat()
  const { filters } = useApp()
  const tests = useScopedTests()
  const all = winRate(cat, tests, () => 'all')[0] ?? { k: 'all', tested: 0, winners: 0, running: 0, rate: null }
  const byS = winRate(cat, tests, (t) => t.store).filter((r) => r.tested).sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0))
  const byM = winRate(cat, tests, (t) => t.market).filter((r) => r.tested).sort((a, b) => b.tested - a.tested)
  const byN = winRate(cat, tests, (t) => String(ix.pmap[t.productId]?.niche)).filter((r) => r.tested).sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0))
  const byT = winRate(cat, tests, (t) => ticketOf(cat, ix.pmap[t.productId]?.price ?? 0)).filter((r) => r.tested)
  const cols = detail ? 'xl:grid-cols-[minmax(0,.8fr)_repeat(2,minmax(0,1fr))]' : 'xl:grid-cols-[minmax(0,.8fr)_repeat(2,minmax(0,1fr))]'
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 shadow-card">
      <div className="flex flex-wrap items-baseline gap-2"><b className="flex items-center gap-2 text-[17px]"><Trophy size={17} className="text-gold" />Win rate des tests</b><span className="text-[12.5px] text-muted">produits gagnants ÷ produits testés et conclus · {(tests as any).fallback ? 'aucun test conclu sur la période : tout l’historique' : `tests conclus : ${filters.period.label.toLowerCase()}`}</span>
        {!detail && <Link to="/tests/winrate" className="ml-auto text-[12.5px] font-semibold text-brandink hover:underline">Détail</Link>}</div>
      <div className={cx('grid gap-5', cols)}>
        <div className="flex items-center gap-4 rounded-xl bg-surface2/60 p-4">
          <Ring value={(all.rate ?? 0) * 100} size={120} stroke={12}><b className="tnum text-[24px] leading-none">{all.rate === null ? '—' : `${nf(all.rate * 100, 0)} %`}</b><span className="text-[11px] text-muted">win rate</span></Ring>
          <span className="flex flex-col gap-1 text-[12.5px]"><span><b className="tnum text-[18px]">{all.winners}</b> gagnant{all.winners > 1 ? 's' : ''}</span><span className="text-muted">sur {all.tested} produit{all.tested > 1 ? 's' : ''} testé{all.tested > 1 ? 's' : ''}</span>{all.running > 0 && <span className="text-muted">+ {all.running} en cours</span>}
            <span className="text-[11.5px] text-muted">{all.rate === null ? 'Aucun test conclu sur la période.' : all.tested ? `≈ 1 gagnant tous les ${nf(1 / Math.max(all.rate, 0.01), 0)} tests` : ''}</span></span>
        </div>
        <div className="flex flex-col gap-2"><span className="text-[12px] font-semibold text-muted">Par boutique</span>{byS.map((r) => <Bar key={r.k} r={r} label={SMAP[r.k]?.name ?? r.k} />)}{!byS.length && <span className="text-[12.5px] text-muted">Aucun test conclu.</span>}</div>
        <div className="flex flex-col gap-2"><span className="text-[12px] font-semibold text-muted">Par marché</span>{byM.slice(0, detail ? 15 : 6).map((r) => <Bar key={r.k} r={r} label={<span className="flex items-center gap-1.5"><b className="w-6 text-[11px] text-muted">{r.k}</b>{CMAP[r.k].n}</span>} />)}{!detail && byM.length > 6 && <Link to="/tests/winrate" className="text-[12px] font-semibold text-brandink hover:underline">+ {byM.length - 6} marchés</Link>}</div>
      </div>
      {detail && <div className="grid gap-5 border-t border-line pt-4 md:grid-cols-2">
        <div className="flex flex-col gap-2"><span className="text-[12px] font-semibold text-muted">Par niche</span>{byN.map((r) => <Bar key={r.k} r={r} label={r.k} />)}</div>
        <div className="flex flex-col gap-2"><span className="text-[12px] font-semibold text-muted">Par catégorie de prix</span>{(['low', 'middle', 'high'] as const).map((k) => { const r = byT.find((x) => x.k === k); return r ? <Bar key={k} r={r} label={TICKET[k].label} /> : null })}</div>
      </div>}
    </section>
  )
}

// Page « Win rate et analyses »
export function WinRatePage() {
  const { cat } = useCat()
  const { filters } = useApp()
  const tests = cat.tests.filter((t) => (!filters.stores.length || filters.stores.includes(t.store)) && (!filters.markets.length || filters.markets.includes(t.market)) && nicheOk(filters.niches, t.productId))
  const byW = new Map<string, Test[]>()
  tests.forEach((t) => { const d = new Date(t.start); const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; byW.set(k, [...(byW.get(k) ?? []), t]) })
  const months = [...byW.keys()].sort().map((k) => ({ k, r: winRate(cat, byW.get(k)!, () => 'x')[0] }))
  return (
    <>
      <div className="flex flex-col gap-1"><span className="text-[11px] font-bold uppercase tracking-[.08em] text-gold">Produits</span><h1 className="text-[26px] font-bold tracking-tight">Win rate et analyses</h1>
        <p className="text-[13.5px] text-muted">Combien de produits testés deviennent des gagnants, au global, par boutique, par marché, par niche et par catégorie de prix. Un produit validé dans au moins un marché compte comme un gagnant ; les tests encore en cours ne comptent pas.</p></div>
      <WinRatePanel detail />
      <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5 shadow-card">
        <b className="text-[15px]">Mois par mois</b><span className="-mt-2 text-[12.5px] text-muted">tout l’historique · mois de lancement du test</span>
        <div className="flex items-end gap-3 overflow-x-auto pb-1" style={{ height: 190 }}>
          {months.map(({ k, r }) => (
            <div key={k} className="flex w-16 shrink-0 flex-col items-center gap-1">
              <span className="tnum text-[12px] font-bold">{r.rate === null ? '—' : `${nf(r.rate * 100, 0)} %`}</span>
              <span className="flex w-10 flex-col justify-end overflow-hidden rounded-t-md bg-surface2" style={{ height: 110 }}><span className="w-full bg-pos" style={{ height: `${(r.rate ?? 0) * 100}%` }} /></span>
              <span className="tnum text-[11px] text-muted">{r.winners}/{r.tested}</span>
              <span className="text-[11px] font-semibold">{new Date(k + '-01').toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' })}</span>
            </div>
          ))}
        </div>
      </section>
    </>
  )
}
