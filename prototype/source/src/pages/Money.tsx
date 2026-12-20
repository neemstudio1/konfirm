import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowDownLeft, ArrowUpRight, Landmark, Minus, Plus, Smartphone, Trash2 } from 'lucide-react'
import { NOW, useApp, useCat } from '../store'
import { CMAP, SMAP } from '../data/mock'
import { listingSpan, WW, IN_CATS, Listing, Move, MoveKind, NW, OUT_CATS, allMoves, catOf, listingWeek, marginOf, moneyMap, weekStart, wDate, wFull, wLabel, nicheOk } from '../data/lifecycle'
import { Button, CountryTag, PageHeader, Seg, Select, cx } from '../components/ui'
import { NewMove } from '../components/NewMove'
import { usePeriodWW } from '../components/period'
import { Donut, ThemeCard } from '../components/fun'
import { PALETTE } from '../components/FinanceBoard'
import { BarsChart, C, HeroKpis, Legend, Panel, Spark, TH, TargetBar, Waterfall, compact, nf } from '../components/viz'
import { Thumb } from '../components/catalog'

type Per = '4' | '12'
const usePeriod = () => { const [p, setP] = useState<Per>('4'); return { p, setP, n: p === '4' ? 4 : NW - 1 } }
const PerSeg = ({ p, setP }: { p: Per; setP: (v: Per) => void }) => <Seg value={p} onChange={setP} items={[['4', '4 semaines'], ['12', '11 semaines']]} />

// Rentabilité calculée sur les ventes (coût des unités vendues), regroupée à la demande
function useEcon(ww: WW[], by: (l: Listing) => string) {
  const { cat, ix } = useCat()
  const { filters } = useApp()
  return useMemo(() => {
    const g = new Map<string, { confirmed: number; dcoh: number; revenue: number; delivered: number; units: number; orders: number; purchase: number; ship: number; delivery: number; returns: number; cod: number; spend: number }>()
    cat.listings.filter((l) => l.status !== 'test' && (!filters.stores.length || filters.stores.includes(l.store)) && (!filters.markets.length || filters.markets.includes(l.market)) && nicheOk(filters.niches, l.productId)).forEach((l) => {
      ww.forEach((x) => {
        const e = listingSpan(cat, ix, l, x); if (!e) return
        const k = by(l); const t = g.get(k) ?? { confirmed: 0, dcoh: 0, revenue: 0, delivered: 0, units: 0, orders: 0, purchase: 0, ship: 0, delivery: 0, returns: 0, cod: 0, spend: 0 }
        ;(Object.keys(t) as (keyof typeof t)[]).forEach((k2) => { t[k2] += e[k2] as number })
        g.set(k, t)
      })
    })
    return g
  }, [cat, ix, ww, filters])
}
const tot = (g: Map<string, any>) => [...g.values()].reduce((s, x) => { Object.keys(x).forEach((k) => (s[k] = (s[k] ?? 0) + x[k])); return s }, {} as Record<string, number>)

function useMoves() {
  const { cat } = useCat()
  const { filters } = useApp()
  const accs = cat.accounts.filter((a) => !filters.markets.length || filters.markets.includes(a.market))
  const ids = new Set(accs.map((a) => a.id))
  const moves = useMemo(() => allMoves(cat).filter((m) => ids.has(m.account)).sort((a, b) => b.at - a.at), [cat, filters])
  return { accs, moves }
}
const sumBy = (ms: Move[], a: number, b: number, pred: (m: Move) => boolean) => ms.filter((m) => m.at >= a && m.at < b && pred(m)).reduce((s, m) => s + m.amount, 0)

// ------------------------------------------------------------------ Vue d'ensemble
export function FinanceOverview() {
  const { cat, ix, fee } = useCat()
  const nav = useNavigate()
  const P = usePeriodWW()
  const [add, setAdd] = useState<'in' | 'out' | null>(null)
  const { accs, moves } = useMoves()
  const from = P.from, to = P.to + 1, pFrom = P.prev.from
  const ext = (m: Move) => m.kind !== 'virement'
  const inCur = sumBy(moves, from, to, (m) => ext(m) && m.amount > 0), inPrev = sumBy(moves, pFrom, from, (m) => ext(m) && m.amount > 0)
  const outCur = -sumBy(moves, from, to, (m) => ext(m) && m.amount < 0), outPrev = -sumBy(moves, pFrom, from, (m) => ext(m) && m.amount < 0)
  const stockCur = -sumBy(moves, from, to, (m) => m.kind === 'achat' || m.kind === 'expedition')
  const mm = moneyMap(cat, ix, NOW, fee)
  const ends = ix.W.map((w, i) => (i < NW - 1 ? ix.W[i + 1] : NOW + 1) - 1)
  const bal = (id: string, until = Infinity) => (cat.accounts.find((a) => a.id === id)?.opening ?? 0) + moves.filter((m) => m.account === id && m.at <= until).reduce((s, m) => s + m.amount, 0)
  const dl = (a: number, b: number) => (b ? ((a - b) / Math.abs(b)) * 100 : null)
  const wi0 = Math.min(...P.ww.map((x) => x.i), NW - 1), wi1 = Math.max(...P.ww.map((x) => x.i), 0)
  const weekly = ix.W.map((w, i) => { const b = i < NW - 1 ? ix.W[i + 1] : Infinity; return { label: wLabel(w), entrees: sumBy(moves, w, b, (m) => ext(m) && m.amount > 0), sorties: -sumBy(moves, w, b, (m) => ext(m) && m.amount < 0) } }).slice(Math.max(0, Math.min(wi0, wi1 - 7)), wi1 + 1)
  const cats = OUT_CATS.map((c) => ({ c, v: -sumBy(moves, from, to, (m) => m.amount < 0 && catOf(m) === c) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v)
  const segs = [
    { k: 'cash', l: 'Sur les comptes', v: mm.cash, color: C.c2, d: 'Mobile Money et banques, disponible tout de suite.', to: '/finances/mouvements' },
    { k: 'couriers', l: 'Chez les agences', v: mm.couriers, color: C.c3, d: 'Colis livrés et encaissés, pas encore reversés.', to: '/saisie/reversements' },
    { k: 'stock', l: 'En stock', v: mm.stock, color: C.c1, d: `${nf(mm.stockUnits)} unités dans les entrepôts des agences, au coût de revient.`, to: '/stock' },
    { k: 'transit', l: 'En transit', v: mm.transit, color: 'rgb(var(--info))', hatch: true, d: 'Stock payé au fournisseur, en route (bateau ou avion).', to: '/expeditions' },
  ]
  return (
    <>
      <PageHeader title="Finances" sub="La vue globale, en argent réel : où il se trouve, ce qui entre, ce qui sort. Chaque mouvement touche le compte d’un pays. L’achat de stock sort à la création de l’expédition, le transit à la réception, la pub avec la saisie de la semaine, l’argent des colis livrés avec les reversements des livreurs."
        right={<><span className="text-[12.5px] text-muted">{P.label} · {P.range}</span><Button onClick={() => setAdd('in')}><Plus size={15} />Entrée</Button><Button variant="primary" onClick={() => setAdd('out')}><Minus size={15} />Sortie</Button></>} />
      <HeroKpis vs={P.vs} items={[
        { label: 'Argent de l’activité', info: 'Comptes + chez les livreurs + stock (au coût) + en transit. Tout ce que l’activité possède, où qu’il soit.', v: compact(mm.total), u: 'FCFA', sub: `dont ${compact(mm.cash)} disponible sur les comptes` },
        { label: 'Entrées', info: 'Argent encaissé par les livreurs et reversé, apports. Hors virements entre tes comptes.', v: compact(inCur), u: 'FCFA', delta: dl(inCur, inPrev) },
        { label: 'Sorties', info: 'Tout ce qui est sorti des comptes : achat de stock (à la commande), transit (à la réception), livraison, pub, créas, frais. Hors virements entre tes comptes.', v: compact(outCur), u: 'FCFA', delta: dl(outCur, outPrev), invert: true, sub: `dont ${compact(stockCur)} d’achat de stock et de transit` },
        { label: 'Résultat de trésorerie', info: 'Entrées − sorties de la période. C’est le chiffre global : l’achat et le transit y sont comptés une seule fois, quand ils sont payés. Les cartes produits ne les redéduisent pas.', v: compact(inCur - outCur), u: 'FCFA', delta: dl(inCur - outCur, inPrev - outPrev), sub: stockCur > 0 ? `${compact(stockCur)} sont devenus du stock, pas une perte` : undefined },
      ]} />

      <Panel title="Où est l’argent en ce moment" sub={`${compact(mm.total)} FCFA au total · le dessin le plus rempli est la plus grosse part`}
        foot={`Le transport des expéditions en route sera payé à leur arrivée : environ ${nf(mm.transportDue)} F à prévoir. Montants en équivalent FCFA.`}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {segs.map((x) => { const mx = Math.max(...segs.map((y) => y.v)) || 1
            return <ThemeCard key={x.k} kind={({ cash: 'bank', couriers: 'courier', stock: 'boxes', transit: 'plane' } as const)[x.k as 'cash']} title={x.l} level={Math.max(0.08, x.v / mx)} color={x.color} value={`${compact(x.v)} F`} valueSub={`${nf((x.v / mm.total) * 100, 0)} % de l’argent de l’activité`} sub={x.d} onClick={() => nav(x.to)} /> })}
        </div>
      </Panel>

      <div className="grid items-stretch gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel title="Entrées et sorties par semaine" sub="FCFA · hors virements entre tes comptes">
          <Legend items={[{ label: 'Entrées', color: C.c2, kind: 'square' }, { label: 'Sorties', color: C.c3, kind: 'square' }, { label: 'Semaine en cours', kind: 'hatch' }]} />
          <BarsChart height={240} data={weekly} series={[{ key: 'entrees', name: 'Entrées', color: C.c2 }, { key: 'sorties', name: 'Sorties', color: C.c3 }]} yFmt={compact} tipFmt={(v) => `${nf(v)} F`} gap={weekly.length >= 2 && wi1 === NW - 1 ? [weekly[weekly.length - 2].label, weekly[weekly.length - 1].label] : undefined} />
        </Panel>
        <Panel title="Où part l’argent" sub={`sorties des ${P.label.toLowerCase()}`} foot={<>Clique une ligne pour voir le détail. Rien ne vient de Facebook : la pub evergreen vient de ta <Link to="/saisie" className="font-semibold text-brandink hover:underline">saisie de la semaine</Link>, la pub testing de la mise à jour des tests. L’achat et le transit viennent des expéditions, la livraison des reversements des livreurs. <Link to="/finances/regles" className="font-semibold text-brandink hover:underline">Comment l’argent bouge</Link></>}>
          <Donut data={cats.map(({ c, v }, i) => ({ label: c, v, color: PALETTE[i % PALETTE.length] }))} center={`${compact(outCur)} F`} centerSub="sorties" stacked onPick={(x) => nav(`/finances/mouvements?cat=${encodeURIComponent(x.label)}`)} />
        </Panel>
      </div>

      <Panel title="Comptes" sub={`${accs.length} comptes · ${new Set(accs.map((a) => a.market)).size} pays`} right={<Link to="/finances/mouvements" className="text-[12.5px] font-semibold text-brandink hover:underline">Toutes les entrées et sorties</Link>}>
        <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
          {accs.sort((a, b) => CMAP[b.market].weight - CMAP[a.market].weight).map((a) => { const b = bal(a.id); const I = a.kind === 'mobile' ? Smartphone : Landmark
            return (
              <Link key={a.id} to={`/finances/mouvements?account=${a.id}`} className="flex items-center gap-3 rounded-xl border border-line p-3 transition hover:border-brand">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface2 text-muted"><I size={15} /></span>
                <span className="flex min-w-0 flex-1 flex-col"><span className="flex items-center gap-1.5"><CountryTag c={a.market} /><b className="truncate text-[12.5px]">{a.name}</b></span><span className={cx('tnum text-[17px] font-bold', b < 0 && 'text-neg')}>{compact(b)} <span className="text-[11px] font-semibold text-muted">F</span></span></span>
                <Spark data={ends.map((e) => bal(a.id, e))} w={64} h={24} color={C.c1} />
              </Link>
            ) })}
        </div>
      </Panel>
      {add && <NewMove dir={add} onClose={() => setAdd(null)} />}
    </>
  )
}

// ------------------------------------------------------------------ Rentabilité par produit (vue à l'unité)
export function Profitability() {
  const { cat, ix } = useCat()
  const { filters } = useApp()
  const P = usePeriodWW()
  const [by, setBy] = useState<'market' | 'product' | 'niche' | 'store'>('product')
  const keyOf = (l: Listing) => by === 'market' ? l.market : by === 'product' ? l.productId : by === 'store' ? l.store : String(ix.pmap[l.productId].niche)
  const g = useEcon(P.ww, keyOf)
  const t = tot(g) as any
  const margin = (t.revenue ?? 0) ? marginOf(t) : 0
  const rows = [...g.entries()].map(([k, x]) => { const m = marginOf(x); return { k, x, m, profit: m - x.spend, cpa: x.delivered ? x.spend / x.delivered : 0, seuil: x.delivered ? m / x.delivered : 0 } }).sort((a, b) => b.profit - a.profit)
  const name = (k: string) => by === 'market' ? CMAP[k].n : by === 'product' ? ix.pmap[k].name : by === 'store' ? SMAP[k].name : k
  // Carte verte / rouge : produits × semaines
  const heat = useMemo(() => {
    const ls = cat.listings.filter((l) => l.status !== 'test' && (!filters.stores.length || filters.stores.includes(l.store)) && (!filters.markets.length || filters.markets.includes(l.market)) && nicheOk(filters.niches, l.productId))
    const pids = [...new Set(ls.map((l) => l.productId))]
    return pids.map((pid) => ({ pid, cells: ix.W.map((w, i) => { let pr = 0, any = false, ok = true
      ls.filter((l) => l.productId === pid).forEach((l) => { const e = listingWeek(cat, ix, l, w); if (!e || !e.active) return; any = true; if (!e.complete) ok = false; pr += marginOf(e) - e.spend })
      return i === NW - 1 ? { s: 'cur' as const, v: 0 } : !any ? { s: 'none' as const, v: 0 } : !ok ? { s: 'missing' as const, v: 0 } : { s: pr >= 0 ? 'pos' as const : 'neg' as const, v: pr } }) }))
      .filter((r) => r.cells.some((c) => c.s === 'pos' || c.s === 'neg')).sort((a, b) => b.cells.filter((c) => c.s === 'pos').length - a.cells.filter((c) => c.s === 'pos').length)
  }, [cat, ix, filters])
  const COLS = 'minmax(200px,1.6fr) .6fr .9fr .9fr minmax(190px,1.3fr) .9fr .6fr'
  const HC = `200px repeat(${NW}, minmax(46px,1fr))`
  return (
    <>
      <PageHeader title="Rentabilité par produit" sub="La vue à l’unité, semaine par semaine : pour chaque unité vendue, on compte son prix d’achat et sa part de transit. C’est une analyse pour décider, pas une deuxième sortie d’argent : l’achat et le transit sont déjà sortis de la trésorerie, une seule fois, à la commande et à la réception."
        right={<span className="text-[12.5px] text-muted">{P.label} · {P.range}</span>} />
      <div className="flex items-start gap-3 rounded-2xl border border-gold/50 bg-gold/10 p-4 text-[13px]"><span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gold text-[12px] font-bold text-goldink">i</span>
        <span><b>Deux vues, jamais additionnées.</b> <Link to="/finances" className="font-semibold text-brandink hover:underline">Vue d’ensemble</Link> : l’argent réel, l’achat de stock et le transit sont déduits quand ils sont payés. Ici : chaque produit porte le coût de ses unités vendues, pour savoir s’il est en vert. Le stock qui n’est pas encore vendu n’apparaît pas ici ; il est dans « Où est l’argent ».</span></div>
      <div className="grid items-stretch gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Panel title="Marge des produits vendus" sub={`${P.label} · FCFA`} foot="Achat et transit : coût réel par unité (expéditions reçues) × unités livrées. Livraison : par commande livrée, + coût des colis refusés et commission d’encaissement du marché. Hors pub testing, créas et frais divers, qui restent dans la vue d’ensemble.">
          <Waterfall height={210} steps={[{ label: 'CA livré', v: t.revenue ?? 0, kind: 'total' }, { label: 'Achat', v: t.purchase ?? 0, kind: 'minus' }, { label: 'Transit', v: t.ship ?? 0, kind: 'minus' }, { label: 'Livraison et retours', v: (t.delivery ?? 0) + (t.returns ?? 0) + (t.cod ?? 0), kind: 'minus' }, { label: 'Pub evergreen', v: t.spend ?? 0, kind: 'minus' }, { label: 'Marge produits', v: margin - (t.spend ?? 0), kind: 'result' }]} />
        </Panel>
        <Panel title="Chiffres clés" sub="par commande livrée, moyenne">
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-line">
            {[['Commandes livrées', nf(t.delivered ?? 0), `${nf(t.units ?? 0)} unités · ${nf(t.delivered ? t.units / t.delivered : 0, 2)} par commande`], ['Panier moyen', `${nf(t.delivered ? t.revenue / t.delivered : 0)} F`, 'montant encaissé'], ['CPA réel', `${nf(t.delivered ? t.spend / t.delivered : 0)} F`, 'pub ÷ commandes livrées'], ['CPA max', `${nf(t.delivered ? margin / t.delivered : 0)} F`, 'marge avant pub par commande livrée'], ['Taux de livraison', `${nf(t.confirmed ? (t.dcoh / t.confirmed) * 100 : 0, 0)} %`, 'livrées ÷ confirmées'], ['Marge après pub', `${nf(t.revenue ? ((margin - t.spend) / t.revenue) * 100 : 0, 1)} %`, 'du CA livré']].map(([l, v, sub]) => (
              <div key={l} className="flex flex-col gap-0.5 bg-surface p-3"><span className="text-[11.5px] text-muted">{l}</span><b className="tnum text-[18px]">{v}</b><span className="text-[11px] text-muted">{sub}</span></div>
            ))}
          </div>
        </Panel>
      </div>
      <Panel title="Vert ou rouge, semaine par semaine" sub="marge après pub · tous marchés (filtrable en haut)" foot="Vert : la semaine a rapporté. Rouge : elle a coûté. Hachuré : pub pas encore saisie. Gris : pas de vente. Dernière colonne : semaine en cours. Clique un produit pour voir le détail par marché.">
        <div className="overflow-x-auto"><div style={{ minWidth: 200 + NW * 50 }}>
          <div className="grid gap-1 pb-1" style={{ gridTemplateColumns: HC }}><span />{ix.W.map((w) => <span key={w} title={wDate(w)} className="text-center text-[11px] font-semibold text-muted">{wLabel(w)}</span>)}</div>
          {heat.map((r) => (
            <div key={r.pid} className="grid items-center gap-1 pb-1" style={{ gridTemplateColumns: HC }}>
              <Link to={`/produits/${r.pid}`} className="flex min-w-0 items-center gap-2 hover:underline"><Thumb p={ix.pmap[r.pid]} size={22} /><span className="truncate text-[12.5px] font-semibold">{ix.pmap[r.pid].name}</span></Link>
              {r.cells.map((c, i) => <span key={i} title={c.s === 'pos' || c.s === 'neg' ? `${wFull(ix.W[i])} · ${nf(c.v)} F` : wFull(ix.W[i])} className={cx('tnum flex h-8 items-center justify-center rounded-md text-[10.5px] font-bold', c.s === 'pos' ? 'bg-pos/15 text-pos' : c.s === 'neg' ? 'bg-neg/15 text-neg' : c.s === 'missing' ? 'hatch ring-1 ring-inset ring-line' : c.s === 'cur' ? 'bg-surface2 text-muted' : 'bg-surface2/50')}>{c.s === 'pos' || c.s === 'neg' ? compact(c.v) : ''}</span>)}
            </div>
          ))}
        </div></div>
      </Panel>
      <Panel title="Qui rapporte quoi" sub="marge après pub evergreen"
        right={<Seg value={by} onChange={setBy} items={[['product', 'Par produit'], ['market', 'Par marché'], ['niche', 'Par niche'], ['store', 'Par boutique']]} />}
        foot="Trait vertical : CPA max, ce qu’on peut payer en pub par commande livrée sans perdre d’argent (prix − achat − transit − livraison − retours − commission). Semaines dont la pub n’est pas saisie : exclues.">
        <div className="-mx-2 overflow-x-auto"><div className="min-w-[960px] px-2">
          <div className="grid items-center gap-3 border-b border-line pb-2.5" style={{ gridTemplateColumns: COLS }}><TH>{by === 'market' ? 'Marché' : by === 'product' ? 'Produit' : by === 'niche' ? 'Niche' : 'Boutique'}</TH><TH right>Livrées</TH><TH right>CA livré</TH><TH right>Pub</TH><TH right>CPA réel / CPA max (F)</TH><TH right>Marge après pub</TH><TH right>%</TH></div>
          {rows.map((r) => (
            <div key={r.k} className="grid items-center gap-3 border-b border-line py-2.5 text-[13px] last:border-0" style={{ gridTemplateColumns: COLS }}>
              <span className="flex min-w-0 items-center gap-2">{by === 'market' ? <CountryTag c={r.k} /> : by === 'product' ? <Thumb p={ix.pmap[r.k]} size={26} /> : null}{by === 'product' ? <Link to={`/produits/${r.k}`} className="truncate font-semibold hover:underline">{name(r.k)}</Link> : <b className="truncate">{name(r.k)}</b>}</span>
              <span className="tnum text-right">{nf(r.x.delivered)}</span>
              <span className="tnum text-right">{nf(r.x.revenue)}</span>
              <span className="tnum text-right">{nf(r.x.spend)}</span>
              <span className="flex justify-end">{r.x.delivered ? <TargetBar value={r.cpa} target={r.seuil} higherIsBetter={false} fmt={(v) => nf(v)} w={70} /> : '—'}</span>
              <span className={cx('tnum text-right font-semibold', r.profit < 0 && 'text-neg')}>{nf(r.profit)}</span>
              <span className={cx('tnum text-right', r.profit < 0 && 'text-neg')}>{r.x.revenue ? `${nf((r.profit / r.x.revenue) * 100, 0)} %` : '—'}</span>
            </div>
          ))}
        </div></div>
      </Panel>
    </>
  )
}

// ------------------------------------------------------------------ Entrées et sorties
export function Ledger() {
  const { cat, set } = useCat()
  const { toast } = useApp()
  const [sp, setSp] = useSearchParams()
  const { accs, moves } = useMoves()
  const [dir, setDir] = useState<'all' | 'in' | 'out'>('all')
  const [src, setSrc] = useState<'all' | 'auto' | 'manual'>('all')
  const [more, setMore] = useState(false)
  const [add, setAdd] = useState<'in' | 'out' | null>(null)
  const acc = sp.get('account') ?? '', cat_ = sp.get('cat') ?? ''
  const setQ = (k: string, v: string) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); setSp(n, { replace: true }) }
  const list = moves.filter((m) => (!acc || m.account === acc) && (!cat_ || catOf(m) === cat_) && (dir === 'all' || (dir === 'in' ? m.amount > 0 : m.amount < 0)) && (src === 'all' || (src === 'manual' ? m.manual : !m.manual)))
  const inT = list.filter((m) => m.amount > 0 && m.kind !== 'virement').reduce((s, m) => s + m.amount, 0), outT = -list.filter((m) => m.amount < 0 && m.kind !== 'virement').reduce((s, m) => s + m.amount, 0)
  const amap = Object.fromEntries(cat.accounts.map((a) => [a.id, a]))
  const allCats = [...new Set([...IN_CATS, ...OUT_CATS, 'Virement interne', ...moves.map(catOf)])]
  const COLS = '84px minmax(170px,1fr) 150px minmax(220px,2fr) 110px 130px'
  const SRC: Partial<Record<MoveKind, string>> = { cod: 'Livreurs', livraison: 'Livreurs', achat: 'Expédition', expedition: 'Réception', pub: 'Saisie de la semaine', pub_test: 'Test produit', virement: 'Virement' }
  return (
    <>
      <PageHeader title="Entrées et sorties" sub="Chaque mouvement d’argent, compte par compte et pays par pays. « Auto » : créé par une action dans l’outil (saisie de la pub, expédition, réception, test, livraisons). « Saisi » : ajouté à la main ici."
        right={<><Button onClick={() => setAdd('in')}><Plus size={15} />Entrée</Button><Button variant="primary" onClick={() => setAdd('out')}><Minus size={15} />Sortie</Button></>} />
      <div className="flex flex-wrap items-center gap-2">
        <Select label="Compte" value={acc} onChange={(v) => setQ('account', v)} options={[['', 'Tous les comptes'], ...accs.map((a) => [a.id, `${a.name} · ${a.market}`] as [string, string])]} />
        <Select label="Catégorie" value={cat_} onChange={(v) => setQ('cat', v)} options={[['', 'Toutes les catégories'], ...allCats.map((c) => [c, c] as [string, string])]} />
        <Seg value={dir} onChange={setDir} items={[['all', 'Tout'], ['in', 'Entrées'], ['out', 'Sorties']]} />
        <Seg value={src} onChange={setSrc} items={[['all', 'Toutes sources'], ['auto', 'Auto'], ['manual', 'Saisi']]} />
        <span className="ml-auto tnum text-[13px]"><span className="text-pos">+{compact(inT)}</span> · <span>−{compact(outT)}</span> · <b>{list.length}</b> mouvements</span>
      </div>
      <Panel title="Mouvements" sub={acc ? amap[acc]?.name : 'tous les comptes'}>
        <div className="-mx-2 overflow-x-auto"><div className="min-w-[860px] px-2">
          <div className="grid items-center gap-3 border-b border-line pb-2.5" style={{ gridTemplateColumns: COLS }}><TH>Date</TH><TH>Compte</TH><TH>Catégorie</TH><TH>Libellé</TH><TH>Source</TH><TH right>Montant (F)</TH></div>
          {list.slice(0, more ? 500 : 50).map((m) => (
            <div key={m.id} className="grid items-center gap-3 border-b border-line py-2 text-[13px] last:border-0" style={{ gridTemplateColumns: COLS }}>
              <span className="tnum flex flex-col text-muted"><span>{new Date(m.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span><span className="text-[10.5px]">{wFull(weekStart(m.at))}</span></span>
              <span className="flex min-w-0 items-center gap-1.5"><CountryTag c={amap[m.account].market} /><span className="truncate">{amap[m.account].name}</span></span>
              <span className="truncate text-[12.5px] font-semibold">{catOf(m)}</span>
              <span className="truncate">{m.label}{m.ref && <span className="ml-1.5 font-mono text-[11px] text-muted">{m.ref}</span>}{m.productId && m.manual && <span className="ml-1.5 text-[11px] text-muted">· {cat.products.find((x) => x.id === m.productId)?.name}</span>}</span>
              <span>{m.manual ? <span className="rounded-md bg-gold/20 px-2 py-[3px] text-[11px] font-semibold text-goldink dark:text-gold">Saisi</span> : <span className="rounded-md bg-surface2 px-2 py-[3px] text-[11px] font-semibold text-muted">Auto · {SRC[m.kind] ?? '—'}</span>}</span>
              <span className={cx('tnum inline-flex items-center justify-end gap-1 font-semibold', m.amount > 0 && 'text-pos')}>{m.amount > 0 ? <ArrowDownLeft size={13} /> : <ArrowUpRight size={13} className="text-muted" />}{m.amount > 0 ? '+' : '−'}{nf(Math.abs(m.amount))}{m.manual && <button aria-label="Supprimer ce mouvement" title="Supprimer (erreur de saisie)" onClick={() => { set((c) => ({ ...c, moves: c.moves.filter((x) => x.id !== m.id && x.id !== m.id.replace(/r$/, 'f')) })); toast('Mouvement supprimé') }} className="ml-1 rounded p-0.5 text-muted hover:text-neg"><Trash2 size={13} /></button>}</span>
            </div>
          ))}
          {list.length > 50 && <button onClick={() => setMore(!more)} className="mt-3 text-[12.5px] font-semibold text-brandink hover:underline">{more ? 'Réduire' : `Voir les ${list.length - 50} autres`}</button>}
          {!list.length && <p className="py-6 text-center text-[13px] text-muted">Aucun mouvement avec ces filtres.</p>}
        </div></div>
      </Panel>
      {add && <NewMove dir={add} onClose={() => setAdd(null)} />}
    </>
  )
}

export { NewMove } from '../components/NewMove'
