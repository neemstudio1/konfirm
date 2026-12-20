import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Truck, LayoutGrid, Rows3, Flame, AlertOctagon, Eye, CheckCircle2, HelpCircle, ArrowRight } from 'lucide-react'
import { NOW, useApp, useCat } from '../store'
import { CMAP, SMAP } from '../data/mock'
import { aggPeriod, countryCosts, AGG0, DS, DS_ORDER, balance, courierDue, key, sumRows, transitUnit, trendOf, nicheOk } from '../data/lifecycle'
import { Button, CountryTag, Input, PageHeader, Seg, cx } from '../components/ui'
import { C, HeroKpis, Panel, Spark, TH, TargetBar, compact, nf } from '../components/viz'
import { Cover, NewShipment, NicheMatrix, StateLegend, Thumb } from '../components/catalog'
import { GaugeArc } from '../components/fun'
import { TrendChip } from './Products'
import { usePeriodWW } from '../components/period'
import { fatigueRows, reorderPairs } from '../lib/insights'

const flag = (m: string) => String.fromCodePoint(...[...m.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))
const okF = (filters: { stores: string[]; markets: string[]; niches?: string[] }) => (l: { store: string; market: string; status: string; productId: string }) => l.status !== 'test' && (!filters.stores.length || filters.stores.includes(l.store)) && (!filters.markets.length || filters.markets.includes(l.market)) && nicheOk(filters.niches, l.productId)

// ------------------------------------------------------------------ Matrice produits × marchés
type MM = 'state' | 'profit' | 'cpa' | 'deliv'
export function ProductMarketMatrix() {
  const { cat, ix } = useCat()
  const { filters } = useApp()
  const [mm, setMm] = useState<MM>('profit')
  const ok = okF(filters)
  const ls = cat.listings.filter(ok)
  const prods = [...new Set(ls.map((l) => l.productId))].map((p) => ix.pmap[p]).filter((p) => p.phase === 'catalogue')
  const ms = [...new Set(ls.map((l) => l.market))].sort((a, b) => CMAP[b].weight - CMAP[a].weight)
  const P = usePeriodWW()
  const agg = useMemo(() => aggPeriod(cat, ix, P.ww, (l) => key(l.productId, l.market), ok), [cat, ix, filters, P])
  const est = (pid: string, m: string) => { const p = ix.pmap[pid]; const t = transitUnit(cat, p, m); const c = cat.markets[m] ?? { deliv: 2500 }; return p.price - p.cost - t - c.deliv }
  const rowsP = prods.map((p) => ({ p, tot: ms.reduce((s, m) => { const a = agg[key(p.id, m)]; return s + (a ? a.margin - a.spend : 0) }, 0) })).sort((a, b) => b.tot - a.tot)
  const COLS = `220px repeat(${ms.length}, minmax(92px,1fr))`
  return (
    <>
      <PageHeader title="Matrice produits × marchés" sub="Chaque produit, dans chaque pays, en un coup d’œil : où il gagne de l’argent, où il en perd, où il manque de stock. Sur la période choisie dans les filtres." right={<Seg value={mm} onChange={setMm} items={[['profit', 'Bénéfice'], ['cpa', 'CPA / CPA max'], ['deliv', 'Livrés / sem.'], ['state', 'Statut et stock']]} />} />
      <Panel title="Produits × marchés" sub={`${prods.length} produits · ${ms.length} pays`} foot={mm === 'cpa' ? 'CPA réel ÷ CPA max. Sous 100 % : chaque vente rapporte. Au-dessus : chaque vente coûte. CPA max = prix − achat − transit − livraison (− retours et commission).' : mm === 'state' ? 'Le chiffre est le stock dans le pays.' : 'Clique une case pour ouvrir la carte du produit. Hachuré : produit pas vendu dans ce pays.'}>
        <div className="overflow-x-auto"><div style={{ minWidth: 220 + ms.length * 96 }}>
          <div className="grid gap-1.5 pb-1.5" style={{ gridTemplateColumns: COLS }}><span />{ms.map((m) => <span key={m} className="flex flex-col items-center rounded-lg bg-surface2 py-1.5 text-center"><span className="text-[18px] leading-none">{flag(m)}</span><b className="mt-0.5 w-full truncate px-1 text-[11.5px]">{CMAP[m].n}</b></span>)}</div>
          {rowsP.map(({ p }) => (
            <div key={p.id} className="grid gap-1.5 pb-1.5" style={{ gridTemplateColumns: COLS, height: 52 }}>
              <Link to={`/produits/${p.id}`} className="flex min-w-0 items-center gap-2 rounded-lg px-1 hover:bg-surface2"><Thumb p={p} size={30} /><span className="flex min-w-0 flex-col"><b className="truncate text-[12.5px]">{p.name}</b><span className="truncate text-[11px] text-muted">{nf(p.price)} F · {p.niche}</span></span></Link>
              {ms.map((m) => { const has = ls.some((l) => l.productId === p.id && l.market === m)
                if (!has) return <span key={m} className="hatch rounded-lg ring-1 ring-inset ring-line" />
                const a = agg[key(p.id, m)] ?? AGG0, s = ix.state(p.id, m)
                const pr = a.margin - a.spend, cpa = a.delivered ? a.spend / a.delivered : 0, max = a.delivered ? a.margin / a.delivered : est(p.id, m)
                let cls = 'bg-surface2', v: React.ReactNode = '—', sub = ''
                if (mm === 'state') { cls = DS[s].cls; v = s === 'a_commander' || s === 'transit' ? DS[s].label : nf(cat.stock[key(p.id, m)] ?? 0); sub = s === 'a_commander' || s === 'transit' ? '' : DS[s].label }
                else if (!a.delivered) { v = '—'; sub = DS[s].label }
                else if (mm === 'profit') { cls = pr >= 0 ? 'bg-pos/15 text-pos' : 'bg-neg/15 text-neg'; v = compact(pr); sub = `${nf(a.delivered)} livrées` }
                else if (mm === 'cpa') { const r = max > 0 ? cpa / max : 9; cls = r <= 0.8 ? 'bg-pos/15 text-pos' : r <= 1 ? 'bg-warn/15 text-warn' : 'bg-neg/15 text-neg'; v = `${nf(r * 100, 0)} %`; sub = `${compact(cpa)} / ${compact(max)}` }
                else { const wk = a.delivered / Math.max(1 / 7, P.days / 7); cls = 'bg-c1/10 text-ink'; v = nf(wk, 1); sub = <TrendChip t={trendOf(ix.delivPM(key(p.id, m)))} /> as any }
                return <Link key={m} to={`/produits/${p.id}`} title={`${p.name} · ${CMAP[m].n}`} className={cx('flex min-w-0 flex-col items-center justify-center rounded-lg px-1 text-center transition hover:ring-2 hover:ring-brand', cls)}><b className="tnum text-[13px] leading-tight">{v}</b><span className="w-full truncate text-[10.5px] opacity-80">{sub}</span></Link> })}
            </div>
          ))}
          {mm === 'state' && <div className="pt-2"><StateLegend states={DS_ORDER} /></div>}
        </div></div>
      </Panel>
      <Panel title="Niches × marchés" sub="quelles niches marchent dans quel pays" foot="Bénéfice net et unités livrées : 4 dernières semaines complètes. Tests validés : tout l’historique."><NicheMatrix initial="profit" /></Panel>
    </>
  )
}

// ------------------------------------------------------------------ Planificateur de réappro (pull planner)
export function Reorder() {
  const { cat, ix, set } = useCat()
  const { filters } = useApp()
  const [ship, setShip] = useState<{ pid: string; m: string } | null>(null)
  const target = cat.coverTarget ?? 6
  const ok = okF(filters)
  const pairs = useMemo(() => reorderPairs(cat, ix, ok, target), [cat, ix, filters, target])
  const U: Record<string, [string, string]> = { now: ['Commander maintenant', 'bg-neg/10 text-neg'], soon: ['Sous 2 semaines', 'bg-warn/15 text-warn'], route: ['Rupture avant l’arrivée', 'bg-warn/15 text-warn'], ok: ['OK', 'bg-pos/10 text-pos'] }
  const need = pairs.filter((x) => x.urg === 'now' || x.urg === 'soon')
  const budget = need.reduce((s, x) => s + x.qty * x.unitC, 0)
  const byM = [...new Set(need.map((x) => x.m))].map((m) => ({ m, need: need.filter((x) => x.m === m).reduce((s, x) => s + x.qty * x.unitC, 0), cash: cat.accounts.filter((a) => a.market === m).reduce((s, a) => s + balance(cat, a.id, NOW), 0) + Math.max(0, courierDue(cat, NOW, m)[m]?.due ?? 0) }))
  const COLS = 'minmax(180px,1.4fr) 50px 76px 64px 84px 104px 96px 84px 168px 104px'
  return (
    <>
      <PageHeader title="Planificateur de réappro" sub="Pour chaque produit et chaque pays : à quelle vitesse le stock part, quand il sera épuisé, et la date limite pour commander en tenant compte du délai du transitaire (préparation + transport). Un produit qui s’essouffle reçoit une quantité réduite."
        right={<label className="flex items-center gap-2 whitespace-nowrap text-[13px]">Couverture visée<span className="w-16"><Input aria-label="Semaines de stock visées" inputMode="numeric" value={String(target)} onChange={(e) => set((c) => ({ ...c, coverTarget: Math.max(1, +e.target.value.replace(/\D/g, '') || 1) }))} className="tnum text-right" /></span>semaines</label>} />
      <HeroKpis items={[
        { label: 'À commander maintenant', v: String(pairs.filter((x) => x.urg === 'now').length), sub: 'produit × pays' },
        { label: 'Sous 2 semaines', v: String(pairs.filter((x) => x.urg === 'soon').length) },
        { label: 'Budget à prévoir', info: 'Quantité conseillée × (achat + transit estimé), pour les lignes à commander maintenant ou sous 2 semaines.', v: compact(budget), u: 'FCFA' },
        { label: 'Rupture avant l’arrivée', v: String(pairs.filter((x) => x.urg === 'route').length), sub: 'déjà commandé, mais trop tard' },
      ]} />
      {byM.length > 0 && <Panel title="Peut-on payer ?" sub="budget de réappro face à l’argent du pays (comptes + chez les livreurs)">
        <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-4">{byM.map((x) => <div key={x.m} className="flex flex-col gap-1.5 rounded-xl border border-line p-3"><span className="flex items-center gap-2"><CountryTag c={x.m} /><b>{CMAP[x.m].n}</b></span><span className="tnum text-[13px]">{compact(x.need)} F à commander · {compact(x.cash)} F disponibles</span><span className="h-2 rounded-full bg-surface2"><span className={cx('block h-2 rounded-full', x.need <= x.cash ? 'bg-pos' : 'bg-neg')} style={{ width: `${Math.min(100, (x.need / Math.max(1, x.cash)) * 100)}%` }} /></span></div>)}</div>
      </Panel>}
      <Panel title="Produits en vente" sub={`${pairs.length} produit × pays · trié par date limite`} foot="Vitesse = unités livrées par semaine (moyenne des 3 dernières semaines). Délai = préparation fournisseur + transport du transitaire du trajet. Quantité conseillée = vitesse × (délai + couverture visée) − stock − en route.">
        <div className="-mx-2 overflow-x-auto"><div className="min-w-[1130px] px-2">
          <div className="grid items-center gap-3 border-b border-line pb-2.5" style={{ gridTemplateColumns: COLS }}><TH>Produit</TH><TH>Pays</TH><TH right>Stock</TH><TH right>u. / sem.</TH><TH right>Couverture</TH><TH right>Délai</TH><TH>Commander avant</TH><TH right>Quantité</TH><TH>Statut</TH><span /></div>
          {pairs.map((x) => (
            <div key={x.k} className="grid items-center gap-3 border-b border-line py-2 text-[13px] last:border-0" style={{ gridTemplateColumns: COLS }}>
              <Link to={`/produits/${x.p.id}`} className="flex min-w-0 items-center gap-2 hover:underline"><Thumb p={x.p} size={28} /><span className="flex min-w-0 flex-col"><b className="truncate">{x.p.name}</b><TrendChip t={x.tr} /></span></Link>
              <CountryTag c={x.m} />
              <span className="tnum text-right">{nf(x.st)}{x.route > 0 && <span className="block text-[11px] text-info">+{nf(x.route)} en route</span>}</span>
              <span className="tnum text-right">{nf(x.speed, 1)}</span>
              <span className={cx('tnum text-right', x.cover !== null && x.cover < x.lead && 'font-semibold text-neg')}>{x.cover === null ? '—' : `${nf(x.cover, 1)} sem.`}</span>
              <span className="tnum text-right text-muted">{nf(x.lead, 1)} sem.<span className="block truncate text-[10.5px]">{x.f?.name.split(' ')[0]} · {x.p.mode}</span></span>
              <span className="tnum">{x.orderBy === null ? '—' : new Date(x.orderBy).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span>
              <span className="tnum text-right font-semibold">{x.qty ? nf(x.qty) : '—'}{x.qty > 0 && <span className="block text-[10.5px] font-normal text-muted">{compact(x.qty * x.unitC)} F</span>}</span>
              <span><span className={cx('rounded-md px-2 py-[3px] text-[11.5px] font-semibold', U[x.urg][1])}>{U[x.urg][0]}</span></span>
              <span className="flex justify-end">{x.qty > 0 && x.urg !== 'ok' && <Button size="sm" onClick={() => setShip({ pid: x.p.id, m: x.m })}><Truck size={13} />Commander</Button>}</span>
            </div>
          ))}
        </div></div>
      </Panel>
      {ship && <NewShipment open pid={ship.pid} market={ship.m} onClose={() => setShip(null)} />}
    </>
  )
}

// ------------------------------------------------------------------ Publicité et fatigue
export function AdFatigue() {
  const { cat, ix } = useCat()
  const P = usePeriodWW()
  const { filters } = useApp()
  const ok = okF(filters)
  const rows = useMemo(() => fatigueRows(cat, ix, P.ww, ok), [cat, ix, filters, P])
  const ORD = { over: 0, fatigue: 1, watch: 2, ok: 3, data: 4 } as Record<string, number>
  const L: Record<string, [string, string, string, any, string]> = {
    over: ['Au-dessus du CPA max', 'bg-neg/10 text-neg', 'Chaque vente coûte de l’argent : baisser le budget ou couper.', AlertOctagon, 'Couper ou baisser le budget'],
    fatigue: ['Fatigue', 'bg-warn/15 text-warn', 'Le CPA monte et les livraisons baissent : nouvelle créa.', Flame, 'Lancer une nouvelle créa'],
    watch: ['À surveiller', 'bg-warn/10 text-warn', 'Le CPA monte, ou les 2 dernières semaines s’approchent du CPA max.', Eye, 'Préparer une créa de relève'],
    ok: ['Sain', 'bg-pos/10 text-pos', 'Marge pour monter le budget.', CheckCircle2, 'Monter le budget'], data: ['Peu de données', 'bg-surface2 text-muted', 'Pas assez de livraisons pour juger.', HelpCircle, 'Attendre des livraisons'],
  }
  const [view, setView0] = useState<'cards' | 'list'>(() => { try { return (localStorage.getItem('konfirm.pubView') as any) || 'cards' } catch { return 'cards' } })
  const setView = (v: 'cards' | 'list') => { setView0(v); try { localStorage.setItem('konfirm.pubView', v) } catch { /* */ } }
  const [lv, setLv] = useState<string>('all')
  const sorted = [...rows].sort((a, b) => ORD[a.lvl] - ORD[b.lvl] || b.s4.spend - a.s4.spend)
  const list = lv === 'all' ? sorted : sorted.filter((r) => r.lvl === lv)
  const nLv = (k: string) => rows.filter((r) => r.lvl === k).length
  const tot = sumRows(rows.flatMap((r) => r.wr.slice(-4)))
  const wasted = rows.filter((r) => r.lvl === 'over').reduce((s, r) => s + Math.max(0, r.s4.spend - r.s4.delivered * r.max), 0)
  const COLS = 'minmax(170px,1.3fr) 50px 80px 170px 84px 116px 140px minmax(170px,1.2fr)'
  return (
    <>
      <PageHeader title="Publicité et fatigue" sub="Où retoucher ou changer les créas. Pour chaque produit × boutique × pays : le CPA réel face au CPA max, et les signes de fatigue (le CPA monte pendant que les livraisons baissent). La pub vient de la saisie de la semaine." right={<Link to="/saisie"><Button>Saisir la pub</Button></Link>} />
      <HeroKpis items={[
        { label: 'Pub de la période', v: compact(tot.spend), u: 'FCFA' },
        { label: 'CPA moyen', v: nf(tot.cpa), u: 'F', sub: `CPA max moyen ${nf(tot.breakeven)} F` },
        { label: 'Lignes en fatigue ou au-dessus', v: String(rows.filter((r) => r.lvl === 'over' || r.lvl === 'fatigue').length), sub: `sur ${rows.length}` },
        { label: 'Pub au-dessus du CPA max', info: 'Ce qui a été dépensé au-delà du CPA max sur les lignes en perte, sur la période.', v: compact(wasted), u: 'FCFA' },
      ]} />
      <div className="flex flex-wrap items-center gap-2">
        <Seg value={lv} onChange={setLv} items={[['all', `Toutes · ${rows.length}`], ['over', `Au-dessus · ${nLv('over')}`], ['fatigue', `Fatigue · ${nLv('fatigue')}`], ['watch', `À surveiller · ${nLv('watch')}`], ['ok', `Saines · ${nLv('ok')}`]]} />
        <span className="flex-1" />
        <div role="group" className="flex gap-1 rounded-[10px] border border-line bg-surface p-1">
          {([['cards', 'Cartes', LayoutGrid], ['list', 'Lignes', Rows3]] as const).map(([k, l, I]) => <button key={k} onClick={() => setView(k)} aria-pressed={view === k} className={cx('inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium', view === k ? 'bg-brandsoft text-brandink' : 'text-muted hover:text-ink')}><I size={15} />{l}</button>)}
        </div>
      </div>
      {view === 'cards' ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 min-[1800px]:grid-cols-4">
        {list.map((r) => { const I = L[r.lvl][3], ratio = r.s4.delivered && r.max > 0 ? r.s4.cpa / r.max : null, over = Math.max(0, r.s4.spend - r.s4.delivered * r.max)
          return (
            <div key={r.l.id} className="flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
              <div className="relative h-24 overflow-hidden"><Cover p={r.p} />
                <span className="absolute left-2.5 top-2.5 flex items-center gap-1.5 rounded-full bg-surface/95 px-2 py-0.5 text-[11.5px] font-semibold backdrop-blur"><CountryTag c={r.l.market} />{CMAP[r.l.market].n}</span>
                <span className={cx('absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-surface/95 px-2.5 py-0.5 text-[11.5px] font-bold backdrop-blur', L[r.lvl][1].split(' ').filter((c) => c.startsWith('text-')).join(' '))}><I size={13} />{L[r.lvl][0]}</span>
              </div>
              <div className="flex flex-1 flex-col gap-3 p-4">
                <Link to={`/produits/${r.p.id}`} className="flex flex-col hover:underline"><b className="truncate text-[15px]">{r.p.name}</b><span className="text-[12px] text-muted">{SMAP[r.l.store].name}</span></Link>
                <div className="grid grid-cols-[auto_1fr] items-center gap-3">
                  <GaugeArc ratio={ratio} size={124} label={r.s4.delivered ? `${nf(r.s4.cpa)} F` : '—'} sub={`CPA max ${nf(r.max)} F`} />
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="flex items-center justify-between text-[11.5px]"><span className="font-semibold">CPA par semaine</span><span className={cx('tnum font-semibold', r.cpaUp > 0.15 ? 'text-neg' : r.cpaUp < -0.1 ? 'text-pos' : 'text-muted')}>{r.cpaUp ? `${r.cpaUp > 0 ? '+' : '−'}${nf(Math.abs(r.cpaUp) * 100, 0)} %` : '—'}</span></span>
                    <Spark data={r.wr.slice(-8).map((w) => w.cpa)} w={150} h={46} target={r.max} color={r.lvl === 'over' ? C.neg : C.c1} />
                    <span className="flex items-center gap-1.5 text-[10.5px] text-muted"><span className="inline-block w-3 border-t-2 border-dashed border-muted" />CPA max</span>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-px overflow-hidden rounded-xl bg-line text-[12px]">
                  {[['Pub', `${compact(r.s4.spend)} F`], ['Livrées', nf(r.s4.delivered)], ['Pub perdue', over > 0 && r.s4.delivered ? `${compact(over)} F` : '0']].map(([l, v]) => <span key={l} className="flex flex-col gap-0.5 bg-surface px-2.5 py-1.5"><span className="text-[10.5px] text-muted">{l}</span><b className={cx('tnum', l === 'Pub perdue' && over > 0 && r.s4.delivered && 'text-neg')}>{v}</b></span>)}
                </div>
                <span className="flex items-center justify-between gap-2 text-[12px]"><span className="text-muted">Livraisons</span><TrendChip t={r.tr} /></span>
                <div className="mt-auto flex items-start gap-2.5 rounded-xl bg-surface2 p-3">
                  <I size={16} className={cx('mt-0.5 shrink-0', L[r.lvl][1].split(' ').filter((c) => c.startsWith('text-')).join(' '))} />
                  <span className="flex flex-col"><b className="text-[12.5px]">{L[r.lvl][4]}</b><span className="text-[11.5px] text-muted">{L[r.lvl][2]}</span></span>
                  <Link to={`/produits/${r.p.id}`} aria-label="Voir le produit" className="ml-auto self-center rounded-lg p-1.5 text-muted hover:bg-line hover:text-ink"><ArrowRight size={15} /></Link>
                </div>
              </div>
            </div>) })}
        {!list.length && <p className="text-[13px] text-muted">Aucune ligne dans ce filtre sur la période.</p>}
      </div> : (
      <Panel title="Lignes publicitaires" sub={`${P.label} · ${P.range}`} foot="CPA réel = pub ÷ commandes livrées. CPA max = marge avant pub par commande livrée (prix − achat − transit − livraison − retours − commission). Tendance CPA : 2 dernières semaines face aux 3 d’avant.">
        <div className="-mx-2 overflow-x-auto"><div className="min-w-[1080px] px-2">
          <div className="grid items-center gap-3 border-b border-line pb-2.5" style={{ gridTemplateColumns: COLS }}><TH>Produit</TH><TH>Pays</TH><TH right>Pub</TH><TH>CPA réel / CPA max</TH><TH right>Tendance CPA</TH><TH>Livraisons</TH><TH>CPA par semaine</TH><TH>Diagnostic</TH></div>
          {list.map((r) => (
            <div key={r.l.id} className="grid items-center gap-3 border-b border-line py-2 text-[13px] last:border-0" style={{ gridTemplateColumns: COLS }}>
              <Link to={`/produits/${r.p.id}`} className="flex min-w-0 items-center gap-2 hover:underline"><Thumb p={r.p} size={28} /><span className="flex min-w-0 flex-col"><b className="truncate">{r.p.name}</b><span className="truncate text-[11px] text-muted">{SMAP[r.l.store].name}</span></span></Link>
              <CountryTag c={r.l.market} />
              <span className="tnum text-right">{nf(r.s4.spend)}</span>
              <span>{r.s4.delivered ? <TargetBar value={r.s4.cpa} target={r.max} higherIsBetter={false} fmt={(v) => nf(v)} w={70} /> : '—'}</span>
              <span className={cx('tnum text-right font-semibold', r.cpaUp > 0.15 ? 'text-neg' : r.cpaUp < -0.1 ? 'text-pos' : 'text-muted')}>{r.cpaUp ? `${r.cpaUp > 0 ? '+' : '−'}${nf(Math.abs(r.cpaUp) * 100, 0)} %` : '—'}</span>
              <TrendChip t={r.tr} />
              <Spark data={r.wr.slice(-8).map((w) => w.cpa)} w={150} h={26} target={r.max} color={r.lvl === 'over' ? C.neg : C.c1} />
              <span className="flex flex-col"><span className={cx('w-fit rounded-md px-2 py-[3px] text-[11.5px] font-semibold', L[r.lvl][1])}>{L[r.lvl][0]}</span><span className="text-[11.5px] text-muted">{L[r.lvl][2]}</span></span>
            </div>
          ))}
        </div></div>
      </Panel>
      )}
      <p className="text-[12px] text-muted">Période : {P.label} · {P.range}.</p>
    </>
  )
}

// ------------------------------------------------------------------ Observatoire des marchés
export function Observatory() {
  const { cat, ix } = useCat()
  const { filters } = useApp()
  const [sort, setSort] = useState<'profit' | 'revenue' | 'deliv' | 'cash'>('profit')
  const ok = okF(filters)
  const P = usePeriodWW()
  const cur = aggPeriod(cat, ix, P.ww, (l) => l.market, ok), prev = aggPeriod(cat, ix, P.prev.ww, (l) => l.market, ok)
  const due = courierDue(cat, NOW)
  const nz = filters.niches.length > 0, cc = nz ? {} : countryCosts(cat, P.from, P.to), ccp = nz ? {} : countryCosts(cat, P.prev.from, P.prev.to), ex = (c: typeof cc, m: string) => (c[m]?.pubTest ?? 0) + (c[m]?.charges ?? 0)
  const rows = Object.keys(cur).map((m) => { const a = cur[m], b = prev[m] ?? AGG0
    const cash = cat.accounts.filter((x) => x.market === m).reduce((s, x) => s + balance(cat, x.id, NOW), 0)
    const stockV = Object.entries(cat.stock).filter(([k, u]) => k.endsWith(`|${m}`) && u > 0).reduce((s, [k, u]) => { const c = ix.unit(k.split('|')[0], m); return s + u * (c.purchase + c.ship) }, 0)
    const prods = new Set(cat.listings.filter((l) => l.market === m && l.status === 'vente').map((l) => l.productId)).size
    const tests = cat.tests.filter((t) => t.market === m && (t.verdict === 'cours' || t.verdict === 'prolonge')).length
    return { m, a, b, profit: a.margin - a.spend - ex(cc, m), pprev: b.margin - b.spend - ex(ccp, m), conf: a.orders ? a.confirmed / a.orders : 0, deliv: a.confirmed ? a.dcoh / a.confirmed : 0, cpa: a.delivered ? a.spend / a.delivered : 0, max: a.delivered ? a.margin / a.delivered : 0, cash, cour: Math.max(0, due[m]?.due ?? 0), stockV, prods, tests }
  }).sort((x, y) => sort === 'profit' ? y.profit - x.profit : sort === 'revenue' ? y.a.revenue - x.a.revenue : sort === 'deliv' ? y.deliv - x.deliv : y.cash - x.cash)
  const best = rows[0]
  return (
    <>
      <PageHeader title="Observatoire des marchés" sub="Les pays comparés sur les mêmes chiffres : ventes, confirmation, livraison, pub, bénéfice, et l’argent qui y dort. Sur la période choisie dans les filtres, comparée à la période d’avant."
        right={<Seg value={sort} onChange={setSort} items={[['profit', 'Bénéfice'], ['revenue', 'CA livré'], ['deliv', 'Taux de livraison'], ['cash', 'Trésorerie']]} />} />
      {best && <HeroKpis items={[
        { label: 'Pays le plus rentable', v: CMAP[best.m].n, sub: `${compact(best.profit)} F de bénéfice sur la période` },
        { label: 'Pays en perte', v: String(rows.filter((r) => r.profit < 0).length), sub: rows.filter((r) => r.profit < 0).map((r) => r.m).join(', ') || 'aucun' },
        { label: 'CA livré total', v: compact(rows.reduce((s, r) => s + r.a.revenue, 0)), u: 'FCFA' },
        { label: 'Argent dans les pays', info: 'Comptes + chez les livreurs + stock au coût.', v: compact(rows.reduce((s, r) => s + r.cash + r.cour + r.stockV, 0)), u: 'FCFA' },
      ]} />}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {rows.map((r, i) => (
          <div key={r.m} className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-center gap-3"><span className="text-[28px] leading-none">{flag(r.m)}</span><span className="flex flex-col"><b className="text-[15px]">{CMAP[r.m].n}</b><span className="text-[12px] text-muted">#{i + 1} · {r.prods} produits en vente · {r.tests} tests</span></span>
              <span className={cx('ml-auto tnum text-[18px] font-bold', r.profit < 0 && 'text-neg')}>{compact(r.profit)}<span className="ml-0.5 text-[11px] font-semibold text-muted">F</span></span></div>
            <div className="grid grid-cols-3 gap-px overflow-hidden rounded-xl bg-line text-[12px]">
              {[['CA livré', `${compact(r.a.revenue)} F`], ['Confirmation', `${nf(r.conf * 100, 0)} %`], ['Livraison', `${nf(r.deliv * 100, 0)} %`], ['Pub', `${compact(r.a.spend)} F`], ['CPA / max', r.a.delivered ? `${compact(r.cpa)} / ${compact(r.max)}` : '—'], ['Livrées', nf(r.a.delivered)]].map(([l, v]) => <span key={l} className="flex flex-col bg-surface px-2.5 py-1.5"><span className="text-[10.5px] text-muted">{l}</span><b className="tnum">{v}</b></span>)}
            </div>
            <div className="flex flex-col gap-1 text-[12px]">
              <span className="flex justify-between text-muted"><span>Argent dans le pays</span><b className="tnum text-ink">{compact(r.cash + r.cour + r.stockV)} F</b></span>
              <span className="flex h-2 overflow-hidden rounded-full bg-surface2">{[[r.cash, C.c2], [r.cour, C.c3], [r.stockV, C.c1]].map(([v, c], j) => <span key={j} style={{ width: `${((v as number) / Math.max(1, r.cash + r.cour + r.stockV)) * 100}%`, background: c as string }} />)}</span>
              <span className="tnum text-[11px] text-muted">comptes {compact(r.cash)} · livreurs {compact(r.cour)} · stock {compact(r.stockV)}</span>
            </div>
            <span className={cx('text-[12px]', r.profit >= r.pprev ? 'text-pos' : 'text-neg')}>{r.profit >= r.pprev ? '▲' : '▼'} {compact(Math.abs(r.profit - r.pprev))} F par rapport à la période d’avant</span>
          </div>
        ))}
      </div>
    </>
  )
}
