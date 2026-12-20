import { AfricaMap } from '../components/AfricaMap'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PolarAngleAxis, PolarGrid, Radar, RadarChart, ResponsiveContainer } from 'recharts'
import { AlertTriangle, ArrowRight, ChevronRight, CircleAlert, CircleCheck, CircleX, Flame, Landmark, Megaphone, MessageCircle, Package, PhoneOff, Ship, TrendingUp, Truck, Clock, PackageX } from 'lucide-react'
import { NOW, useApp, useCat, useOrders } from '../store'
import { DAY_MS } from '../data/mock'
import { DS, NW, allMoves, balance, key, lateDays, listingWeek, marginOf, moneyMap, testStats, trendOf, wLabel } from '../data/lifecycle'
import { matured, rates } from '../lib/analytics'
import { Drawer, PageHeader, cx } from '../components/ui'
import { BarsChart, C, Spark, TrendChart, compact, nf } from '../components/viz'
import { LVC, Lvl, MiniBars, Ring, SegBar, lvlOfScore } from '../components/gamify'

type Issue = { lvl: Lvl; text: string; to: string }
type Pole = { id: string; name: string; icon: any; to: string; key: string; keyLabel: string; kpis: [string, string, Lvl?][]; issues: Issue[]; viz: React.ReactNode; detail: React.ReactNode }
const SC: Record<Lvl, number> = { ok: 100, warn: 60, crit: 20 }
const LVI: Record<Lvl, any> = { ok: CircleCheck, warn: CircleAlert, crit: CircleX }
const scoreOf = (p: Pole) => { const k = p.kpis.filter((x) => x[2]).map((x) => SC[x[2]!]); const base = k.length ? k.reduce((a, b) => a + b, 0) / k.length : 100; return Math.max(5, Math.round(base - p.issues.filter((i) => i.lvl === 'crit').length * 8)) }
const LEVEL = (s: number) => (s >= 85 ? 'Excellente forme' : s >= 70 ? 'Bonne forme' : s >= 50 ? 'Fragile' : 'En crise')

export default function Health() {
  const { state } = useApp()
  const { cat, ix } = useCat()
  const all = useOrders({ ignorePeriod: true })
  const goals = state.settings.goals
  const [open, setOpen] = useState<string | null>(null)

  const { poles, chips, streak } = useMemo(() => {
    const now = NOW
    const day = (d: number) => all.filter((o) => o.createdAt >= now - (d + 1) * DAY_MS && o.createdAt < now - d * DAY_MS)
    const last7 = all.filter((o) => o.createdAt > now - 7 * DAY_MS)
    const r = rates(last7)
    const confDaily = Array.from({ length: 14 }, (_, i) => { const x = rates(day(13 - i)); return x.n ? Math.round(x.confR) : null })
    const delivDaily = Array.from({ length: 14 }, (_, i) => { const x = rates(day(17 - i)); return x.n ? Math.round(x.delivR) : null })
    const delivR = rates(matured(all.filter((o) => o.createdAt > now - 21 * DAY_MS))).delivR
    const full = ix.W.slice(0, NW - 1), lw = ix.W[NW - 2], pw = ix.W[NW - 3]
    const lab = full.map((w) => wLabel(w))

    // Confirmation
    const waDown = state.sessions.filter((s) => s.status !== 'connecte')
    const conf: Pole = { id: 'conf', name: 'Confirmation', icon: MessageCircle, to: '/commandes', key: `${nf(r.confR, 0)} %`, keyLabel: 'confirmées · 7 j', kpis: [
      ['Confirmation', `${nf(r.confR, 1)} %`, r.confR < goals.conf - 5 ? 'crit' : r.confR < goals.conf ? 'warn' : 'ok'], ['Injoignables', `${nf(r.unrR, 1)} %`, r.unrR > 18 ? 'warn' : 'ok'], ['Numéros coupés', nf(waDown.length), waDown.length ? 'crit' : 'ok']], issues: [],
      viz: <MiniBars data={confDaily} color={C.c1} goal={goals.conf} />,
      detail: <TrendChart height={220} data={confDaily.map((v, i) => ({ label: `J-${13 - i}`, v }))} series={[{ key: 'v', name: 'Confirmation', color: C.c1, kind: 'area' }]} yDomain={[0, 100]} yFmt={(v) => `${v} %`} tipFmt={(v) => `${v} %`} refs={[{ y: goals.conf, color: 'rgb(var(--muted))', label: `objectif ${goals.conf} %` }]} /> }
    if (r.confR < goals.conf) conf.issues.push({ lvl: r.confR < goals.conf - 5 ? 'crit' : 'warn', text: `Confirmation ${nf(r.confR, 1)} % · objectif ${goals.conf} %`, to: '/performance' })
    waDown.forEach((s) => conf.issues.push({ lvl: 'crit', text: `WhatsApp coupé : ${s.label}`, to: '/whatsapp' }))
    if (r.todo) conf.issues.push({ lvl: r.todo > 5 ? 'warn' : 'ok', text: `${r.todo} conversation${r.todo > 1 ? 's' : ''} pour un humain`, to: '/a-traiter' })

    // Livraison
    const stuck = all.filter((o) => o.status === 'en_livraison' && now - o.createdAt > 5 * DAY_MS)
    const deliv: Pole = { id: 'deliv', name: 'Livraison', icon: Truck, to: '/livraisons', key: `${nf(delivR, 0)} %`, keyLabel: 'livrées · 3 sem.', kpis: [
      ['Livraison', `${nf(delivR, 1)} %`, delivR < goals.deliv - 5 ? 'crit' : delivR < goals.deliv ? 'warn' : 'ok'], ['Bloqués > 5 j', nf(stuck.length), stuck.length > 3 ? 'warn' : 'ok'], ['Refus', `${nf(r.n ? (r.refused / r.n) * 100 : 0, 1)} %`]], issues: [],
      viz: <MiniBars data={delivDaily} color={C.c2} goal={goals.deliv} />,
      detail: <TrendChart height={220} data={delivDaily.map((v, i) => ({ label: `J-${17 - i}`, v }))} series={[{ key: 'v', name: 'Livraison', color: C.c2, kind: 'area' }]} yDomain={[0, 100]} yFmt={(v) => `${v} %`} tipFmt={(v) => `${v} %`} refs={[{ y: goals.deliv, color: 'rgb(var(--muted))', label: `objectif ${goals.deliv} %` }]} /> }
    if (delivR < goals.deliv) deliv.issues.push({ lvl: delivR < goals.deliv - 5 ? 'crit' : 'warn', text: `Livraison ${nf(delivR, 1)} % · objectif ${goals.deliv} %`, to: '/livraisons' })
    if (stuck.length) deliv.issues.push({ lvl: stuck.length > 3 ? 'warn' : 'ok', text: `${stuck.length} colis bloqués depuis 5 j`, to: '/livraisons' })

    // Produits et pub
    const sold = cat.products.filter((p) => p.phase === 'catalogue' && cat.listings.some((l) => l.productId === p.id && l.status === 'vente'))
    const pr = (pid: string, w: number) => cat.listings.filter((l) => l.productId === pid && l.status !== 'test').reduce((s, l) => { const e = listingWeek(cat, ix, l, w); return s + (e && e.complete ? marginOf(e) - e.spend : 0) }, 0)
    const greenW = full.map((w) => sold.filter((p) => pr(p.id, w) > 0).length), redW = full.map((w) => sold.filter((p) => pr(p.id, w) < 0).length)
    const red2 = sold.filter((p) => pr(p.id, lw) < 0 && pr(p.id, pw) < 0)
    const fading = sold.filter((p) => trendOf(ix.W.map((w) => cat.listings.filter((l) => l.productId === p.id).reduce((s, l) => s + (ix.wk.get(`${l.id}|${w}`)?.delivered ?? 0), 0))).kind === 'baisse')
    let missing = 0
    cat.listings.filter((l) => l.status === 'vente').forEach((l) => { const e = listingWeek(cat, ix, l, lw); if (e && e.active && !e.complete) missing++ })
    const toConclude = cat.tests.filter((t) => t.verdict === 'cours' && testStats(cat, t, ix.pmap[t.productId], all, now).days >= 2)
    const greenNow = greenW[greenW.length - 1]
    const prod: Pole = { id: 'prod', name: 'Produits et pub', icon: Megaphone, to: '/finances/rentabilite', key: `${greenNow}/${sold.length}`, keyLabel: 'produits en vert', kpis: [
      ['Rouges 2 sem.', nf(red2.length), red2.length ? 'crit' : 'ok'], ['S’essoufflent', nf(fading.length), fading.length > 2 ? 'warn' : 'ok'], ['Pub à saisir', nf(missing), missing ? 'warn' : 'ok']], issues: [],
      viz: <MiniBars data={greenW} color={C.c1} />,
      detail: <><BarsChart height={220} data={lab.map((l, i) => ({ label: l, vert: greenW[i], rouge: redW[i] }))} series={[{ key: 'vert', name: 'En vert', color: 'rgb(var(--pos))' }, { key: 'rouge', name: 'En rouge', color: 'rgb(var(--neg))' }]} /><span className="text-[12px] text-muted">Nombre de produits en vert et en rouge chaque semaine.</span></> }
    red2.forEach((p) => prod.issues.push({ lvl: 'crit', text: `${p.name} : rouge 2 semaines`, to: `/produits/${p.id}` }))
    fading.forEach((p) => prod.issues.push({ lvl: 'warn', text: `${p.name} s’essouffle`, to: `/produits/${p.id}` }))
    if (missing) prod.issues.push({ lvl: 'warn', text: `${missing} pubs à saisir`, to: '/saisie' })
    if (toConclude.length) prod.issues.push({ lvl: 'warn', text: `${toConclude.length} tests à conclure`, to: '/tests' })

    // Stock
    const pairs = [...new Set(cat.listings.filter((l) => l.status !== 'test').map((l) => key(l.productId, l.market)))].map((k) => { const [pid, m] = k.split('|'); return { pid, m, s: ix.state(pid, m), units: cat.stock[k] ?? 0, a: ix.avg3(k), pend: ix.pending(k).length } })
    const cnt = (s: string) => pairs.filter((x) => x.s === s).length
    const rupt = pairs.filter((x) => x.s === 'rupture'), reco = pairs.filter((x) => x.s === 'recommander' && !x.pend)
    const dorm = pairs.filter((x) => x.units > 0 && (x.a === 0 || x.units / x.a > 12)).reduce((s, x) => { const u = ix.unit(x.pid, x.m); return s + x.units * (u.purchase + u.ship) }, 0)
    const segs = [{ v: cnt('vente'), color: 'rgb(var(--pos))', label: DS.vente.label }, { v: cnt('recommander'), color: 'rgb(var(--warn))', label: DS.recommander.label }, { v: cnt('rupture'), color: 'rgb(var(--neg))', label: DS.rupture.label }, { v: cnt('transit') + cnt('a_commander'), color: 'rgb(var(--info))', label: 'En route ou à commander' }]
    const stock: Pole = { id: 'stock', name: 'Stock', icon: Package, to: '/stock', key: nf(rupt.length), keyLabel: rupt.length > 1 ? 'ruptures' : 'rupture', kpis: [
      ['Ruptures', nf(rupt.length), rupt.length ? 'crit' : 'ok'], ['À recommander', nf(reco.length), reco.length ? 'warn' : 'ok'], ['Dormant', `${compact(dorm)} F`, dorm > 1_000_000 ? 'warn' : 'ok']], issues: [],
      viz: <div className="flex h-11 flex-col justify-center gap-1.5"><SegBar parts={segs} h={14} /><span className="flex gap-2.5 text-[10.5px] text-muted">{segs.map((s) => <span key={s.label} className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />{s.v}</span>)}</span></div>,
      detail: <div className="flex flex-col gap-3"><SegBar parts={segs} h={22} /><div className="flex flex-wrap gap-3 text-[12.5px]">{segs.map((s) => <span key={s.label} className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm" style={{ background: s.color }} />{s.label} · <b>{s.v}</b></span>)}</div>
        <div className="flex flex-col gap-1.5">{[...rupt, ...reco].slice(0, 8).map((x) => { const w = x.a > 0 ? x.units / x.a : 0
          return <Link key={x.pid + x.m} to={`/produits/${x.pid}`} className="flex items-center gap-2 text-[12.5px] hover:underline"><span className="w-40 truncate">{ix.pmap[x.pid].name}</span><span className="w-8 text-muted">{x.m}</span><span className="h-2 flex-1 rounded-full bg-surface2"><span className="block h-2 rounded-full" style={{ width: `${Math.min(100, (w / cat.reorderWeeks) * 100)}%`, background: x.s === 'rupture' ? LVC.crit : LVC.warn }} /></span><span className="tnum w-14 text-right">{nf(w, 1)} sem.</span></Link> })}</div></div> }
    rupt.forEach((x) => stock.issues.push({ lvl: x.pend ? 'warn' : 'crit', text: `${ix.pmap[x.pid].name} · ${x.m} en rupture`, to: `/produits/${x.pid}` }))
    reco.forEach((x) => stock.issues.push({ lvl: 'warn', text: `${ix.pmap[x.pid].name} · ${x.m} à recommander`, to: `/produits/${x.pid}` }))

    // Expéditions
    const opn = cat.shipments.filter((s) => s.status !== 'recue').sort((a, b) => lateDays(b, now) - lateDays(a, now))
    const late = opn.filter((s) => lateDays(s, now) > 0)
    const recent = cat.shipments.filter((s) => s.rec && s.rec.at > now - 60 * DAY_MS)
    const onTime = recent.length ? recent.filter((s) => lateDays(s, now) <= 1).length / recent.length : 1
    const gantt = (n: number, tall?: boolean) => <div className={cx('flex flex-col', tall ? 'gap-2' : 'gap-1')}>{opn.slice(0, n).map((s) => { const ld = lateDays(s, now); const el = Math.min(1, (now - s.createdAt) / Math.max(1, s.eta - s.createdAt))
      return <div key={s.id} className="flex items-center gap-2 text-[11px]" title={`${s.id} · ${ix.pmap[s.productId].name} → ${s.market}`}>{tall && <span className="w-44 truncate text-[12.5px]">{ix.pmap[s.productId].name} → {s.market}</span>}<span className={cx('flex-1 overflow-hidden rounded-full bg-surface2', tall ? 'h-3' : 'h-1.5')}><span className="block h-full rounded-full" style={{ width: `${el * 100}%`, background: ld > 0 ? LVC.crit : C.c2 }} /></span><span className={cx('tnum w-10 text-right font-semibold', ld > 0 ? 'text-neg' : 'text-muted')}>{ld > 0 ? `+${ld} j` : `${-ld} j`}</span></div> })}</div>
    const ship: Pole = { id: 'ship', name: 'Expéditions', icon: Ship, to: '/expeditions', key: `${late.length}/${opn.length}`, keyLabel: 'en retard', kpis: [
      ['En retard', nf(late.length), late.some((s) => lateDays(s, now) > 7) ? 'crit' : late.length ? 'warn' : 'ok'], ['À l’heure 60 j', `${nf(onTime * 100, 0)} %`, onTime < 0.7 ? 'warn' : 'ok'], ['En route', nf(opn.length)]], issues: [],
      viz: <div className="flex h-11 flex-col justify-center">{gantt(4)}</div>, detail: gantt(10, true) }
    late.forEach((s) => ship.issues.push({ lvl: lateDays(s, now) > 7 ? 'crit' : 'warn', text: `${s.id} · ${ix.pmap[s.productId].name} : +${lateDays(s, now)} j`, to: '/expeditions' }))

    // Trésorerie
    const mm = moneyMap(cat, ix, now, 0)
    const mv = allMoves(cat).filter((m) => m.at >= ix.W[NW - 5] && m.at < ix.W[NW - 1] && m.kind !== 'virement')
    const outW = -mv.filter((m) => m.amount < 0).reduce((s, m) => s + m.amount, 0) / 4
    const runway = outW ? mm.cash / outW : 99
    const neg = cat.accounts.filter((a) => balance(cat, a.id, now) < 0)
    const cashS = ix.W.map((w, i) => cat.accounts.reduce((s, a) => s + balance(cat, a.id, (i < NW - 1 ? ix.W[i + 1] : now + 1) - 1), 0))
    const cash: Pole = { id: 'cash', name: 'Trésorerie', icon: Landmark, to: '/finances', key: `${nf(runway, 0)} sem.`, keyLabel: 'de dépenses couvertes', kpis: [
      ['Disponible', `${compact(mm.cash)} F`], ['Couverture', `${nf(runway, 1)} sem.`, runway < 4 ? 'crit' : runway < 8 ? 'warn' : 'ok'], ['À découvert', nf(neg.length), neg.length ? 'crit' : 'ok']], issues: [],
      viz: <Spark data={cashS} w={220} h={44} color={C.c2} className="w-full" />,
      detail: <TrendChart height={220} data={cashS.map((v, i) => ({ label: wLabel(ix.W[i]), v: Math.round(v) }))} series={[{ key: 'v', name: 'Trésorerie', color: C.c2, kind: 'area' }]} yDomain={['auto', 'auto']} yFmt={compact} tipFmt={(v) => `${nf(v)} F`} /> }
    neg.forEach((a) => cash.issues.push({ lvl: 'crit', text: `${a.name} à découvert`, to: `/finances/mouvements?account=${a.id}` }))
    if (runway < 8) cash.issues.push({ lvl: runway < 4 ? 'crit' : 'warn', text: `${nf(runway, 1)} semaines de dépenses couvertes`, to: '/finances' })

    // Rentabilité
    const margW = full.map((w) => cat.listings.filter((l) => l.status !== 'test').reduce((s, l) => { const e = listingWeek(cat, ix, l, w); return s + (e && e.complete ? marginOf(e) - e.spend : 0) }, 0))
    const p4 = margW.slice(-4).reduce((a, b) => a + b, 0), pp4 = margW.slice(-8, -4).reduce((a, b) => a + b, 0)
    const dP = pp4 ? ((p4 - pp4) / Math.abs(pp4)) * 100 : 0
    const rent: Pole = { id: 'rent', name: 'Rentabilité', icon: TrendingUp, to: '/finances/rentabilite', key: `${dP > 0 ? '+' : ''}${nf(dP, 0)} %`, keyLabel: 'marge sur 4 semaines', kpis: [
      ['Marge 4 sem.', `${compact(p4)} F`, p4 < 0 ? 'crit' : 'ok'], ['Évolution', `${dP > 0 ? '+' : ''}${nf(dP, 0)} %`, dP < -20 ? 'crit' : dP < -5 ? 'warn' : 'ok'], ['Produits en vert', `${greenNow}/${sold.length}`, greenNow < sold.length * 0.6 ? 'warn' : 'ok']], issues: [],
      viz: <MiniBars data={margW} />,
      detail: <BarsChart height={220} data={lab.map((l, i) => ({ label: l, v: Math.round(margW[i]) }))} series={[{ key: 'v', name: 'Marge après pub', color: C.c1 }]} yFmt={compact} tipFmt={(v) => `${nf(v)} F`} /> }
    if (dP < -5) rent.issues.push({ lvl: dP < -20 ? 'crit' : 'warn', text: `Marge en baisse de ${nf(-dP, 0)} %`, to: '/finances/rentabilite' })

    let st = 0; for (let i = margW.length - 1; i >= 0 && margW[i] > 0; i--) st++
    const chips = [
      { n: waDown.length, l: 'WhatsApp coupé', icon: PhoneOff, lvl: 'crit' as Lvl, to: '/whatsapp' },
      { n: rupt.length, l: rupt.length > 1 ? 'ruptures' : 'rupture', icon: PackageX, lvl: 'crit' as Lvl, to: '/stock' },
      { n: late.length, l: 'retards', icon: Clock, lvl: 'warn' as Lvl, to: '/expeditions' },
      { n: red2.length, l: 'produits rouges', icon: AlertTriangle, lvl: 'crit' as Lvl, to: '/finances/rentabilite' },
      { n: missing, l: 'pubs à saisir', icon: Megaphone, lvl: 'warn' as Lvl, to: '/saisie' },
      { n: toConclude.length, l: 'tests à conclure', icon: CircleAlert, lvl: 'warn' as Lvl, to: '/tests' },
      { n: stuck.length, l: 'colis bloqués', icon: Truck, lvl: 'warn' as Lvl, to: '/livraisons' },
    ].filter((c) => c.n > 0)
    return { poles: [conf, deliv, prod, stock, ship, cash, rent], chips, streak: st }
  }, [all, cat, ix, state.sessions, goals])

  const scores = poles.map(scoreOf)
  const global = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
  const gl = lvlOfScore(global)
  const P = poles.find((p) => p.id === open)

  return (
    <>
      <PageHeader title="Santé du business" sub="Ton business en un coup d’œil : le score, ce qui est à régler, la carte des marchés, puis le détail des 7 volets. Clique un pays ou un volet pour voir le détail." />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="flex items-center gap-5 rounded-2xl bg-side p-5 text-white">
          <Ring value={global} size={132} stroke={12} track="rgba(255,255,255,.12)"><span className="tnum text-[40px] font-bold leading-none">{global}</span><span className="text-[11px] text-white/60">sur 100</span></Ring>
          <div className="flex flex-col gap-2">
            <span className="text-[12px] font-semibold uppercase tracking-[.06em] text-white/55">Score de santé</span>
            <span className="text-[22px] font-bold leading-tight" style={{ color: LVC[gl] }}>{LEVEL(global)}</span>
            {streak > 0 && <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-gold/20 px-2.5 py-1 text-[12.5px] font-semibold text-gold"><Flame size={14} />{streak} semaine{streak > 1 ? 's' : ''} en vert d’affilée</span>}
            <span className="flex gap-1">{scores.map((s, i) => <span key={i} title={`${poles[i].name} · ${s}`} className="h-2 w-5 rounded-full" style={{ background: LVC[lvlOfScore(s)] }} />)}</span>
          </div>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-2">
          <div style={{ height: 196 }}>
            <ResponsiveContainer><RadarChart data={poles.map((p, i) => ({ k: p.name.split(' ')[0], v: scores[i] }))} outerRadius="72%">
              <PolarGrid stroke="rgb(var(--line))" /><PolarAngleAxis dataKey="k" tick={{ fontSize: 11, fill: 'rgb(var(--muted))' }} />
              <Radar dataKey="v" stroke={C.c1} fill={C.c1} fillOpacity={0.25} strokeWidth={2} isAnimationActive={false} />
            </RadarChart></ResponsiveContainer>
          </div>
        </div>
        <div className="flex flex-col gap-2.5 rounded-2xl border border-line bg-surface p-4">
          <b className="text-[13px] text-muted">À régler</b>
          <div className="grid grid-cols-2 gap-2">
            {chips.map((c) => <Link key={c.l} to={c.to} className={cx('flex items-center gap-2.5 rounded-xl p-2.5 transition hover:scale-[1.02]', c.lvl === 'crit' ? 'bg-neg/10' : 'bg-warn/15')}>
              <c.icon size={18} style={{ color: LVC[c.lvl] }} /><span className="tnum text-[22px] font-bold leading-none" style={{ color: LVC[c.lvl] }}>{c.n}</span><span className="text-[12px] leading-tight">{c.l}</span></Link>)}
            {!chips.length && <span className="col-span-2 flex items-center gap-2 text-[13px] text-pos"><CircleCheck size={16} />Rien à régler</span>}
          </div>
        </div>
      </div>

      <AfricaMap />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {poles.map((p, i) => { const s = scores[i], l = lvlOfScore(s), crit = p.issues.filter((x) => x.lvl !== 'ok').length
          return (
            <button key={p.id} onClick={() => setOpen(p.id)} className="group flex flex-col gap-3 rounded-2xl border bg-surface p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md" style={{ borderColor: l === 'ok' ? 'rgb(var(--line))' : LVC[l] }}>
              <span className="flex items-center gap-2"><p.icon size={16} className="text-muted" /><b className="flex-1 text-[13.5px]">{p.name}</b>{crit > 0 && <span className="rounded-full px-2 py-0.5 text-[11px] font-bold text-white" style={{ background: LVC[l === 'ok' ? 'warn' : l] }}>{crit}</span>}<ChevronRight size={15} className="text-muted transition group-hover:translate-x-0.5" /></span>
              <span className="flex items-center gap-3.5"><Ring value={s} size={58} stroke={6}><span className="tnum text-[15px] font-bold">{s}</span></Ring>
                <span className="flex flex-col"><span className="tnum text-[26px] font-bold leading-none">{p.key}</span><span className="text-[11.5px] text-muted">{p.keyLabel}</span></span></span>
              <div className="w-full">{p.viz}</div>
            </button>
          ) })}
      </div>

      <Drawer open={!!P} onClose={() => setOpen(null)} title={P ? <span className="flex items-center gap-2"><P.icon size={18} />{P.name}</span> : ''}>
        {P && (() => { const s = scores[poles.indexOf(P)]; return (
          <div className="flex flex-col gap-5 p-5">
            <div className="flex items-center gap-4"><Ring value={s} size={84} stroke={8}><span className="tnum text-[22px] font-bold">{s}</span></Ring><div className="flex flex-col"><span className="tnum text-[30px] font-bold leading-none">{P.key}</span><span className="text-[12.5px] text-muted">{P.keyLabel}</span></div></div>
            <div className="grid grid-cols-3 gap-px overflow-hidden rounded-xl bg-line">{P.kpis.map(([k, v, lv]) => <span key={k} className="flex flex-col gap-0.5 bg-surface p-3"><span className="text-[11.5px] text-muted">{k}</span><b className="tnum text-[17px]" style={{ color: lv && lv !== 'ok' ? LVC[lv] : undefined }}>{v}</b></span>)}</div>
            <div>{P.detail}</div>
            <div className="flex flex-col gap-1">{P.issues.map((x, k) => { const I = LVI[x.lvl]; return <Link key={k} to={x.to} className="flex items-center gap-2.5 rounded-lg px-2 py-2 text-[13px] hover:bg-surface2"><I size={16} style={{ color: LVC[x.lvl] }} /><span className="flex-1">{x.text}</span><ArrowRight size={14} className="text-muted" /></Link> })}
              {!P.issues.length && <span className="flex items-center gap-2 text-[13px] text-pos"><CircleCheck size={16} />Rien à signaler</span>}</div>
            <Link to={P.to} className="inline-flex items-center gap-1 text-[13px] font-semibold text-brandink hover:underline">Ouvrir la page<ArrowRight size={14} /></Link>
          </div>) })()}
      </Drawer>
    </>
  )
}

