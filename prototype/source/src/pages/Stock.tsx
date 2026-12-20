import { Fragment, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronRight, Truck } from 'lucide-react'
import { useApp, useCat } from '../store'
import { CMAP } from '../data/mock'
import { DS, DState, key, nicheOk } from '../data/lifecycle'
import { Button, CountryTag, PageHeader, Seg, cx } from '../components/ui'
import { C, HeroKpis, Legend, Panel, TH, compact, nf } from '../components/viz'
import { MChip, NewShipment, Thumb } from '../components/catalog'
import { CAT10, StackSilo } from '../components/fun'
import { PALETTE } from '../components/FinanceBoard'
import { useNavigate } from 'react-router-dom'

type Pair = { pid: string; m: string; units: number; unit: number; value: number; sale: number; avg: number; cover: number | null; transitU: number; transitV: number; transportDue: number; s: DState; real: boolean }
type SortK = 'value' | 'units' | 'transitV' | 'cover' | 'sale'

export default function Stock() {
  const { cat, ix } = useCat()
  const { filters } = useApp()
  const [by, setBy] = useState<'product' | 'market'>('product')
  const [sort, setSort] = useState<SortK>('value')
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [ship, setShip] = useState<{ pid?: string; m?: string } | null>(null)
  const nav = useNavigate()
  const [mode, setMode] = useState<'value' | 'units'>('value')

  const pairs = useMemo(() => {
    const seen = new Map<string, Pair>()
    cat.listings.filter((l) => l.status !== 'test' && (!filters.stores.length || filters.stores.includes(l.store)) && (!filters.markets.length || filters.markets.includes(l.market)) && nicheOk(filters.niches, l.productId)).forEach((l) => {
      const k = key(l.productId, l.market); if (seen.has(k)) return
      const units = Math.max(0, cat.stock[k] ?? 0), u = ix.unit(l.productId, l.market), avg = ix.avg3(k), pend = ix.pending(k)
      seen.set(k, { pid: l.productId, m: l.market, units, unit: u.purchase + u.ship, value: units * (u.purchase + u.ship), sale: units * l.price, avg, cover: avg > 0 ? units / avg : null,
        transitU: pend.reduce((s, x) => s + x.units, 0), transitV: pend.reduce((s, x) => s + x.units * x.unitPrice, 0), transportDue: pend.reduce((s, x) => s + x.estCost, 0), s: ix.state(l.productId, l.market), real: u.real })
    })
    return [...seen.values()].filter((p) => p.units > 0 || p.transitU > 0 || p.s === 'rupture' || p.s === 'a_commander')
  }, [cat, ix, filters])

  const T = pairs.reduce((s, p) => ({ value: s.value + p.value, units: s.units + p.units, sale: s.sale + p.sale, transitV: s.transitV + p.transitV, transitU: s.transitU + p.transitU, due: s.due + p.transportDue, avg: s.avg + p.avg }), { value: 0, units: 0, sale: 0, transitV: 0, transitU: 0, due: 0, avg: 0 })
  const groups = useMemo(() => {
    const g = new Map<string, Pair[]>()
    pairs.forEach((p) => { const k = by === 'product' ? p.pid : p.m; g.set(k, [...(g.get(k) ?? []), p]) })
    const agg = (ps: Pair[]) => { const units = ps.reduce((s, p) => s + p.units, 0), avg = ps.reduce((s, p) => s + p.avg, 0)
      return { units, value: ps.reduce((s, p) => s + p.value, 0), sale: ps.reduce((s, p) => s + p.sale, 0), avg, cover: avg > 0 ? units / avg : null, transitU: ps.reduce((s, p) => s + p.transitU, 0), transitV: ps.reduce((s, p) => s + p.transitV, 0) } }
    const sv = (x: any) => sort === 'cover' ? -(x.cover ?? 999) : x[sort]
    return [...g.entries()].map(([k, ps]) => ({ k, ps: [...ps].sort((a, b) => sv(b) - sv(a)), a: agg(ps) })).sort((a, b) => sv(b.a) - sv(a.a))
  }, [pairs, by, sort])
  const byMarket = useMemo(() => { const g = new Map<string, { v: number; t: number }>(); pairs.forEach((p) => { const x = g.get(p.m) ?? { v: 0, t: 0 }; x.v += p.value; x.t += p.transitV; g.set(p.m, x) }); return [...g.entries()].sort((a, b) => b[1].v + b[1].t - a[1].v - a[1].t) }, [pairs])
  const maxM = Math.max(1, ...byMarket.map(([, x]) => x.v + x.t))
  const ruptures = pairs.filter((p) => p.s === 'rupture').length, reco = pairs.filter((p) => p.s === 'recommander').length
  const COLS = 'minmax(230px,1.7fr) .6fr .8fr .9fr .9fr .7fr .8fr minmax(120px,1fr) minmax(130px,1fr) 40px'
  const H = ({ k, children }: { k: SortK; children: React.ReactNode }) => <TH right sort active={sort === k} onClick={() => setSort(k)}>{children}</TH>
  const coverCell = (c: number | null, s: DState) => <span className={cx('tnum text-right', s === 'recommander' && 'font-semibold text-warn', s === 'rupture' && 'font-semibold text-neg')}>{s === 'rupture' && (c ?? 0) < 0.05 ? 'rupture' : c === null ? '—' : `${nf(c, 1)} sem.`}</span>

  return (
    <>
      <PageHeader title="Stock" sub="Où l’argent est immobilisé : combien d’unités dorment chez les livreurs de chaque pays, ce qu’elles ont coûté, ce qu’elles rapporteront à la vente, et ce qui est encore en route."
        right={<><Seg value={by} onChange={setBy} items={[['product', 'Par produit'], ['market', 'Par pays']]} /><Button variant="primary" onClick={() => setShip({})}><Truck size={15} />Créer une expédition</Button></>} />
      <HeroKpis items={[
        { label: 'Valeur du stock', info: 'Unités en stock × coût de revient (achat + transport par unité, tiré des expéditions reçues).', v: compact(T.value), u: 'FCFA', sub: `${nf(T.units)} unités · ${new Set(pairs.filter((p) => p.units > 0).map((p) => p.m)).size} pays` },
        { label: 'En transit', info: 'Stock déjà payé au fournisseur, pas encore arrivé. Le transport sera payé à la réception.', v: compact(T.transitV), u: 'FCFA', sub: `${nf(T.transitU)} unités · transport à prévoir ≈ ${compact(T.due)} F` },
        { label: 'Valeur à la vente', info: 'Ce que le stock rapporterait s’il était entièrement vendu et livré, au prix actuel.', v: compact(T.sale), u: 'FCFA', sub: `soit ${nf(T.value ? T.sale / T.value : 0, 1)} × son coût` },
        { label: 'Couverture moyenne', info: 'Stock ÷ ventes moyennes des 3 dernières semaines.', v: nf(T.avg ? T.units / T.avg : 0, 1), u: 'sem.', sub: `${ruptures} rupture${ruptures > 1 ? 's' : ''} · ${reco} à recommander` },
      ]} />

      <Panel title="De quoi est fait le stock" sub={mode === 'value' ? 'valeur au coût de revient · FCFA' : 'unités en stock'} right={<Seg value={mode} onChange={setMode} items={[['value', 'En valeur'], ['units', 'En unités']]} />}
        foot="Chaque étage du silo est un produit (à gauche) ou un pays (à droite), du plus gros en bas au plus petit en haut. Survole un étage pour le détail ; clique un produit pour ouvrir sa carte. Le stock en transit n’est pas compté ici (il est dans la carte « En transit » au-dessus).">
        <div className="grid gap-8 xl:grid-cols-2">
          {([['Par produit', (x: Pair) => x.pid, (k: string) => ix.pmap[k].name, (k: string) => () => nav(`/produits/${k}`)], ['Par pays', (x: Pair) => x.m, (k: string) => CMAP[k].n, () => undefined]] as const).map(([t, kf, nm, click]) => {
            const g = new Map<string, { v: number; u: number; n: number }>()
            pairs.forEach((x) => { const k = kf(x); const o = g.get(k) ?? { v: 0, u: 0, n: 0 }; o.v += x.value; o.u += x.units; if (x.units > 0) o.n++; g.set(k, o) })
            const rows = [...g.entries()].map(([k, o]) => ({ k, ...o, val: mode === 'value' ? o.v : o.u })).filter((r) => r.val > 0).sort((a, b) => b.val - a.val)
            const top = rows.slice(0, 9), rest = rows.slice(9)
            const layers = [...top.map((r, i) => ({ label: nm(r.k), v: r.val, color: CAT10[i], sub: `${nf(r.u)} u. · ${compact(r.v)} F${t === 'Par produit' ? ` · ${r.n} pays` : ` · ${r.n} produits`}`, onClick: click(r.k) as any })),
              ...(rest.length ? [{ label: `${rest.length} autres`, v: rest.reduce((s2, r) => s2 + r.val, 0), color: CAT10[9], sub: rest.map((r) => nm(r.k)).join(', ') }] : [])]
            return <div key={t} className="flex flex-col gap-2"><b className="text-[13.5px]">{t}</b><StackSilo layers={layers} title={mode === 'value' ? 'valeur du stock' : 'unités en stock'} fmt={mode === 'value' ? (v) => `${compact(v)} F` : (v) => `${nf(v)} u.`} /></div>
          })}
        </div>
      </Panel>

      <div className="flex flex-col gap-5">
        <Panel title="Argent immobilisé par pays" sub="FCFA">
          <Legend items={[{ label: 'En stock', color: C.c1, kind: 'square' }, { label: 'En transit', kind: 'hatch' }]} />
          <div className="grid gap-x-8 gap-y-2.5 md:grid-cols-2 xl:grid-cols-3">
            {byMarket.map(([m, x]) => (
              <div key={m} className="flex items-center gap-2.5 text-[12.5px]">
                <span className="w-9"><CountryTag c={m} /></span>
                <span className="flex h-4 flex-1 overflow-hidden rounded bg-surface2">
                  <span className="h-full bg-c1" style={{ width: `${(x.v / maxM) * 100}%` }} />
                  {x.t > 0 && <span className="h-full" style={{ width: `${(x.t / maxM) * 100}%`, background: `repeating-linear-gradient(45deg, rgb(var(--c1)) 0 3px, rgb(var(--c1) / .3) 3px 6px)` }} />}
                </span>
                <span className="tnum w-16 text-right font-semibold">{compact(x.v + x.t)}</span>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title={by === 'product' ? 'Stock par produit' : 'Stock par pays'} sub="clique une ligne pour le détail · clique un titre de colonne pour trier"
          foot="Coût de revient = (achat + transport) ÷ unités vendables reçues. Tant qu’aucune expédition n’est reçue, ce sont les estimations du test (en italique). Le stock d’un pays est partagé entre les boutiques qui y vendent le produit.">
          <div className="-mx-2 overflow-x-auto"><div className="min-w-[1080px] px-2">
            <div className="grid items-center gap-3 border-b border-line pb-2.5" style={{ gridTemplateColumns: COLS }}>
              <TH>{by === 'product' ? 'Produit' : 'Pays'}</TH><H k="units">Unités</H><TH right>Revient / u.</TH><H k="value">Valeur (coût)</H><H k="sale">Valeur vente</H><TH right>Ventes / sem.</TH><H k="cover">Couverture</H><H k="transitV">En transit</H><TH>Statut</TH><span />
            </div>
            {groups.map(({ k, ps, a }) => { const isOpen = open[k]; const p = by === 'product' ? ix.pmap[k] : null
              return (
                <Fragment key={k}>
                  <div onClick={() => setOpen({ ...open, [k]: !isOpen })} className="grid cursor-pointer items-center gap-3 border-b border-line py-2.5 text-[13px] hover:bg-surface2/60" style={{ gridTemplateColumns: COLS }}>
                    <span className="flex min-w-0 items-center gap-2.5">{isOpen ? <ChevronDown size={15} className="shrink-0 text-muted" /> : <ChevronRight size={15} className="shrink-0 text-muted" />}
                      {p ? <><Thumb p={p} size={30} /><span className="flex min-w-0 flex-col"><b className="truncate">{p.name}</b><span className="text-[11.5px] text-muted">{ps.length} pays</span></span></> : <><CountryTag c={k} /><span className="flex min-w-0 flex-col"><b className="truncate">{CMAP[k].n}</b><span className="text-[11.5px] text-muted">{ps.length} produits</span></span></>}</span>
                    <span className="tnum text-right font-semibold">{nf(a.units)}</span>
                    <span className="tnum text-right text-muted">{a.units ? nf(a.value / a.units) : '—'}</span>
                    <span className="tnum text-right font-semibold">{nf(a.value)}</span>
                    <span className="tnum text-right">{nf(a.sale)}</span>
                    <span className="tnum text-right">{nf(a.avg, 1)}</span>
                    {coverCell(a.cover, ps.some((x) => x.s === 'rupture') ? 'rupture' : ps.some((x) => x.s === 'recommander') ? 'recommander' : 'vente')}
                    <span className="tnum text-right">{a.transitU ? <>{nf(a.transitV)}<span className="block text-[11px] text-muted">{nf(a.transitU)} u.</span></> : '—'}</span>
                    <span className="flex flex-wrap gap-1">{ps.slice(0, 6).map((x) => <MChip key={x.pid + x.m} m={by === 'product' ? x.m : ix.pmap[x.pid].name.slice(0, 2).toUpperCase()} s={x.s} title={`${ix.pmap[x.pid].name} · ${CMAP[x.m].n} · ${DS[x.s].label}`} />)}{ps.length > 6 && <span className="text-[11px] text-muted">+{ps.length - 6}</span>}</span>
                    <span />
                  </div>
                  {isOpen && ps.map((x) => (
                    <div key={x.pid + x.m} className="grid items-center gap-3 border-b border-line bg-surface2/40 py-2 text-[12.5px]" style={{ gridTemplateColumns: COLS }}>
                      <span className="flex min-w-0 items-center gap-2 pl-7">{by === 'product' ? <><CountryTag c={x.m} /><span className="truncate">{CMAP[x.m].n}</span></> : <><Thumb p={ix.pmap[x.pid]} size={22} /><Link to={`/produits/${x.pid}`} className="truncate hover:underline" onClick={(e) => e.stopPropagation()}>{ix.pmap[x.pid].name}</Link></>}</span>
                      <span className="tnum text-right">{nf(x.units)}</span>
                      <span className={cx('tnum text-right text-muted', !x.real && 'italic')}>{nf(x.unit)}</span>
                      <span className="tnum text-right">{nf(x.value)}</span>
                      <span className="tnum text-right">{nf(x.sale)}</span>
                      <span className="tnum text-right">{nf(x.avg, 1)}</span>
                      {coverCell(x.cover, x.s)}
                      <span className="tnum text-right">{x.transitU ? <>{nf(x.transitV)}<span className="block text-[11px] text-muted">{nf(x.transitU)} u.</span></> : '—'}</span>
                      <span><span className={cx('rounded-md px-2 py-[3px] text-[11.5px] font-semibold', DS[x.s].cls)}>{DS[x.s].label}</span></span>
                      <span className="flex justify-end">{(x.s === 'recommander' || x.s === 'rupture' || x.s === 'a_commander') && !x.transitU && <button aria-label="Créer une expédition" title="Créer une expédition" onClick={() => setShip({ pid: x.pid, m: x.m })} className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-ink"><Truck size={15} /></button>}</span>
                    </div>
                  ))}
                </Fragment>
              ) })}
            <div className="grid items-center gap-3 pt-2.5 text-[13px] font-bold" style={{ gridTemplateColumns: COLS }}>
              <span>Total</span><span className="tnum text-right">{nf(T.units)}</span><span /><span className="tnum text-right">{nf(T.value)}</span><span className="tnum text-right">{nf(T.sale)}</span><span className="tnum text-right">{nf(T.avg, 1)}</span><span /><span className="tnum text-right">{nf(T.transitV)}</span><span /><span />
            </div>
          </div></div>
        </Panel>
      </div>
      {ship && <NewShipment open pid={ship.pid} market={ship.m} onClose={() => setShip(null)} />}
    </>
  )
}
