import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertTriangle, ArrowRight, Boxes, CheckCircle2, Landmark, MousePointerClick, PauseCircle, Ship, ShoppingCart, Truck } from 'lucide-react'
import { NOW, useApp, useCat } from '../store'
import { CMAP, COUNTRIES, SMAP } from '../data/mock'
import { AGG0, Agg, aggPeriod, aggWeek, agencyOf, balance, countryCosts, courierDue, mc, wLabel, nicheOk } from '../data/lifecycle'
import { AFRICA } from '../data/africa'
import { usePeriodWW } from './period'
import { Drawer, Seg, cx } from './ui'
import { C, Spark, compact, nf } from './viz'
import { winRate } from './winrate'
import { Thumb } from './catalog'

type Metric = 'profit' | 'revenue' | 'deliv' | 'health'
const flag = (m: string) => String.fromCodePoint(...[...m.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))
type MD = { a: Agg; profit: number; pprev: number; conf: number; deliv: number; cash: number; cour: number; prods: number; tests: number; score: number; on: boolean }

// Carte de l'Afrique : le continent en gris, les marchés actifs en couleur ; un clic ouvre le récap du marché
export function AfricaMap() {
  const { cat, ix } = useCat()
  const { filters, state } = useApp()
  const P = usePeriodWW()
  const [metric, setMetric] = useState<Metric>('profit')
  const [hover, setHover] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const off = state.settings.marketsOff ?? {}
  const ok = (l: { store: string; market: string; productId?: string }) => (!filters.stores.length || filters.stores.includes(l.store)) && (!filters.markets.length || filters.markets.includes(l.market)) && nicheOk(filters.niches, l.productId ?? '')
  // marchés de l'outil : actifs (cochés) et en pause ; les filtres de marchés réduisent la liste
  const markets = COUNTRIES.map((c) => c.c).filter((m) => !filters.markets.length || filters.markets.includes(m))
  const data = useMemo(() => {
    const cur = aggPeriod(cat, ix, P.ww, (l) => l.market, ok), prev = aggPeriod(cat, ix, P.prev.ww, (l) => l.market, ok)
    const due = courierDue(cat, NOW)
    const nz = filters.niches.length > 0, cc = nz ? {} : countryCosts(cat, P.from, P.to), ccp = nz ? {} : countryCosts(cat, P.prev.from, P.prev.to), ex = (c: typeof cc, m: string) => (c[m]?.pubTest ?? 0) + (c[m]?.charges ?? 0)
    return Object.fromEntries(markets.map((m) => { const a = cur[m] ?? AGG0, b = prev[m] ?? AGG0
      const profit = a.margin - a.spend - ex(cc, m), conf = a.orders ? a.confirmed / a.orders : 0, deliv = a.confirmed ? a.dcoh / a.confirmed : 0
      const cash = cat.accounts.filter((x) => x.market === m && !x.closed).reduce((s, x) => s + balance(cat, x.id, NOW), 0)
      const prods = new Set(cat.listings.filter((l) => l.market === m && l.status === 'vente' && ok(l)).map((l) => l.productId)).size
      const tests = cat.tests.filter((t) => t.market === m && (t.verdict === 'cours' || t.verdict === 'prolonge')).length
      const score = (profit > 0 ? 40 : profit === 0 ? 20 : 0) + Math.min(30, deliv * 50) + Math.min(30, conf * 40)
      return [m, { a, profit, pprev: b.margin - b.spend - ex(ccp, m), conf, deliv, cash, cour: Math.max(0, due[m]?.due ?? 0), prods, tests, score: Math.round(score), on: !off[m] } as MD] }))
  }, [cat, ix, P, filters, off])
  const act = markets.filter((m) => data[m].on)
  const maxRev = Math.max(1, ...act.map((m) => data[m].a.revenue)), maxP = Math.max(1, ...act.map((m) => Math.abs(data[m].profit)))
  const fill = (m: string) => { const d = data[m]
    if (!d) return 'rgb(var(--muted) / .2)'
    if (!d.on) return 'url(#paused)'
    if (metric === 'revenue') return `rgb(var(--c1) / ${0.25 + 0.75 * (d.a.revenue / maxRev)})`
    if (metric === 'profit') return d.profit >= 0 ? `rgb(var(--pos) / ${0.3 + 0.7 * (d.profit / maxP)})` : `rgb(var(--neg) / ${0.35 + 0.65 * (-d.profit / maxP)})`
    if (metric === 'deliv') return d.deliv >= 0.55 ? 'rgb(var(--pos) / .8)' : d.deliv >= 0.45 ? 'rgb(var(--warn) / .85)' : 'rgb(var(--neg) / .8)'
    return d.score >= 70 ? 'rgb(var(--pos) / .8)' : d.score >= 45 ? 'rgb(var(--warn) / .85)' : 'rgb(var(--neg) / .8)' }
  const val = (m: string) => { const d = data[m]; return metric === 'revenue' ? `${compact(d.a.revenue)} F` : metric === 'profit' ? `${compact(d.profit)} F` : metric === 'deliv' ? `${nf(d.deliv * 100, 0)} %` : `${d.score}/100` }
  const ranked = [...act].sort((a, b) => metric === 'revenue' ? data[b].a.revenue - data[a].a.revenue : metric === 'profit' ? data[b].profit - data[a].profit : metric === 'deliv' ? data[b].deliv - data[a].deliv : data[b].score - data[a].score)
  const paused = markets.filter((m) => !data[m].on)
  const focus = hover ?? ranked[0]
  const F = focus ? data[focus] : null
  const tot = act.reduce((s, m) => ({ rev: s.rev + data[m].a.revenue, profit: s.profit + data[m].profit }), { rev: 0, profit: 0 })
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 shadow-card">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex flex-col"><b className="text-[17px]">Les marchés sur la carte</b><span className="text-[12.5px] text-muted">{act.length} marchés actifs{paused.length ? ` · ${paused.length} en pause` : ''} · {P.label} · {compact(tot.rev)} F de CA livré · {compact(tot.profit)} F de bénéfice</span></span>
        <span className="ml-auto"><Seg value={metric} onChange={setMetric} items={[['profit', 'Bénéfice'], ['revenue', 'CA livré'], ['deliv', 'Taux de livraison'], ['health', 'Santé']]} /></span>
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div className="relative overflow-hidden rounded-2xl bg-surface2/70">
          <svg viewBox="0 0 600 640" className="h-auto w-full" role="img" aria-label="Carte des marchés en Afrique">
            <defs>
              <pattern id="paused" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="rgb(var(--muted) / .28)" /><line x1="0" y1="0" x2="0" y2="7" stroke="rgb(var(--muted) / .55)" strokeWidth="2" /></pattern>
              <filter id="lift" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#0A112E" floodOpacity=".28" /></filter>
            </defs>
            {/* le continent : tous les pays, gris bien visible */}
            {AFRICA.filter((c) => !data[c.id]).map((c) => <path key={c.id} d={c.d} fill="rgb(var(--muted) / .24)" stroke="rgb(var(--surface))" strokeWidth={0.9} strokeLinejoin="round"><title>{c.n}</title></path>)}
            {/* marchés en pause */}
            {AFRICA.filter((c) => data[c.id] && !data[c.id].on).map((c) => <path key={c.id} d={c.d} fill="url(#paused)" stroke="rgb(var(--surface))" strokeWidth={0.9} strokeLinejoin="round" className="cursor-pointer" onClick={() => setOpen(c.id)}><title>{`${CMAP[c.id].n} · en pause`}</title></path>)}
            {/* marchés actifs : en couleur, soulevés, contour bleu nuit */}
            {AFRICA.filter((c) => data[c.id]?.on).map((c) => (
              <path key={c.id} d={c.d} fill={fill(c.id)} stroke={focus === c.id ? 'rgb(var(--ink))' : 'rgb(var(--navy) / .75)'} strokeWidth={focus === c.id ? 2.2 : 1.2} strokeLinejoin="round" filter="url(#lift)"
                className="cursor-pointer transition-[stroke-width]" onMouseEnter={() => setHover(c.id)} onMouseLeave={() => setHover(null)} onClick={() => setOpen(c.id)}><title>{`${CMAP[c.id].n} · ${val(c.id)} · clique pour le récap`}</title></path>))}
            {AFRICA.filter((c) => data[c.id]?.on).map((c) => { const d = data[c.id], r = 5 + 11 * Math.sqrt(d.a.revenue / maxRev)
              return <g key={c.id} pointerEvents="none">
                <circle cx={c.c[0]} cy={c.c[1]} r={r} fill="rgb(var(--surface))" fillOpacity=".92" stroke={focus === c.id ? 'rgb(var(--ink))' : 'rgb(var(--navy) / .5)'} strokeWidth={focus === c.id ? 2 : 1} />
                <text x={c.c[0]} y={c.c[1] + 3.5} textAnchor="middle" fontSize="9.5" fontWeight="700" fill="rgb(var(--ink))">{c.id}</text>
              </g> })}
          </svg>
          <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded-lg bg-surface/90 px-2.5 py-1.5 text-[11.5px] font-semibold backdrop-blur"><MousePointerClick size={13} />Clique un pays pour son récap</div>
          <div className="absolute bottom-2 left-2 flex flex-wrap gap-x-3 gap-y-1 rounded-lg bg-surface/90 px-2.5 py-1.5 text-[11px] backdrop-blur">
            {metric === 'profit' && <><span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-pos" />gagne de l’argent</span><span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-neg" />en perte</span></>}
            {metric === 'revenue' && <span className="flex items-center gap-1"><span className="h-2.5 w-10 rounded-sm bg-gradient-to-r from-c1/25 to-c1" />plus foncé = plus de CA</span>}
            {(metric === 'deliv' || metric === 'health') && <><span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-pos" />{metric === 'deliv' ? '≥ 55 %' : 'sain'}</span><span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-warn" />{metric === 'deliv' ? '45–55 %' : 'à surveiller'}</span><span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-neg" />{metric === 'deliv' ? '< 45 %' : 'critique'}</span></>}
            {paused.length > 0 && <span className="flex items-center gap-1"><span className="hatch h-2.5 w-2.5 rounded-sm bg-muted/30" />en pause</span>}
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-muted/25" />pas un marché</span>
            <span className="text-muted">· cercle = taille du CA</span>
          </div>
        </div>
        <div className="flex flex-col gap-3">
          {F && focus && <div className="flex flex-col gap-3 rounded-2xl bg-surface2/70 p-4">
            <div className="flex items-center gap-3"><span className="text-[30px] leading-none">{flag(focus)}</span><span className="flex flex-1 flex-col"><b className="text-[16px]">{CMAP[focus].n}</b><span className="text-[12px] text-muted">{F.prods} produits en vente · {F.tests} tests en cours</span></span>
              <span className={cx('rounded-full px-2.5 py-1 text-[12px] font-bold', F.score >= 70 ? 'bg-pos/10 text-pos' : F.score >= 45 ? 'bg-warn/15 text-warn' : 'bg-neg/10 text-neg')}>Santé {F.score}/100</span></div>
            <div className="grid grid-cols-3 gap-px overflow-hidden rounded-xl bg-line text-[12px]">
              {[['CA livré', `${compact(F.a.revenue)} F`], ['Bénéfice', `${compact(F.profit)} F`], ['Livrées', nf(F.a.delivered)], ['Confirmation', `${nf(F.conf * 100, 0)} %`], ['Livraison', `${nf(F.deliv * 100, 0)} %`], ['CPA / livrée', F.a.delivered ? `${compact(F.a.spend / F.a.delivered)} F` : '—']].map(([l, v]) => <span key={l} className="flex flex-col gap-0.5 bg-surface px-2.5 py-1.5"><span className="text-[10.5px] text-muted">{l}</span><b className={cx('tnum', l === 'Bénéfice' && F.profit < 0 && 'text-neg')}>{v}</b></span>)}
            </div>
            <button onClick={() => setOpen(focus)} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[10px] bg-navy px-3 text-[13px] font-semibold text-white hover:brightness-125">Ouvrir le récap de {CMAP[focus].n}<ArrowRight size={14} /></button>
          </div>}
          <div className="flex flex-col gap-1">
            {ranked.map((m, i) => { const d = data[m]; return (
              <button key={m} onMouseEnter={() => setHover(m)} onMouseLeave={() => setHover(null)} onClick={() => setOpen(m)} className={cx('grid grid-cols-[20px_22px_1fr_auto] items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px]', focus === m ? 'bg-surface2' : 'hover:bg-surface2/60')}>
                <span className="tnum text-muted">{i + 1}</span><span>{flag(m)}</span><span className="flex items-center gap-2 truncate">{CMAP[m].n}<span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface2"><span className="block h-full rounded-full" style={{ width: `${metric === 'revenue' ? (d.a.revenue / maxRev) * 100 : metric === 'profit' ? (Math.abs(d.profit) / maxP) * 100 : metric === 'deliv' ? d.deliv * 100 : d.score}%`, background: fill(m) }} /></span></span>
                <b className={cx('tnum', metric === 'profit' && d.profit < 0 && 'text-neg')}>{val(m)}</b>
              </button>) })}
            {paused.length > 0 && <span className="flex flex-wrap items-center gap-1.5 px-2 pt-1 text-[12px] text-muted"><PauseCircle size={13} />En pause : {paused.map((m) => <button key={m} onClick={() => setOpen(m)} className="hover:underline">{flag(m)} {CMAP[m].n}</button>)}</span>}
          </div>
        </div>
      </div>
      <MarketRecap m={open} d={open ? data[open] : null} onClose={() => setOpen(null)} />
    </section>
  )
}

// Récap complet d'un marché sur la période : chiffres clés, entonnoir, évolution, argent, produits, tests, logistique, alertes
function MarketRecap({ m, d, onClose }: { m: string | null; d: MD | null; onClose: () => void }) {
  const { cat, ix } = useCat()
  const { filters, setFilters } = useApp()
  const P = usePeriodWW()
  const nav = useNavigate()
  const r = useMemo(() => {
    if (!m || !d) return null
    const ok = (l: { store: string; market: string; productId?: string }) => l.market === m && (!filters.stores.length || filters.stores.includes(l.store)) && nicheOk(filters.niches, l.productId ?? '')
    const weeks = ix.W.slice(-8).map((w, i, arr) => { const a = aggWeek(cat, ix, w, (l) => l.market, ok)[m] ?? AGG0, c = filters.niches.length ? undefined : countryCosts(cat, w, (arr[i + 1] ?? NOW) - 1)[m]; return { w, rev: a.revenue, profit: a.margin - a.spend - (c ? c.pubTest + c.charges : 0) } })
    const byP = aggPeriod(cat, ix, P.ww, (l) => l.productId, ok)
    const prods = Object.entries(byP).map(([pid, a]) => ({ p: ix.pmap[pid], a, profit: a.margin - a.spend, cpa: a.delivered ? a.spend / a.delivered : null, max: a.delivered ? a.margin / a.delivered : null }))
      .filter((x) => x.p && (x.a.orders > 0 || x.a.spend > 0)).sort((a, b) => b.profit - a.profit)
    const stockV = Object.entries(cat.stock).filter(([k, u]) => k.endsWith(`|${m}`) && u > 0).reduce((s, [k, u]) => { const c = ix.unit(k.split('|')[0], m); return s + u * (c.purchase + c.ship) }, 0)
    const ships = cat.shipments.filter((s) => s.market === m && s.status !== 'recue')
    const transit = ships.reduce((s, x) => s + x.units * x.unitPrice, 0), late = ships.filter((s) => s.eta < NOW).length
    const done = cat.tests.filter((t) => t.market === m && (t.verdict === 'valide' || t.verdict === 'rejete'))
    const wr = winRate(cat, done, () => m)[0]
    const due = courierDue(cat, NOW, m)[m]
    const stores = [...new Set(cat.listings.filter((l) => l.market === m).map((l) => l.store))]
    const alerts: [boolean, string][] = [
      [d.profit < 0, 'Le pays perd de l’argent sur la période : regarder les produits en rouge ci-dessous.'],
      [d.a.delivered > 0 && d.deliv < 0.45, `Taux de livraison faible (${nf(d.deliv * 100, 0)} %) : parler à l’agence, vérifier les adresses.`],
      [d.a.orders > 0 && d.conf < 0.5, `Confirmation faible (${nf(d.conf * 100, 0)} %) : revoir la cadence de relance de l’agent.`],
      [d.a.missing > 0, `${d.a.missing} ligne(s) sans pub saisie : le bénéfice est surestimé.`],
      [!!due && due.weeks >= 2 && due.due > 0, `L’agence n’a rien reversé depuis ${due?.weeks} semaines (${compact(due?.due ?? 0)} F chez elle).`],
      [late > 0, `${late} expédition(s) en retard vers ce pays.`],
    ]
    return { weeks, prods, stockV, transit, ships: ships.length, wr, stores, alerts: alerts.filter((x) => x[0]).map((x) => x[1]) }
  }, [m, d, cat, ix, P, filters])
  if (!m || !d || !r) return <Drawer open={false} onClose={onClose} title="">{null}</Drawer>
  const ag = agencyOf(cat, m), cost = mc(cat, m), a = d.a, cpa = a.delivered ? a.spend / a.delivered : null, max = a.delivered ? a.margin / a.delivered : null
  const dp = d.pprev ? (d.profit - d.pprev) / Math.abs(d.pprev) : null
  const money = [{ l: 'Sur les comptes', v: d.cash, i: Landmark, c: C.c2 }, { l: 'Chez l’agence', v: d.cour, i: Truck, c: C.c3 }, { l: 'En stock (coût)', v: r.stockV, i: Boxes, c: C.c1 }, { l: 'En transit', v: r.transit, i: Ship, c: 'rgb(var(--c1) / .55)' }]
  const mt = Math.max(1, money.reduce((s, x) => s + Math.max(0, x.v), 0))
  const goOrders = () => { setFilters({ markets: [m] }); onClose(); nav('/commandes') }
  return (
    <Drawer open onClose={onClose} title={<span className="flex items-center gap-3"><span className="text-[30px] leading-none">{flag(m)}</span><span className="flex flex-col"><b className="text-[17px]">{CMAP[m].n}</b><span className="text-[12px] text-muted">{d.on ? 'Marché actif' : 'Marché en pause'} · {P.label} · {P.range}</span></span></span>}>
      <div className="flex flex-col gap-5 p-5">
        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <span className={cx('rounded-full px-2.5 py-1 font-bold', d.score >= 70 ? 'bg-pos/10 text-pos' : d.score >= 45 ? 'bg-warn/15 text-warn' : 'bg-neg/10 text-neg')}>Santé {d.score}/100</span>
          <span className="rounded-full bg-surface2 px-2.5 py-1 font-semibold">{r.stores.map((s) => SMAP[s]?.name).filter(Boolean).join(' · ') || 'aucune boutique'}</span>
          <span className="rounded-full bg-surface2 px-2.5 py-1 font-semibold">{d.prods} produits en vente · {d.tests} tests en cours</span>
        </div>

        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-line">
          {[['CA livré', `${compact(a.revenue)} F`, `${nf(a.delivered)} commandes livrées`], ['Bénéfice', `${compact(d.profit)} F`, dp === null ? 'période d’avant : —' : `${dp >= 0 ? '▲' : '▼'} ${nf(Math.abs(dp) * 100, 0)} % vs période d’avant`], ['Marge', a.revenue ? `${nf((d.profit / a.revenue) * 100, 1)} %` : '—', 'bénéfice ÷ CA livré'], ['CPA réel / max', cpa === null ? '—' : `${compact(cpa)} / ${compact(max ?? 0)} F`, cpa !== null && max !== null ? (cpa > max ? 'au-dessus du CPA max' : 'sous le CPA max') : 'pas de livraison']].map(([l, v, s], i) => (
            <div key={l} className="flex flex-col gap-1 bg-surface p-3.5"><span className="text-[12px] text-muted">{l}</span><b className={cx('tnum text-[22px] leading-tight', i === 1 && d.profit < 0 && 'text-neg', i === 3 && cpa !== null && max !== null && cpa > max && 'text-neg')}>{v}</b><span className={cx('text-[11.5px]', i === 1 && dp !== null ? (dp >= 0 ? 'text-pos' : 'text-neg') : 'text-muted')}>{s}</span></div>))}
        </div>

        <div className="flex flex-col gap-2">
          <span className="flex items-baseline justify-between"><b className="text-[14px]">Des commandes aux livraisons</b><span className="text-[11.5px] text-muted">commandes de la période · livraison = déjà livrées ÷ confirmées</span></span>
          {[['Reçues', a.orders, 1], ['Confirmées', a.confirmed, a.orders ? a.confirmed / a.orders : 0], ['Déjà livrées', a.dcoh, a.orders ? a.dcoh / a.orders : 0]].map(([l, n, f], i) => (
            <div key={l as string} className="grid grid-cols-[86px_1fr_110px] items-center gap-3 text-[12.5px]"><span className="font-semibold">{l}</span>
              <span className="h-5 overflow-hidden rounded-md bg-surface2"><span className="block h-full rounded-md" style={{ width: `${Math.max(2, (f as number) * 100)}%`, background: [C.c1, C.c2, C.c3][i] }} /></span>
              <span className="tnum whitespace-nowrap text-right"><b>{nf(n as number)}</b> <span className="text-muted">{i === 0 ? '' : i === 1 ? `${nf(d.conf * 100, 0)} %` : `${nf(d.deliv * 100, 0)} %`}</span></span></div>))}
        </div>

        <div className="flex flex-col gap-2">
          <span className="flex items-baseline justify-between"><b className="text-[14px]">8 dernières semaines</b><span className="text-[11.5px] text-muted">{wLabel(r.weeks[0]?.w ?? NOW)} → {wLabel(r.weeks[r.weeks.length - 1]?.w ?? NOW)}</span></span>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1 rounded-xl bg-surface2/70 p-3"><span className="text-[11.5px] text-muted">CA livré par semaine</span><Spark data={r.weeks.map((w) => w.rev)} w={220} h={44} color={C.c1} /></div>
            <div className="flex flex-col gap-1 rounded-xl bg-surface2/70 p-3"><span className="text-[11.5px] text-muted">Bénéfice par semaine</span><Spark data={r.weeks.map((w) => w.profit)} w={220} h={44} target={0} color={C.c3} /></div>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <span className="flex items-baseline justify-between"><b className="text-[14px]">L’argent du pays, aujourd’hui</b><b className="tnum text-[14px]">{compact(money.reduce((s, x) => s + x.v, 0))} F</b></span>
          <div className="flex h-3 gap-[2px] overflow-hidden rounded-full">{money.filter((x) => x.v > 0).map((x) => <span key={x.l} style={{ width: `${(x.v / mt) * 100}%`, background: x.c }} />)}</div>
          <div className="grid grid-cols-2 gap-2">{money.map((x) => <span key={x.l} className="flex items-center gap-2.5 rounded-xl bg-surface2/70 px-3 py-2 text-[12px]"><x.i size={16} className="text-muted" /><span className="flex flex-1 flex-col"><span className="text-muted">{x.l}</span><b className="tnum">{compact(x.v)} F</b></span><span className="h-2.5 w-2.5 rounded-sm" style={{ background: x.c }} /></span>)}</div>
        </div>

        <div className="flex flex-col gap-2">
          <span className="flex items-baseline justify-between"><b className="text-[14px]">Produits sur la période</b><span className="text-[11.5px] text-muted">du plus rentable au moins rentable</span></span>
          {r.prods.length ? <div className="flex flex-col divide-y divide-line rounded-xl border border-line">
            {r.prods.slice(0, 6).map((x) => (
              <Link key={x.p.id} to={`/produits/${x.p.id}`} className="grid grid-cols-[30px_1fr_auto_auto] items-center gap-3 px-3 py-2 text-[12.5px] hover:bg-surface2/60">
                <Thumb p={x.p} size={30} /><span className="flex min-w-0 flex-col"><b className="truncate">{x.p.name}</b><span className="text-[11px] text-muted">{nf(x.a.delivered)} livrées · CPA {x.cpa === null ? '—' : `${compact(x.cpa)} / ${compact(x.max ?? 0)} F`}</span></span>
                {x.cpa !== null && x.max !== null ? <span className={cx('rounded-md px-1.5 py-0.5 text-[10.5px] font-bold', x.cpa > x.max ? 'bg-neg/10 text-neg' : 'bg-pos/10 text-pos')}>{x.cpa > x.max ? 'au-dessus' : 'sous le max'}</span> : <span />}
                <b className={cx('tnum', x.profit < 0 && 'text-neg')}>{compact(x.profit)} F</b>
              </Link>))}
            {r.prods.length > 6 && <span className="px-3 py-2 text-[11.5px] text-muted">+ {r.prods.length - 6} autres produits</span>}
          </div> : <p className="text-[12.5px] text-muted">Aucune vente sur la période.</p>}
        </div>

        <div className="grid grid-cols-2 gap-3 text-[12.5px]">
          <div className="flex flex-col gap-1.5 rounded-xl bg-surface2/70 p-3.5"><b className="text-[13px]">Tests produits</b>
            <span><b className="tnum text-[20px]">{r.wr?.rate == null ? '—' : `${nf(r.wr.rate * 100, 0)} %`}</b> <span className="text-muted">win rate</span></span>
            <span className="text-muted">{r.wr ? `${r.wr.winners} gagnant(s) sur ${r.wr.tested} testé(s)` : 'aucun test conclu'} · {d.tests} en cours</span></div>
          <div className="flex flex-col gap-1.5 rounded-xl bg-surface2/70 p-3.5"><b className="text-[13px]">Livraison</b>
            <span className="font-semibold">{ag ? `${ag.name}${ag.kind === 'equipe' ? ' (livreurs maison)' : ''}` : 'Coûts du marché (aucune agence)'}</span>
            <span className="tnum text-muted">{nf(cost.deliv)} F / livraison · {nf(cost.ret)} F / retour · {nf(cost.cod, 1)} % commission</span>
            <span className="text-muted">{r.ships} expédition(s) en route</span></div>
        </div>

        <div className="flex flex-col gap-2">
          <b className="text-[14px]">À surveiller</b>
          {r.alerts.length ? r.alerts.map((t) => <span key={t} className="flex items-start gap-2 rounded-xl bg-warn/10 px-3 py-2 text-[12.5px]"><AlertTriangle size={15} className="mt-0.5 shrink-0 text-warn" />{t}</span>)
            : <span className="flex items-center gap-2 rounded-xl bg-pos/10 px-3 py-2 text-[12.5px]"><CheckCircle2 size={15} className="text-pos" />Rien d’anormal sur la période.</span>}
        </div>

        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          <button onClick={goOrders} className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-navy px-3.5 text-[13px] font-semibold text-white hover:brightness-125"><ShoppingCart size={15} />Voir les commandes du pays</button>
          <Link to="/observatoire" onClick={onClose} className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-line px-3.5 text-[13px] font-medium hover:bg-surface2">Comparer les pays</Link>
          <Link to="/agences" onClick={onClose} className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-line px-3.5 text-[13px] font-medium hover:bg-surface2">Agence et coûts</Link>
        </div>
      </div>
    </Drawer>
  )
}
