import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CartesianGrid, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts'
import { ArrowLeft, CircleAlert, CircleCheck, CircleStop, PackageCheck, Scissors, Truck, X } from 'lucide-react'
import { useApp, useCat } from '../store'
import { CMAP, SMAP } from '../data/mock'
import { productPeriod, LStatus, NW, Shipment, allMoves, key, listingWeek, marginOf, productWeeks, sumRows, trendOf, unitSheet, wDate, wFull, wLabel } from '../data/lifecycle'
import { Button, CountryTag, PageHeader, Select, cx } from '../components/ui'
import { C, HeroKpis, Legend, Panel, TH, TargetBar, TrendChart, BarsChart, Waterfall, compact, nf } from '../components/viz'
import { DPill, ModeIcon, NewShipment, ReceiveShipment, Thumb } from '../components/catalog'
import { TrendChip } from './Products'
import { productHealth } from '../components/prodviz'
import { usePeriodWW } from '../components/period'

const LS_LABEL: Record<LStatus, string> = { test: 'En test', valide: 'Validé · attend le stock', vente: 'En vente', pause: 'En pause', arrete: 'Arrêté' }

export default function ProductCard() {
  const { id = '' } = useParams()
  const { cat, ix, set, fee } = useCat()
  const { toast } = useApp()
  const p = ix.pmap[id]
  const [market, setMarket] = useState('')
  const [store, setStore] = useState('')
  const [ship, setShip] = useState<{ m?: string } | null>(null)
  const [rec, setRec] = useState<Shipment | null>(null)
  const [addId, setAddId] = useState<Record<string, string>>({})
  const ls = cat.listings.filter((l) => l.productId === id && l.status !== 'test')
  const markets = [...new Set(ls.map((l) => l.market))].sort((a, b) => CMAP[b].weight - CMAP[a].weight)
  const stores = [...new Set(ls.map((l) => l.store))]
  const P = usePeriodWW()

  const rows = useMemo(() => p ? productWeeks(cat, ix, id, { market: market || undefined, store: store || undefined }, fee) : [], [cat, ix, id, market, store, fee])
  if (!p) return <PageHeader title="Produit introuvable" sub="Il a peut-être été supprimé." right={<Link to="/produits"><Button><ArrowLeft size={15} />Catalogue</Button></Link>} />

  const full = rows.slice(0, NW - 1)
  const ok = full.filter((r) => r.profit !== null)
  const pf = { market: market || undefined, store: store || undefined }, cur = productPeriod(cat, ix, id, pf, P.ww), prev = productPeriod(cat, ix, id, pf, P.prev.ww)
  const dlt = (a: number, b: number) => (b ? ((a - b) / Math.abs(b)) * 100 : null)
  const trend = trendOf(rows.map((r) => r.delivered))
  const gap: [string, string] = [rows[NW - 2]?.label, rows[NW - 1]?.label]
  const ma = rows.map((r, i) => i < 2 || r.partial ? null : Math.round((rows[i].delivered + rows[i - 1].delivered + rows[i - 2].delivered) / 3 * 10) / 10)
  const hasSales = cur.delivered > 0 || prev.delivered > 0

  // Pub et livraisons : régression simple sur les semaines complètes avec pub saisie
  const pts = full.filter((r) => r.spend !== null && r.spend > 0).map((r) => ({ x: r.spend!, y: r.delivered, label: wFull(r.week), d: wDate(r.week) }))
  const reg = (() => {
    if (pts.length < 4) return null
    const mx = pts.reduce((s, q) => s + q.x, 0) / pts.length, my = pts.reduce((s, q) => s + q.y, 0) / pts.length
    const sxy = pts.reduce((s, q) => s + (q.x - mx) * (q.y - my), 0), sxx = pts.reduce((s, q) => s + (q.x - mx) ** 2, 0), syy = pts.reduce((s, q) => s + (q.y - my) ** 2, 0)
    const b = sxx ? sxy / sxx : 0, a = my - b * mx, r = sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0
    const xs = pts.map((q) => q.x)
    return { a, b, r, x0: Math.min(...xs), x1: Math.max(...xs) }
  })()
  const per10k = reg ? reg.b * 10000 : 0
  const marginal = per10k > 0 ? 10000 / per10k : Infinity

  // Trésorerie du produit (cumul) : ventes encaissées − livraison − pub − stock acheté
  const recs = cat.shipments.filter((s) => s.productId === id && (!market || s.market === market))
  const accM = Object.fromEntries(cat.accounts.map((a) => [a.id, a.market]))
  const prodMoves = allMoves(cat).filter((m) => m.productId === id && (m.kind === 'pub_test' || m.kind === 'autre') && (!market || accM[m.account] === market))
  const cash = (() => { let c = 0; return rows.map((r, i) => {
    const w0 = r.week, w1 = i < NW - 1 ? rows[i + 1].week : Infinity
    const inW = (t: number) => (i === 0 ? t < w1 : t >= w0 && t < w1)
    const stockOut = recs.reduce((a, s) => a + (inW(s.createdAt) ? s.units * s.unitPrice : 0) + (s.rec && inW(s.rec.at) ? s.rec.shipCost : 0), 0)
    const other = prodMoves.filter((m) => inW(m.at)).reduce((a, m) => a + m.amount, 0)
    c += r.revenue - r.delivery - r.returns - r.cod - (r.spend ?? 0) - (store ? 0 : stockOut) + (store ? 0 : other)
    return { label: r.label, cash: Math.round(c) } }) })()
  const lastCash = cash[cash.length - 1]?.cash ?? 0
  const crossed = cash.findIndex((x, i) => i > 0 && x.cash >= 0 && cash[i - 1].cash < 0)
  const weekly = cur.delivered ? (cur.revenue - cur.delivery - cur.spend) / 4 : 0

  // Décision
  const last2 = full.slice(-2).filter((r) => r.cpa !== null)
  const cpa2 = last2.length ? last2.reduce((s, r) => s + r.spend!, 0) / Math.max(1, last2.reduce((s, r) => s + r.delivered, 0)) : cur.cpa
  const perMarket = markets.filter((m) => !market || m === market).map((m) => {
    const st = cat.stock[key(id, m)] ?? 0, a = ix.avg3(key(id, m)), pend = ix.pending(key(id, m))
    return { m, s: ix.state(id, m), st, a, cover: a > 0 ? st / a : null, pend }
  })
  const lowCover = perMarket.filter((x) => (x.s === 'recommander' || x.s === 'rupture') && !x.pend.length)
  const decision = !hasSales ? { kind: 'attente', title: perMarket.some((x) => x.st > 0) ? 'Stock reçu, ventes à venir' : 'Pas encore de ventes', tone: 'info', icon: Truck, why: [perMarket.some((x) => x.st > 0) ? 'Le stock est arrivé : les ventes et la rentabilité apparaîtront ici dès les premières livraisons, semaine après semaine.' : 'Le produit attend son premier stock : crée l’expédition, puis réceptionne-la pour démarrer les ventes.'] }
    : (cur.profit < 0 || cpa2 > cur.breakeven) && trend.kind === 'baisse' ? { kind: 'couper', title: 'Couper ou retravailler', tone: 'neg', icon: Scissors, why: [`Livraisons en baisse de ${nf(Math.abs(trend.delta ?? 0), 0)} % sur 3 semaines`, `CPA réel des 2 dernières semaines : ${nf(cpa2)} F, au-dessus du CPA max de ${nf(cur.breakeven)} F : chaque vente fait perdre de l’argent`, cur.profit < 0 ? `Bénéfice négatif sur 4 semaines (${nf(cur.profit)} F)` : `Bénéfice sur 4 semaines encore positif (${nf(cur.profit)} F), mais il fond`, 'Ne pas recommander de stock : écouler ce qui reste, ou relancer avec une nouvelle créa']}
    : trend.kind === 'baisse' || cpa2 > cur.breakeven * 0.85 ? { kind: 'surveiller', title: 'Surveiller : le produit s’essouffle', tone: 'warn', icon: CircleAlert, why: [trend.kind === 'baisse' ? `Livraisons −${nf(Math.abs(trend.delta ?? 0), 0)} % sur 3 semaines` : 'Livraisons stables', `CPA réel des 2 dernières semaines : ${nf(cpa2)} F pour un CPA max de ${nf(cur.breakeven)} F`, 'Tester une nouvelle créa avant de recommander', lowCover.length ? `Stock bas en ${lowCover.map((x) => x.m).join(', ')} : recommander petit` : 'Stock suffisant pour l’instant'] }
    : lowCover.length ? { kind: 'recommander', title: 'Recommander du stock', tone: 'pos', icon: PackageCheck, why: [`Rentable : ${nf(cur.profit)} F de bénéfice sur la période`, `${trend.kind === 'hausse' ? `Livraisons en hausse (+${nf(trend.delta ?? 0, 0)} %)` : 'Livraisons stables'}`, ...lowCover.map((x) => `${CMAP[x.m].n} : ${x.st <= 0 ? 'rupture' : `${nf(x.cover ?? 0, 1)} semaines de stock`}`)] }
    : { kind: 'continuer', title: 'Continuer', tone: 'pos', icon: CircleCheck, why: [`Rentable : ${nf(cur.profit)} F sur la période`, `CPA réel ${nf(cur.cpa)} F, CPA max ${nf(cur.breakeven)} F`, 'Stock suffisant dans tous les marchés'] }
  const toneCls: Record<string, string> = { neg: 'bg-neg/10 text-neg', warn: 'bg-warn/15 text-warn', pos: 'bg-pos/10 text-pos', info: 'bg-info/10 text-info' }
  const U = cur.delivered || 1
  const COLS = '86px repeat(9, minmax(64px,1fr))'
  const shipments = cat.shipments.filter((s) => s.productId === id && (!market || s.market === market)).sort((a, b) => b.createdAt - a.createdAt)

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <Thumb p={p} size={64} />
          <div className="flex flex-col gap-1">
            <Link to="/produits" className="inline-flex items-center gap-1 text-[12px] font-semibold text-muted hover:text-ink"><ArrowLeft size={13} />Catalogue</Link>
            <h1 className="flex flex-wrap items-center gap-2.5 text-[26px] font-bold leading-tight tracking-tight">{p.name}{(() => { const h = productHealth({ delivered: cur.delivered, spend: cur.spend, cpa: cur.cpa, max: cur.breakeven, profit: cur.profit, trend: trend.kind }); return <span title={h.tip} className={cx('rounded-full px-2.5 py-0.5 text-[12.5px] font-bold', h.cls)}>{h.label}</span> })()}</h1>
            <span className="text-[13px] text-muted">{p.niche} · {stores.map((s) => SMAP[s].name).join(', ')} · prix {nf(p.price)} FCFA</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select label="Marché" value={market} onChange={setMarket} options={[['', 'Tous les marchés'], ...markets.map((m) => [m, CMAP[m].n] as [string, string])]} />
          <Select label="Boutique" value={store} onChange={setStore} options={[['', 'Toutes les boutiques'], ...stores.map((s) => [s, SMAP[s].name] as [string, string])]} />
          <Button variant="primary" onClick={() => setShip({ m: market || undefined })}><Truck size={15} />Créer une expédition</Button>
        </div>
      </div>

      <HeroKpis vs={P.vs} items={[
        { label: 'Bénéfice net', info: 'CA livré − achat − transport − livraison − pub, sur la période choisie dans les filtres (semaines dont la pub est saisie).', v: compact(cur.profit), u: 'FCFA', spark: full.map((r) => r.profit), sparkColor: cur.profit < 0 ? C.neg : C.c1, delta: dlt(cur.profit, prev.profit) },
        { label: 'Unités livrées', v: nf(cur.delivered), spark: full.map((r) => r.delivered), delta: dlt(cur.delivered, prev.delivered) },
        { label: 'CPA réel', info: 'Dépense pub ÷ unités livrées. Le vrai coût pour obtenir une vente encaissée.', v: nf(cur.cpa), u: 'F', spark: full.map((r) => r.cpa), invert: true, delta: dlt(cur.cpa, prev.cpa), sub: `CPA max : ${nf(cur.breakeven)} F` },
        { label: 'Dépense pub', v: compact(cur.spend), u: 'FCFA', spark: full.map((r) => r.spend), delta: dlt(cur.spend, prev.spend), sub: `CPL ${nf(cur.orders ? cur.spend / cur.orders : 0)} F · ${nf(cur.orders)} commandes` },
      ]} />

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="Courbe d’essoufflement" sub="unités livrées par semaine" right={<TrendChip t={trend} />}
          foot="La ligne pointillée lisse les à-coups (moyenne des 3 dernières semaines). Quand elle descend 3 semaines de suite, le produit s’essouffle : nouvelle créa, nouveau marché, ou on arrête de recommander. Zone hachurée : semaine en cours, pas encore terminée.">
          <Legend items={[{ label: 'Livrés', color: C.c1, kind: 'square' }, { label: 'Moyenne 3 semaines', color: C.c3, kind: 'line' }, { label: 'Semaine en cours', kind: 'hatch' }]} />
          <TrendChart height={230} gap={gap} data={rows.map((r, i) => ({ label: r.label, livres: r.delivered, moy: ma[i] }))} series={[{ key: 'livres', name: 'Livrés', color: C.c1, kind: 'area' }, { key: 'moy', name: 'Moyenne 3 sem.', color: C.c3, kind: 'line' }]} tipFmt={(v) => nf(v, 0)} />
        </Panel>
        <Panel title="CPA réel face au CPA max" sub="FCFA par commande livrée"
          foot="CPA max = prix − achat − transit − livraison (− retours et commission) : ce qu’on peut payer en pub pour une commande livrée sans perdre d’argent. Au-dessus, chaque vente coûte de l’argent. Semaine sans point : pub pas encore saisie.">
          <Legend items={[{ label: 'CPA réel', color: C.c1, kind: 'dot' }, { label: 'CPA max', color: C.c3, kind: 'line' }]} />
          <TrendChart height={230} data={full.map((r) => ({ label: r.label, cpa: r.cpa === null ? null : Math.round(r.cpa), seuil: r.breakeven === null ? null : Math.round(r.breakeven) }))} series={[{ key: 'cpa', name: 'CPA réel', color: C.c1, kind: 'dots' }, { key: 'seuil', name: 'CPA max', color: C.c3, kind: 'line' }]} yFmt={compact} tipFmt={(v) => `${nf(v)} F`} />
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="Pub face au CA livré, et ROAS" sub="FCFA par semaine · la pub vient de la saisie de la semaine" right={<Link to="/saisie" className="text-[12.5px] font-semibold text-brandink hover:underline">Saisir la pub</Link>}
          foot={`Sur la période : ${nf(cur.revenue ? (cur.spend / cur.revenue) * 100 : 0, 0)} % du CA livré part en pub (${nf(cur.spend ? cur.revenue / cur.spend : 0, 1)} F de CA pour 1 F de pub). Quand les barres de pub montent et que le CA ne suit plus, le produit s’essouffle.`}>
          <Legend items={[{ label: 'CA livré', color: C.c2, kind: 'square' }, { label: 'Pub', color: C.c3, kind: 'square' }]} />
          <BarsChart height={170} data={full.map((r) => ({ label: r.label, ca: Math.round(r.revenue), pub: r.spend }))} series={[{ key: 'ca', name: 'CA livré', color: C.c2 }, { key: 'pub', name: 'Pub', color: C.c3 }]} yFmt={compact} tipFmt={(v) => `${nf(v)} F`} />
          <Legend items={[{ label: 'ROAS (CA livré ÷ pub)', color: C.c2, kind: 'line' }, { label: 'ROAS minimum', color: C.neg, kind: 'dash' }]} />
          <TrendChart height={150} data={full.map((r) => ({ label: r.label, roas: r.spend ? Math.round((r.revenue / r.spend) * 10) / 10 : null, min: r.margin > 0 ? Math.round((r.revenue / r.margin) * 10) / 10 : null }))} series={[{ key: 'roas', name: 'ROAS', color: C.c2, kind: 'line' }, { key: 'min', name: 'ROAS minimum', color: C.neg, kind: 'line' }]} tipFmt={(v) => `× ${nf(v, 1)}`} yFmt={(v) => `×${nf(v, 0)}`} />
          {full.some((r) => r.missing > 0 && r.orders > 0) && <p className="text-[12px] text-warn">Pub non saisie pour {full.filter((r) => r.missing > 0 && r.orders > 0).map((r) => r.label).join(', ')} : bénéfice et CPA incomplets ces semaines-là.</p>}
        </Panel>
        <Panel title="Dépenser plus fait-il livrer plus ?" sub="chaque point est une semaine"
          foot={reg ? `Lecture : la pente de la droite indique combien de livraisons en plus rapportent 10 000 F de pub en plus. Si une livraison « en plus » coûte plus que le CPA max (${nf(cur.breakeven)} F), augmenter le budget fait perdre de l’argent.` : 'Il faut au moins 4 semaines avec pub saisie pour lire la tendance.'}>
          <div className="grid gap-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <div style={{ height: 230 }}>
              <ResponsiveContainer>
                <ScatterChart margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid stroke="rgb(var(--line))" />
                  <XAxis type="number" dataKey="x" name="Pub" tickFormatter={compact} tick={{ fontSize: 11.5, fill: 'rgb(var(--muted))' }} axisLine={false} tickLine={false} domain={['auto', 'auto']} label={{ value: 'pub / semaine', position: 'insideBottomRight', offset: -2, fontSize: 11, fill: 'rgb(var(--muted))' }} />
                  <YAxis type="number" dataKey="y" name="Livrés" width={36} tick={{ fontSize: 11.5, fill: 'rgb(var(--muted))' }} axisLine={false} tickLine={false} domain={[0, 'auto']} />
                  <ZAxis range={[70, 70]} />
                  {reg && <ReferenceLine segment={[{ x: reg.x0, y: Math.max(0, reg.a + reg.b * reg.x0) }, { x: reg.x1, y: Math.max(0, reg.a + reg.b * reg.x1) }]} stroke={C.c3} strokeWidth={2} strokeDasharray="5 4" ifOverflow="extendDomain" />}
                  <Tooltip cursor={false} content={({ active, payload }: any) => active && payload?.length ? <div className="rounded-xl border border-line bg-surface px-3 py-2 text-[12px] shadow-lg"><b>{payload[0].payload.label}</b><div className="text-muted">{payload[0].payload.d}</div><div className="tnum text-muted">Pub {nf(payload[0].payload.x)} F · {payload[0].payload.y} livrés</div></div> : null} />
                  <Scatter data={pts.slice(0, -3)} fill={C.c1} fillOpacity={0.35} isAnimationActive={false} />
                  <Scatter data={pts.slice(-3)} fill={C.c1} stroke="rgb(var(--surface))" strokeWidth={2} isAnimationActive={false} />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
            <div className="flex flex-col justify-center gap-3 text-[13px]">
              <Legend items={[{ label: '3 dernières semaines', color: C.c1, kind: 'dot' }, { label: 'Semaines plus anciennes', color: 'rgb(var(--c1) / .35)', kind: 'dot' }, { label: 'Tendance', color: C.c3, kind: 'dash' }]} />
              {reg ? <>
                <div className="flex flex-col"><span className="text-[12px] text-muted">+10 000 F de pub par semaine</span><b className="tnum text-[20px]">{per10k > 0 ? `≈ +${nf(per10k, 1)} livrés` : 'aucun livré en plus'}</b></div>
                <div className="flex flex-col"><span className="text-[12px] text-muted">Coût d’une livraison « en plus »</span><b className={cx('tnum text-[20px]', marginal > cur.breakeven && 'text-neg')}>{isFinite(marginal) ? `${nf(marginal)} F` : '—'}</b><span className="text-[11.5px] text-muted">CPA max : {nf(cur.breakeven)} F</span></div>
                <p className="rounded-lg bg-surface2 p-2.5 text-[12.5px]">{per10k <= 0 ? 'Dépenser plus n’a pas fait livrer plus : le budget peut baisser sans perdre de ventes.' : marginal > cur.breakeven ? 'Le budget est au-delà du bon niveau : les dernières livraisons achetées coûtent plus que ce qu’elles rapportent.' : Math.abs(reg.r) < 0.4 ? 'Lien faible entre budget et livraisons : d’autres choses jouent (créa, stock, livreurs).' : 'Quand on dépense plus, on livre plus, et ça reste rentable : il y a de la marge pour monter le budget.'}</p>
              </> : <p className="text-muted">Pas assez de semaines avec de la pub saisie.</p>}
            </div>
          </div>
        </Panel>
      </div>

      <div className="grid items-stretch gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Panel title="Où part l’argent d’une commande livrée" sub={`moyenne de la période · ${nf(cur.delivered ? cur.units / cur.delivered : 1, 2)} unité par commande${market ? ` · ${CMAP[market].n}` : ''}`}
          foot={hasSales && `Encaissé ${nf(cur.price)} F par commande. Achat ${nf(cur.purchase / U)} F et transit ${nf(cur.ship / U)} F (coût par unité × unités de la commande, tiré des expéditions reçues). Livraison et retours ${nf((cur.delivery + cur.returns + cur.cod) / U)} F (par commande, pas par unité). Pub ${nf(cur.cpa)} F. Reste ${nf(cur.profit / U)} F. Vue à l’unité : l’achat et le transit sont déjà sortis de la trésorerie, ils ne sont pas redéduits.`}>
          {hasSales ? <Waterfall height={190} steps={[{ label: 'Encaissé', v: cur.price, kind: 'total' }, { label: 'Achat', v: cur.purchase / U, kind: 'minus' }, { label: 'Transit', v: cur.ship / U, kind: 'minus' }, { label: 'Livraison et retours', v: (cur.delivery + cur.returns + cur.cod) / U, kind: 'minus' }, { label: 'Pub (CPA réel)', v: cur.cpa, kind: 'minus' }, { label: 'Bénéfice', v: cur.profit / U, kind: 'result' }]} />
            : <p className="py-10 text-center text-[13px] text-muted">Pas encore de ventes sur ce périmètre.</p>}
        </Panel>
        <Panel title="Que faire de ce produit ?" sub="suggestion, la décision reste la tienne">
          <div className="flex flex-col gap-3">
            <div className={cx('flex items-center gap-3 rounded-xl p-3.5', toneCls[decision.tone])}><decision.icon size={20} /><b className="text-[15px]">{decision.title}</b></div>
            <ul className="flex flex-col gap-1.5 text-[13px]">{decision.why.map((w) => <li key={w} className="flex gap-2"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-muted" />{w}</li>)}</ul>
            <div className="flex flex-col gap-1.5 border-t border-line pt-3">
              {perMarket.map((x) => (
                <div key={x.m} className="flex items-center gap-2 text-[12.5px]">
                  <CountryTag c={x.m} /><DPill s={x.s} /><span className="flex-1 text-muted">{x.s === 'a_commander' ? 'aucun stock commandé' : x.s === 'transit' ? `${nf(x.pend.reduce((s, q) => s + q.units, 0))} unités en route` : `${nf(x.st)} en stock${x.cover !== null ? ` · ${nf(x.cover, 1)} sem.` : ''}${x.pend.length ? ` · +${nf(x.pend.reduce((s, q) => s + q.units, 0))} en route` : ''}`}</span>
                  {(x.s === 'recommander' || x.s === 'rupture' || x.s === 'a_commander') && !x.pend.length && <Button size="sm" onClick={() => setShip({ m: x.m })}><Truck size={13} />Commander</Button>}
                </div>
              ))}
            </div>
          </div>
        </Panel>
      </div>

      <Panel title="CPA max par pays" sub="ce qu’on peut payer en pub pour une commande livrée sans perdre d’argent" foot="CPA max = prix − achat − transit − livraison − retours (part des colis refusés) − commission d’encaissement. Estimé : avec les tarifs du transitaire et les coûts du pays. Réel : sur les 4 dernières semaines, avec le vrai coût des expéditions reçues et les unités en plus.">
        <div className="-mx-2 overflow-x-auto"><div className="min-w-[860px] px-2">
          <div className="grid items-center gap-3 border-b border-line pb-2.5" style={{ gridTemplateColumns: 'minmax(130px,1fr) repeat(6, minmax(70px,.7fr)) minmax(200px,1.4fr)' }}><TH>Pays</TH><TH right>Prix</TH><TH right>Achat</TH><TH right>Transit</TH><TH right>Livraison</TH><TH right>Retours + comm.</TH><TH right>CPA max estimé</TH><TH>CPA réel / CPA max réel</TH></div>
          {markets.filter((m) => !market || m === market).map((m) => { const u = unitSheet(cat, p, m), r4 = sumRows(productWeeks(cat, ix, id, { market: m, store: store || undefined }).slice(NW - 5, NW - 1))
            return (
              <div key={m} className="grid items-center gap-3 border-b border-line py-2 text-[13px] tnum last:border-0" style={{ gridTemplateColumns: 'minmax(130px,1fr) repeat(6, minmax(70px,.7fr)) minmax(200px,1.4fr)' }}>
                <span className="flex items-center gap-2"><CountryTag c={m} />{CMAP[m].n}</span><span className="text-right">{nf(p.price)}</span><span className="text-right text-muted">−{nf(u.purchase)}</span><span className="text-right text-muted">−{nf(u.transit)}</span><span className="text-right text-muted">−{nf(u.deliv)}</span><span className="text-right text-muted">−{nf(u.ret + u.cod)}</span><b className="text-right">{nf(u.margin)}</b>
                <span>{r4.delivered && r4.spend ? <TargetBar value={r4.cpa} target={r4.breakeven} higherIsBetter={false} fmt={(v) => nf(v)} w={70} /> : <span className="text-[12px] text-muted">pas encore de ventes</span>}</span>
              </div>
            ) })}
        </div></div>
      </Panel>

      <Panel title="Point mort du produit" sub={`argent sorti pour le stock face à l’argent qui rentre${store ? ' · sans le stock (partagé entre boutiques)' : ''}`}
        right={<span className={cx('rounded-full px-2.5 py-1 text-[12px] font-semibold', lastCash >= 0 ? 'bg-pos/10 text-pos' : 'bg-warn/15 text-warn')}>{lastCash >= 0 ? (crossed > 0 ? `Remboursé depuis ${cash[crossed].label}` : 'Investissement remboursé') : `Reste ${compact(-lastCash)} F à récupérer${weekly > 0 ? ` · ≈ ${nf(-lastCash / weekly, 0)} sem.` : ''}`}</span>}
        foot="Cumul semaine par semaine, en argent réel : ventes encaissées − livraison − pub − tests et créas du produit − stock acheté (achat à la commande, transit à la réception). La courbe plonge à chaque arrivage puis remonte avec les ventes. Au-dessus de zéro, le produit a remboursé tout ce qu’on y a mis.">
        <TrendChart height={220} data={cash} series={[{ key: 'cash', name: 'Trésorerie du produit', color: C.c1, kind: 'area' }]} yDomain={['auto', 'auto']} yFmt={compact} tipFmt={(v) => `${nf(v)} F`} refs={[{ y: 0, color: 'rgb(var(--muted))', label: 'point mort' }]} />
      </Panel>

      <Panel title="Vert ou rouge, par marché" sub="marge après pub, semaine par semaine" foot="Vert : la semaine a rapporté dans ce marché. Rouge : elle a coûté. Hachuré : pub pas encore saisie. Survole une case pour le montant.">
        <div className="overflow-x-auto"><div style={{ minWidth: 130 + NW * 50 }}>
          <div className="grid gap-1 pb-1" style={{ gridTemplateColumns: `130px repeat(${NW}, minmax(46px,1fr))` }}><span />{ix.W.map((w) => <span key={w} title={wDate(w)} className="text-center text-[11px] font-semibold text-muted">{wLabel(w)}</span>)}</div>
          {markets.filter((m) => !market || m === market).map((m) => (
            <div key={m} className="grid items-center gap-1 pb-1" style={{ gridTemplateColumns: `130px repeat(${NW}, minmax(46px,1fr))` }}>
              <span className="flex items-center gap-1.5 text-[12.5px]"><CountryTag c={m} /><span className="truncate">{CMAP[m].n}</span></span>
              {ix.W.map((w, i) => { let pr = 0, any = false, ok = true
                ls.filter((l) => l.market === m && (!store || l.store === store)).forEach((l) => { const e = listingWeek(cat, ix, l, w); if (!e || !e.active) return; any = true; if (!e.complete) ok = false; pr += marginOf(e) - e.spend })
                const st = i === NW - 1 ? 'cur' : !any ? 'none' : !ok ? 'missing' : pr >= 0 ? 'pos' : 'neg'
                return <span key={w} title={`${wFull(w)}${st === 'pos' || st === 'neg' ? ` · ${nf(pr)} F` : ''}`} className={cx('tnum flex h-8 items-center justify-center rounded-md text-[10.5px] font-bold', st === 'pos' ? 'bg-pos/15 text-pos' : st === 'neg' ? 'bg-neg/15 text-neg' : st === 'missing' ? 'hatch ring-1 ring-inset ring-line' : 'bg-surface2/60')}>{st === 'pos' || st === 'neg' ? compact(pr) : ''}</span> })}
            </div>
          ))}
        </div></div>
      </Panel>

      <Panel title="Rentabilité semaine par semaine" sub={`${market ? CMAP[market].n : 'tous les marchés'}${store ? ` · ${SMAP[store].name}` : ''} · FCFA`}
        foot="CPL = pub ÷ commandes. CPA réel = pub ÷ livrés. Seuil = ce qu’on peut payer en pub par livraison sans perdre d’argent. Une commande compte dans la semaine où elle a été livrée (du mercredi au mardi). La semaine en cours n’est pas terminée.">
        <div className="-mx-2 overflow-x-auto"><div className="min-w-[980px] px-2">
          <div className="grid items-center gap-3 border-b border-line pb-2.5" style={{ gridTemplateColumns: COLS }}>
            <TH>Semaine</TH><TH right>Pub</TH><TH right>Commandes</TH><TH right>CPL</TH><TH right>Livrées · unités</TH><TH right>Taux livr.</TH><TH right>CPA réel</TH><TH right>CPA max</TH><TH right>Marge av. pub</TH><TH right>Bénéfice net</TH>
          </div>
          {[...rows].reverse().map((r) => (
            <div key={r.week} className={cx('grid items-center gap-3 border-b border-line py-2 text-[13px] tnum last:border-0', r.partial && 'hatch')} style={{ gridTemplateColumns: COLS }}>
              <span className="font-semibold">{wFull(r.week)}<span className="block text-[10.5px] font-normal text-muted">{r.partial ? 'en cours' : wDate(r.week)}</span></span>
              <span className="text-right">{r.spend === null ? (r.orders > 0 && !r.partial ? <Link to="/saisie" className="text-[12px] font-semibold text-warn hover:underline">à saisir</Link> : '—') : nf(r.spend)}</span>
              <span className="text-right">{nf(r.orders)}</span>
              <span className="text-right">{r.cpl === null ? '—' : nf(r.cpl)}</span>
              <span className="text-right font-semibold">{nf(r.delivered)}<span className="font-normal text-muted"> · {nf(r.units)}</span></span>
              <span className="text-right">{r.confirmed ? `${nf((r.dcoh / r.confirmed) * 100, 0)} %` : '—'}</span>
              <span className={cx('text-right', r.cpa !== null && r.breakeven !== null && r.cpa > r.breakeven && 'font-semibold text-neg')}>{r.cpa === null ? '—' : nf(r.cpa)}</span>
              <span className="text-right text-muted">{r.breakeven === null ? '—' : nf(r.breakeven)}</span>
              <span className="text-right">{nf(r.margin)}</span>
              <span className={cx('text-right font-semibold', r.profit !== null && r.profit < 0 && 'text-neg')}>{r.profit === null ? '—' : nf(r.profit)}</span>
            </div>
          ))}
        </div></div>
      </Panel>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Panel title="Expéditions de ce produit" sub={`${shipments.length} au total`} right={<Link to="/expeditions" className="text-[12.5px] font-semibold text-brandink hover:underline">Toutes les expéditions</Link>}>
          <div className="flex flex-col divide-y divide-line">
            {shipments.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center gap-2.5 py-2.5 text-[13px]">
                <b className="font-mono text-[12px]">{s.id}</b><span className="inline-flex items-center gap-1 text-muted"><ModeIcon m={s.mode} />{s.origin} →</span><CountryTag c={s.market} />
                <span className="tnum text-muted">{nf(s.rec ? s.rec.units - s.rec.defective : s.units)} u.</span>
                <span className="flex-1 text-[12px] text-muted">{s.rec ? `reçue le ${new Date(s.rec.at).toLocaleDateString('fr-FR')} · revient ${nf((s.rec.purchase + s.rec.shipCost) / Math.max(1, s.rec.units - s.rec.defective))} F/u` : `arrivée prévue le ${new Date(s.eta).toLocaleDateString('fr-FR')}`}</span>
                {s.status === 'recue' ? <span className="rounded-md bg-pos/10 px-2 py-0.5 text-[11.5px] font-semibold text-pos">Reçue</span> : <Button size="sm" onClick={() => setRec(s)}><PackageCheck size={13} />Réceptionner</Button>}
              </div>
            ))}
            {!shipments.length && <p className="py-4 text-[13px] text-muted">Aucune expédition pour l’instant.</p>}
          </div>
        </Panel>
        <Panel title="Fiches boutique × marché" sub="identifiants Shopify, prix et statut" foot="Les identifiants Shopify servent à reconnaître le produit dans le webhook, même si le nom diffère d’une boutique à l’autre.">
          <div className="flex flex-col gap-2">
            {ls.filter((l) => (!market || l.market === market) && (!store || l.store === store)).map((l) => (
              <div key={l.id} className="flex flex-col gap-2 rounded-xl border border-line p-3">
                <div className="flex flex-wrap items-center gap-2"><CountryTag c={l.market} /><b className="text-[13px]">{SMAP[l.store].name}</b><span className="tnum text-[12.5px] text-muted">· {nf(l.price)} F</span><span className="flex-1" />
                  <Select label="Statut de la fiche" value={l.status} onChange={(v) => { set((c) => ({ ...c, listings: c.listings.map((x) => x.id === l.id ? { ...x, status: v as LStatus, since: Date.now() } : x) })); toast(`${SMAP[l.store].name} · ${CMAP[l.market].n} : ${LS_LABEL[v as LStatus].toLowerCase()}`) }}
                    options={(['valide', 'vente', 'pause', 'arrete'] as LStatus[]).map((k) => [k, LS_LABEL[k]])} /></div>
                <div className="flex flex-wrap items-center gap-1.5 text-[12px]"><span className="text-muted">IDs Shopify :</span>
                  {l.shopifyIds.map((sid) => <span key={sid} className="inline-flex items-center gap-1 rounded-md bg-side px-2 py-0.5 font-mono text-[11.5px] text-white">{sid}<button aria-label={`Retirer ${sid}`} onClick={() => set((c) => ({ ...c, listings: c.listings.map((x) => x.id === l.id ? { ...x, shopifyIds: x.shopifyIds.filter((y) => y !== sid) } : x) }))}><X size={11} /></button></span>)}
                  <input aria-label="Ajouter un identifiant Shopify" value={addId[l.id] || ''} onChange={(e) => setAddId({ ...addId, [l.id]: e.target.value.replace(/\D/g, '') })} onKeyDown={(e) => { if (e.key === 'Enter' && addId[l.id]) { set((c) => ({ ...c, listings: c.listings.map((x) => x.id === l.id ? { ...x, shopifyIds: [...x.shopifyIds, addId[l.id]] } : x) })); setAddId({ ...addId, [l.id]: '' }) } }} placeholder="+ ajouter (Entrée)" className="w-36 rounded-md border border-line bg-transparent px-2 py-0.5 font-mono text-[11.5px] outline-none focus:border-brand" />
                </div>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {ship && <NewShipment open pid={id} market={ship.m} onClose={() => setShip(null)} />}
      {rec && <ReceiveShipment s={rec} onClose={() => setRec(null)} />}
    </>
  )
}
