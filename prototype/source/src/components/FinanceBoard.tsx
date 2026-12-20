import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, ChevronLeft, ChevronRight, TriangleAlert } from 'lucide-react'
import { NOW, useApp, useCat } from '../store'
import { NW, WW, allMoves, balance, courierDue, listingSpan, wDate, wFull, nicheOk } from '../data/lifecycle'
import { cx } from './ui'
import { usePeriodWW } from './period'
import { Donut } from './fun'
import { CMAP } from '../data/mock'
export const PALETTE = ['rgb(var(--c1))', 'rgb(var(--c2))', 'rgb(var(--c3))', 'rgb(var(--warn))', 'rgb(var(--info))', 'rgb(var(--c1) / .5)', 'rgb(var(--c2) / .5)', 'rgb(var(--c3) / .5)']
import { C, HeroKpis, compact, nf } from './viz'

type Fin = { byM: Record<string, number>; revenue: number; orders: number; confirmed: number; delivered: number; dcoh: number; units: number; purchase: number; ship: number; deliv: number; pub: number; pubTest: number; charges: number; missing: number; costs: number; profit: number; margin: number }

// Indicateurs financiers d'une période : compteurs exacts au jour près (ils viennent des commandes), pub au prorata, mouvements au jour près
function useFinCalc() {
  const { cat, ix } = useCat()
  const { filters } = useApp()
  return useMemo(() => {
    const accM = Object.fromEntries(cat.accounts.map((a) => [a.id, a.market]))
    const okM = (m: string) => !filters.markets.length || filters.markets.includes(m)
    const ls = cat.listings.filter((l) => l.status !== 'test' && okM(l.market) && (!filters.stores.length || filters.stores.includes(l.store)) && nicheOk(filters.niches, l.productId))
    // une charge générale ne se rattache pas à une niche : avec un filtre de niche, on ne la déduit pas
    const mv = filters.niches.length ? [] : allMoves(cat).filter((m) => okM(accM[m.account]))
    return (ww: WW[], from: number, to: number): Fin => {
      const byM: Record<string, number> = {}
      const t = { revenue: 0, orders: 0, confirmed: 0, delivered: 0, dcoh: 0, units: 0, purchase: 0, ship: 0, deliv: 0, pub: 0, missing: 0 }
      ww.forEach((x) => ls.forEach((l) => { const e = listingSpan(cat, ix, l, x); if (!e) return
        byM[l.market] = (byM[l.market] ?? 0) + e.revenue; t.revenue += e.revenue; t.orders += e.orders; t.confirmed += e.confirmed; t.delivered += e.delivered; t.dcoh += e.dcoh; t.units += e.units; t.purchase += e.purchase; t.ship += e.ship
        t.deliv += e.delivery + e.returns + e.cod; t.pub += e.spend; if (e.active && !e.complete) t.missing++ }))
      const inR = mv.filter((m) => m.at >= from && m.at <= to)
      const pubTest = -inR.filter((m) => m.kind === 'pub_test').reduce((s2, m) => s2 + m.amount, 0) || 0
      const charges = -inR.filter((m) => m.kind === 'autre' && m.amount < 0).reduce((s2, m) => s2 + m.amount, 0) || 0
      const costs = t.purchase + t.ship + t.deliv + t.pub + pubTest + charges, profit = t.revenue - costs
      return { ...t, byM, pubTest, charges, costs, profit, margin: t.revenue ? (profit / t.revenue) * 100 : 0 }
    }
  }, [cat, ix, filters])
}
// Une ligne par semaine (mercredi → mardi), pour les courbes
export function useWeekFin() {
  const { ix } = useCat()
  const calc = useFinCalc()
  return useMemo(() => ix.W.map((w, i) => { const end = i < NW - 1 ? ix.W[i + 1] : NOW; return calc([{ w, i, f: 1, from: w, to: end - 1 }], w, end - 1) }), [calc, ix])
}
export function useFinOf() { return useFinCalc() }

export function FinanceBoard() {
  const { cat, ix } = useCat()
  const { filters } = useApp()
  const fin = useWeekFin()
  const finOf = useFinOf()
  const P = usePeriodWW()
  const f = finOf(P.ww, P.from, P.to), p = P.prev.ww.length ? finOf(P.prev.ww, P.prev.from, P.prev.to) : null
  const lastI = P.ww.length ? P.ww[P.ww.length - 1].i : NW - 1
  const hist = fin.slice(Math.max(0, lastI - 7), lastI + 1)
  const dl = (a: number, b?: number) => (p && b ? ((a - b) / Math.abs(b)) * 100 : null)
  const okM = (m: string) => !filters.markets.length || filters.markets.includes(m)
  const cash = cat.accounts.filter((a) => okM(a.market)).reduce((s, a) => s + balance(cat, a.id, NOW), 0)
  const cod = Object.entries(courierDue(cat, NOW)).filter(([m]) => okM(m)).reduce((s, [, x]) => s + Math.max(0, x.due), 0)
  const parts = [
    { l: 'Achat du stock vendu', v: f.purchase, c: C.c1 }, { l: 'Transit', v: f.ship, c: 'rgb(var(--c1) / .55)' }, { l: 'Livraison, retours, commission', v: f.deliv, c: 'rgb(var(--muted) / .55)' },
    { l: 'Pub produits', v: f.pub, c: C.c3 }, { l: 'Pub testing', v: f.pubTest, c: 'rgb(var(--c3) / .55)' }, { l: 'Charges', v: f.charges, c: 'rgb(var(--warn))' }, { l: 'Bénéfice', v: Math.max(0, f.profit), c: C.c2 },
  ]
  const tot = Math.max(f.revenue, f.costs) || 1
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 shadow-card">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex flex-col"><b className="text-[17px]">Santé financière</b><span className="text-[12.5px] text-muted">{P.label} · {P.range} · une commande compte dans la semaine de sa livraison · FCFA{filters.niches.length ? ' · filtre de niche : charges générales et pub des tests non déduites' : ''}</span></span>
        <span className="ml-auto" />
        <Link to="/finances" className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-brandink hover:underline">Finances<ArrowUpRight size={13} /></Link>
      </div>
      <HeroKpis vs={p ? P.vs : undefined} items={[
        { label: 'CA livré', info: 'Commandes livrées de la semaine (montant encaissé par les livreurs, y compris les unités en plus).', v: compact(f.revenue), u: 'FCFA', spark: hist.map((x) => x.revenue), delta: dl(f.revenue, p?.revenue) },
        { label: 'Coûts totaux', info: 'Achat et transit des unités vendues + livraison, retours et commission + pub produits + pub testing + charges de la semaine (créas, apps, salaires, frais).', v: compact(f.costs), u: 'FCFA', spark: hist.map((x) => x.costs), delta: dl(f.costs, p?.costs), invert: true },
        { label: 'Bénéfice opérationnel', info: 'CA livré − coûts totaux. Estimé : l’achat et le transit sont comptés au coût des unités vendues (vue à l’unité), pas au moment où le stock est payé.', v: compact(f.profit), u: 'FCFA', spark: hist.map((x) => x.profit), sparkColor: f.profit < 0 ? C.neg : C.c2, delta: dl(f.profit, p?.profit) },
        { label: 'Marge opérationnelle', info: 'Bénéfice opérationnel ÷ CA livré.', v: nf(f.margin, 1), u: '%', spark: hist.map((x) => x.margin), delta: p ? f.margin - p.margin : null, unit: 'pt' },
      ]} />
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-line sm:grid-cols-4 xl:grid-cols-8">
        {([
          ['Dépenses pub', `${compact(f.pub + f.pubTest)} F`, `dont tests ${compact(f.pubTest)}`, '/saisie'],
          ['Charges', `${compact(f.charges)} F`, 'créas, apps, salaires, frais', '/saisie/frais'],
          ['Commandes livrées', nf(f.delivered), `${nf(f.orders)} reçues`, '/livraisons'],
          ['Unités livrées', nf(f.units), `${nf(f.delivered ? f.units / f.delivered : 0, 2)} par commande`, '/produits'],
          ['CPA réel', `${nf(f.delivered ? f.pub / f.delivered : 0)} F`, 'pub ÷ commande livrée', '/pub'],
          ['Taux de livraison', `${nf(f.confirmed ? (f.dcoh / f.confirmed) * 100 : 0, 0)} %`, 'livrées ÷ confirmées', '/livraisons'],
          ['Trésorerie disponible', `${compact(cash)} F`, 'sur les comptes, aujourd’hui', '/finances'],
          ['COD à encaisser', `${compact(cod)} F`, 'chez les agences', '/saisie/reversements'],
        ] as const).map(([l, v, s, to]) => (
          <Link key={l} to={to} className="flex flex-col gap-0.5 bg-surface px-3.5 py-3 transition hover:bg-surface2">
            <span className="text-[11.5px] text-muted">{l}</span><b className="tnum text-[16px]">{v}</b><span className="truncate text-[11px] text-muted">{s}</span>
          </Link>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-2 rounded-xl border border-line p-4"><b className="text-[13.5px]">Où part le CA livré</b><span className="-mt-1.5 text-[12px] text-muted">coûts et bénéfice de la période</span>
          <Donut data={parts.map((x) => ({ label: x.l, v: x.v, color: x.c }))} center={`${compact(f.revenue)} F`} centerSub="CA livré" /></div>
        <div className="flex flex-col gap-2 rounded-xl border border-line p-4"><b className="text-[13.5px]">D’où vient le CA livré</b><span className="-mt-1.5 text-[12px] text-muted">par pays</span>
          <Donut data={Object.entries(f.byM).sort((a, b) => b[1] - a[1]).map(([m, v], i, arr) => ({ label: CMAP[m].n, v, color: PALETTE[i % PALETTE.length], to: m })).slice(0, 7).concat(Object.entries(f.byM).length > 7 ? [{ label: 'Autres pays', v: Object.entries(f.byM).sort((a, b) => b[1] - a[1]).slice(7).reduce((s2, [, v]) => s2 + v, 0), color: 'rgb(var(--muted) / .45)', to: '' }] : [])} center={`${Object.keys(f.byM).length} pays`} centerSub="survole une part" /></div>
      </div>
      {(f.missing > 0 || f.profit < 0) && <p className={cx('flex items-center gap-2 rounded-lg p-2.5 text-[12.5px]', f.profit < 0 ? 'bg-neg/10 text-neg' : 'bg-warn/10 text-warn')}><TriangleAlert size={15} />{f.missing > 0 ? <>Pub pas encore saisie sur {f.missing} ligne{f.missing > 1 ? 's' : ''} produit × pays × semaine : le bénéfice est surestimé. <Link to="/saisie" className="font-semibold underline">Saisir la pub</Link></> : 'La période est en perte : regarde la pub et les charges.'}</p>}
    </section>
  )
}
