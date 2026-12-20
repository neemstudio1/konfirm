import { useMemo, useState } from 'react'
import { Area, Bar, CartesianGrid, Cell, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Award, Crown, Flag, Flame, Gem, Globe, Medal, Package, PackageCheck, Rocket, Shield, Target, Trophy, Truck, Wallet } from 'lucide-react'
import { NOW, useCat, useOrders } from '../store'
import { NW, allMoves, balance, key, listingWeek, marginOf } from '../data/lifecycle'
import { matured, rates } from '../lib/analytics'
import { PageHeader, Seg, cx } from '../components/ui'
import { C, compact, nf } from '../components/viz'
import { Ring } from '../components/gamify'

export const TIERS = [
  { v: 1_000_000, name: 'Lancé', icon: Flag }, { v: 3_000_000, name: 'Rentable', icon: Medal }, { v: 5_000_000, name: 'Solide', icon: Award },
  { v: 10_000_000, name: 'Scale', icon: Rocket }, { v: 25_000_000, name: 'Leader', icon: Trophy }, { v: 50_000_000, name: 'Empire', icon: Crown }, { v: 100_000_000, name: 'Légende', icon: Gem },
]
export const tierOf = (v: number) => { let t = -1; TIERS.forEach((x, i) => { if (v >= x.v) t = i }); return t }
const WPM = 52 / 12
type Lev = { tests: number; deliv: number; cpa: number; markets: number }
const L0: Lev = { tests: 0, deliv: 0, cpa: 0, markets: 1 }
type Scn = { tests: number; val: number; decay: number; win: number }
const SCN: Record<'prudent' | 'tendance' | 'ambitieux', Scn> = { prudent: { tests: 0.7, val: 0.8, decay: -0.02, win: 0.8 }, tendance: { tests: 1, val: 1, decay: 0, win: 1 }, ambitieux: { tests: 1.5, val: 1.1, decay: 0.01, win: 1.15 } }
const month = (i: number, short = false) => new Date(new Date(NOW).getFullYear(), new Date(NOW).getMonth() + i, 1).toLocaleDateString('fr-FR', short ? { month: 'short', year: '2-digit' } : { month: 'long', year: 'numeric' }).replace('.', '')

export default function Forecast() {
  const { cat, ix } = useCat()
  const all = useOrders({ ignorePeriod: true })
  const [lev, setLev] = useState<Lev>(L0)
  const [hz, setHz] = useState<'12' | '24' | '36'>('12')
  const [metric, setMetric] = useState<'benef' | 'ca' | 'treso'>('benef')
  const [sel, setSel] = useState(5)
  const HN = +hz

  const H = useMemo(() => {
    const last4 = ix.W.slice(NW - 5, NW - 1)
    const prods = cat.products.filter((p) => p.phase === 'catalogue').map((p) => {
      let m = 0, rev = 0, spend = 0
      cat.listings.filter((l) => l.productId === p.id && l.status === 'vente').forEach((l) => last4.forEach((w) => { const e = listingWeek(cat, ix, l, w); if (!e || !e.complete) return; m += marginOf(e) - e.spend; rev += e.revenue; spend += e.spend }))
      const d = ix.W.map((w) => cat.listings.filter((l) => l.productId === p.id).reduce((s, l) => s + (ix.wk.get(`${l.id}|${w}`)?.delivered ?? 0), 0))
      const a = d.slice(-4, -1).reduce((s, v) => s + v, 0), b = d.slice(-7, -4).reduce((s, v) => s + v, 0)
      return { m: m / 4, rev: rev / 4, spend: spend / 4, g: b > 4 ? Math.min(1.05, Math.max(0.85, Math.pow(a / b, 1 / 3))) : 1 }
    }).filter((x) => x.rev > 0)
    const concluded = cat.tests.filter((t) => t.verdict === 'valide' || t.verdict === 'rejete')
    const validated = cat.tests.filter((t) => t.verdict === 'valide').length
    const testsPerWeek = Math.max(0.5, cat.tests.filter((t) => t.start >= ix.W[0]).length / (NW - 1))
    const val = (validated + 3) / (concluded.length + 10)
    const pos = prods.filter((x) => x.m > 0).map((x) => x.m).sort((a, b) => a - b)
    const winM = (pos.length ? pos[Math.floor(pos.length / 2)] : 0) * 0.7
    const gs = prods.map((x) => x.g).sort((a, b) => a - b), gMed = gs.length ? gs[Math.floor(gs.length / 2)] : 0.97
    const ratio = prods.reduce((s, x) => s + x.rev, 0) / Math.max(1, prods.reduce((s, x) => s + x.m, 0))
    const spendShare = prods.reduce((s, x) => s + x.spend, 0) / Math.max(1, prods.reduce((s, x) => s + x.m, 0))
    const mv = allMoves(cat)
    const overhead = -mv.filter((m) => m.at >= ix.W[NW - 9] && m.at < ix.W[NW - 1] && (m.kind === 'pub_test' || m.kind === 'autre')).reduce((s, m) => s + m.amount, 0) / 8
    const cash = cat.accounts.reduce((s, a) => s + balance(cat, a.id, NOW), 0)
    // Badges
    const full = ix.W.slice(0, NW - 1)
    const margW = full.map((w) => cat.listings.filter((l) => l.status !== 'test').reduce((s, l) => { const e = listingWeek(cat, ix, l, w); return s + (e && e.complete ? marginOf(e) - e.spend : 0) }, 0))
    let streak = 0; for (let i = margW.length - 1; i >= 0 && margW[i] > 0; i--) streak++
    const mk = new Map<string, number>(); cat.listings.filter((l) => l.status !== 'test').forEach((l) => last4.forEach((w) => { const e = listingWeek(cat, ix, l, w); if (e && e.complete) mk.set(l.market, (mk.get(l.market) ?? 0) + marginOf(e) - e.spend) }))
    const profMarkets = [...mk.values()].filter((v) => v > 0).length
    const rupt = [...new Set(cat.listings.map((l) => key(l.productId, l.market)))].filter((k) => { const [p, m] = k.split('|'); return ix.state(p, m) === 'rupture' }).length
    const rev12 = cat.listings.reduce((s, l) => s + full.reduce((a, w) => a + (listingWeek(cat, ix, l, w)?.revenue ?? 0), 0), 0)
    const outW = -mv.filter((m) => m.at >= ix.W[NW - 5] && m.at < ix.W[NW - 1] && m.kind !== 'virement' && m.amount < 0).reduce((s, m) => s + m.amount, 0) / 4
    return { prods, testsPerWeek, val, winM, gMed: Math.min(0.99, gMed), ratio, spendShare, overhead, cash, validated, streak, profMarkets, rupt, rev12, runway: outW ? cash / outW : 0 }
  }, [cat, ix])
  const delivR = useMemo(() => rates(matured(all.filter((o) => o.createdAt > NOW - 21 * 86_400_000))).delivR, [all])

  const project = (sc: Scn, l: Lev) => {
    const tests = H.testsPerWeek * sc.tests + l.tests
    const boost = (1 + l.deliv * 0.02) * (1 + (H.spendShare * l.cpa) / 100)
    const win = H.winM * sc.win * boost * (1 + 0.5 * (l.markets - 1))
    const lam = tests * H.val * sc.val
    const gW = Math.min(0.95, H.gMed) + sc.decay
    const weeks = Array.from({ length: 156 }, (_, t) => {
      const base = H.prods.reduce((s, x) => s + (x.m < 0 ? (t < 2 ? x.m : 0) : x.m * boost * Math.pow(Math.min(1.03, x.g + sc.decay), Math.min(t, 8)) * Math.pow(Math.min(0.97, x.g) + sc.decay, Math.max(0, t - 8))), 0)
      let wins = 0
      for (let a = 0; a <= t; a++) wins += lam * win * (a < 4 ? 0.4 + 0.15 * a : 1) * Math.pow(gW, Math.max(0, a - 8))
      return { profit: base + wins - H.overhead, rev: (base + wins) * H.ratio / boost }
    })
    let c = H.cash
    return Array.from({ length: 36 }, (_, i) => { const ws = weeks.slice(Math.round(i * WPM), Math.round((i + 1) * WPM)); const f = WPM / Math.max(1, ws.length)
      const profit = ws.reduce((s, x) => s + x.profit, 0) * f; c += profit
      return { profit, rev: ws.reduce((s, x) => s + x.rev, 0) * f, cash: c } })
  }
  const P = { prudent: project(SCN.prudent, lev), tendance: project(SCN.tendance, lev), ambitieux: project(SCN.ambitieux, lev) }
  const B = project(SCN.tendance, L0)
  const anyLev = JSON.stringify(lev) !== JSON.stringify(L0)
  const cur = (H.prods.reduce((s, x) => s + x.m, 0) - H.overhead) * WPM
  const ti = tierOf(cur), next = TIERS[Math.min(TIERS.length - 1, ti + 1)], prevV = ti >= 0 ? TIERS[ti].v : 0
  const reach = (arr: { profit: number }[], v: number) => { const i = arr.findIndex((m) => m.profit >= v); return i === -1 ? null : i }
  const k = metric === 'benef' ? 'profit' : metric === 'ca' ? 'rev' : 'cash'
  const data = P.tendance.slice(0, HN).map((m, i) => ({ label: month(i + 1, true), v: Math.round(m[k]), band: [Math.round(P.prudent[i][k]), Math.round(P.ambitieux[i][k])], base: anyLev ? Math.round(B[i][k]) : null }))
  const s = P.tendance[Math.min(sel, HN - 1)], st = tierOf(s.profit)
  const dmax = Math.max(...data.map((d) => d.band[1]))
  const SL: [keyof Lev, string, number, number, number, (v: number) => string, any][] = [
    ['tests', 'Tests en plus par semaine', 0, 5, 1, (v) => `+${v}`, Target],
    ['deliv', 'Points de taux de livraison', 0, 15, 1, (v) => `+${v} pts`, Truck],
    ['cpa', 'Baisse du coût pub par livraison', 0, 40, 5, (v) => (v ? `−${v} %` : '0 %'), Flame],
    ['markets', 'Marchés par produit gagnant', 1, 4, 1, (v) => `${v}`, Globe],
  ]
  const BADGES: [any, string, number, string][] = [
    [PackageCheck, 'Premier gagnant', Math.min(1, H.validated / 1), `${H.validated} validé`],
    [Medal, '5 gagnants', Math.min(1, H.validated / 5), `${H.validated}/5`],
    [Trophy, '10 gagnants', Math.min(1, H.validated / 10), `${H.validated}/10`],
    [Globe, '3 marchés rentables', Math.min(1, H.profMarkets / 3), `${H.profMarkets}/3`],
    [Truck, 'Livraison 60 %', Math.min(1, delivR / 60), `${nf(delivR, 0)} %`],
    [Package, 'Zéro rupture', H.rupt === 0 ? 1 : Math.max(0, 1 - H.rupt / 5), `${H.rupt} en cours`],
    [Flame, '8 semaines en vert', Math.min(1, H.streak / 8), `${H.streak}/8`],
    [Rocket, '100 M de CA en 3 mois', Math.min(1, H.rev12 / 100_000_000), `${compact(H.rev12)}`],
    [Shield, '6 mois de trésorerie', Math.min(1, H.runway / 26), `${nf(H.runway, 0)} sem.`],
    [Wallet, 'Palier Leader', Math.min(1, cur / 25_000_000), `${compact(cur)}/25 M`],
  ]
  const unlocked = BADGES.filter((b) => b[2] >= 1).length

  return (
    <>
      <PageHeader title="Prévisions" sub="Joue avec les curseurs : la courbe montre où tu seras chaque mois." />

      <div className="grid gap-4 rounded-2xl bg-side p-5 text-white lg:grid-cols-[auto_minmax(0,1fr)]">
        <div className="flex items-center gap-4">
          <Ring value={Math.min(100, ((cur - prevV) / (next.v - prevV)) * 100)} size={120} stroke={10} color="rgb(var(--gold))" track="rgba(255,255,255,.12)">
            {ti >= 0 ? (() => { const I = TIERS[ti].icon; return <I size={34} className="text-gold" /> })() : <Flag size={30} className="text-white/40" />}<span className="mt-1 text-[11px] text-white/60">niveau {ti + 1}/7</span>
          </Ring>
          <div className="flex flex-col gap-1"><span className="text-[12px] font-semibold uppercase tracking-[.06em] text-white/55">Ton niveau</span><span className="text-[28px] font-bold leading-none">{ti >= 0 ? TIERS[ti].name : 'Débutant'}</span>
            <span className="tnum text-[13px] text-white/70">{compact(cur)} F / mois aujourd’hui</span>
            <span className="tnum text-[13px] text-gold">encore {compact(Math.max(0, next.v - cur))} pour {next.name}{(() => { const r = reach(P.tendance, next.v); return r === null ? '' : ` · ${month(r + 1)}` })()}</span></div>
        </div>
        <div className="flex items-center">
          <div className="relative flex w-full items-start justify-between">
            <span className="absolute left-5 right-5 top-5 h-1 rounded-full bg-white/15" />
            <span className="absolute left-5 top-5 h-1 rounded-full bg-gold" style={{ width: `calc(${(Math.max(0, ti) / (TIERS.length - 1)) * 100}% - ${ti >= 0 ? 0 : 0}px)` }} />
            {TIERS.map((t, i) => { const done = i <= ti, r = reach(P.tendance, t.v)
              return (
                <div key={t.name} className="relative z-10 flex w-[14%] flex-col items-center gap-1 text-center">
                  <span className={cx('flex h-10 w-10 items-center justify-center rounded-full border-2', done ? 'border-gold bg-gold text-goldink' : i === ti + 1 ? 'border-gold bg-side text-gold' : 'border-white/20 bg-side text-white/40')}><t.icon size={18} /></span>
                  <b className={cx('text-[12px]', !done && 'text-white/75')}>{t.name}</b>
                  <span className="text-[10.5px] text-white/50">{compact(t.v)}</span>
                  <span className={cx('text-[10.5px] font-semibold', done ? 'text-gold' : r !== null ? 'text-white/85' : 'text-white/30')}>{done ? '✓' : r !== null ? month(r + 1, true) : '—'}</span>
                </div>
              ) })}
          </div>
        </div>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,2.3fr)]">
        <div className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4">
          <span className="flex items-center justify-between"><b className="text-[14px]">Simulateur</b>{anyLev && <button onClick={() => setLev(L0)} className="text-[12px] font-semibold text-brandink hover:underline">Remettre à zéro</button>}</span>
          {SL.map(([kk, l, mn, mx, stp, fmt, I]) => (
            <label key={kk} className="flex flex-col gap-1.5">
              <span className="flex items-center gap-2 text-[12.5px]"><I size={15} className="text-muted" /><span className="flex-1">{l}</span><b className="tnum rounded-md bg-surface2 px-2 py-0.5 text-[13px]">{fmt(lev[kk])}</b></span>
              <input type="range" min={mn} max={mx} step={stp} value={lev[kk]} onChange={(e) => setLev({ ...lev, [kk]: +e.target.value })} className="w-full accent-[rgb(var(--gold))]" aria-label={l} />
            </label>
          ))}
          <div className="flex flex-col gap-1 rounded-xl bg-surface2 p-3">
            <span className="text-[11.5px] text-muted">Bénéfice dans {HN / 12} an{HN > 12 ? 's' : ''}</span>
            <span className="tnum text-[26px] font-bold leading-none">{compact(P.tendance[HN - 1].profit)}<span className="ml-1 text-[12px] font-semibold text-muted">F / mois</span></span>
            {anyLev && <span className={cx('tnum text-[13px] font-semibold', P.tendance[HN - 1].profit >= B[HN - 1].profit ? 'text-pos' : 'text-neg')}>{P.tendance[HN - 1].profit >= B[HN - 1].profit ? '+' : ''}{compact(P.tendance[HN - 1].profit - B[HN - 1].profit)} grâce à tes réglages</span>}
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Seg value={metric} onChange={setMetric} items={[['benef', 'Bénéfice / mois'], ['ca', 'CA livré / mois'], ['treso', 'Trésorerie']]} />
            <Seg value={hz} onChange={(v: any) => { setHz(v); setSel(Math.min(sel, +v - 1)) }} items={[['12', '1 an'], ['24', '2 ans'], ['36', '3 ans']]} />
          </div>
          <div style={{ height: 300 }}>
            <ResponsiveContainer>
              <ComposedChart data={data} margin={{ top: 10, right: 8, left: 0, bottom: 0 }} onClick={(e: any) => { if (e?.activeTooltipIndex !== undefined) setSel(e.activeTooltipIndex) }}>
                <CartesianGrid stroke="rgb(var(--line))" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'rgb(var(--muted))' }} axisLine={false} tickLine={false} interval={HN > 12 ? 2 : 0} />
                <YAxis width={52} tickFormatter={compact} tick={{ fontSize: 11, fill: 'rgb(var(--muted))' }} axisLine={false} tickLine={false} domain={['auto', 'auto']} />
                <Tooltip cursor={{ fill: 'rgb(var(--surface2))' }} content={({ active, payload, label }: any) => active && payload?.length ? <div className="rounded-xl border border-line bg-surface px-3 py-2 text-[12px] shadow-lg"><b>{label}</b><div className="tnum">Tendance : <b>{nf(payload.find((p: any) => p.dataKey === 'v')?.value ?? 0)} F</b></div><div className="tnum text-muted">Fourchette : {compact(payload[0].payload.band[0])} à {compact(payload[0].payload.band[1])}</div></div> : null} />
                <Area dataKey="band" stroke="none" fill={C.c1} fillOpacity={0.12} isAnimationActive={false} />
                <Bar dataKey="v" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} cursor="pointer">
                  {data.map((d, i) => <Cell key={i} fill={i === sel ? 'rgb(var(--gold))' : d.v < 0 ? 'rgb(var(--neg))' : C.c1} />)}
                </Bar>
                {anyLev && <Line dataKey="base" stroke={C.c3} strokeDasharray="5 4" strokeWidth={2} dot={false} isAnimationActive={false} />}
                {metric === 'benef' && TIERS.filter((t) => t.v <= dmax * 1.05 && t.v > cur).map((t) => <ReferenceLine key={t.name} y={t.v} stroke="rgb(var(--gold))" strokeDasharray="3 4" label={{ value: t.name, position: 'insideTopLeft', fontSize: 10.5, fontWeight: 700, fill: 'rgb(var(--gold))' }} />)}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-muted"><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-c1" />Tendance</span><span className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm bg-c1/20" />Fourchette prudent → ambitieux</span>{anyLev && <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-c3" />Sans tes réglages</span>}<span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-gold" />Mois choisi (clique une barre)</span></div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-3 rounded-2xl border border-gold/60 bg-gold/10 p-4">
          <span className="flex items-center justify-between"><b className="text-[15px] capitalize">{month(sel + 1)}</b>{st >= 0 && (() => { const I = TIERS[st].icon; return <span className="inline-flex items-center gap-1.5 rounded-full bg-gold px-2.5 py-1 text-[12px] font-bold text-goldink"><I size={13} />{TIERS[st].name}</span> })()}</span>
          <div className="grid grid-cols-3 gap-3">
            {[['Bénéfice', s.profit, cur], ['CA livré', s.rev, P.tendance[0].rev], ['Trésorerie', s.cash, H.cash]].map(([l, v, ref]) => (
              <div key={l as string} className="flex flex-col gap-0.5 rounded-xl bg-surface p-3"><span className="text-[11.5px] text-muted">{l}</span><b className="tnum text-[22px] leading-tight">{compact(v as number)}</b>
                <span className={cx('tnum text-[11.5px] font-semibold', (v as number) >= (ref as number) ? 'text-pos' : 'text-neg')}>{(v as number) >= (ref as number) ? '▲' : '▼'} {nf(Math.abs(((v as number) - (ref as number)) / Math.max(1, Math.abs(ref as number))) * 100, 0)} % vs aujourd’hui</span></div>
            ))}
          </div>
          <div className="flex gap-1">{Array.from({ length: HN }, (_, i) => <button key={i} aria-label={month(i + 1)} onClick={() => setSel(i)} className={cx('h-2 flex-1 rounded-full', i === sel ? 'bg-gold' : i < sel ? 'bg-gold/40' : 'bg-line')} />)}</div>
        </div>
        <div className="grid grid-cols-3 gap-2 rounded-2xl border border-line bg-surface p-3 text-center">
          {[['Tests / sem.', nf(H.testsPerWeek + lev.tests, 1)], ['Validation', `${nf(H.val * 100, 0)} %`], ['Un gagnant', `${compact(H.winM)}/sem.`], ['Essoufflement', `${nf((1 - Math.min(0.95, H.gMed)) * 100, 0)} %/sem.`], ['Frais fixes', `${compact(H.overhead)}/sem.`], ['Trésorerie', compact(H.cash)]].map(([l, v]) => (
            <div key={l} className="flex flex-col justify-center rounded-xl bg-surface2 p-2"><b className="tnum text-[16px]">{v}</b><span className="text-[11px] text-muted">{l}</span></div>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
        <span className="flex items-center justify-between"><b className="text-[14px]">Badges</b><span className="tnum rounded-full bg-gold/20 px-2.5 py-1 text-[12px] font-bold text-goldink dark:text-gold">{unlocked}/{BADGES.length} débloqués</span></span>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {BADGES.map(([I, l, p, d]) => { const ok = p >= 1
            return (
              <div key={l} className={cx('flex flex-col items-center gap-1.5 rounded-xl p-3 text-center', ok ? 'bg-gold/15' : 'bg-surface2/60')}>
                <Ring value={p * 100} size={58} stroke={5} color={ok ? 'rgb(var(--gold))' : C.c1}><I size={20} className={ok ? 'text-goldink dark:text-gold' : 'text-muted'} /></Ring>
                <b className={cx('text-[12px] leading-tight', !ok && 'text-muted')}>{l}</b>
                <span className="tnum text-[11px] text-muted">{ok ? 'débloqué' : d}</span>
              </div>
            ) })}
        </div>
      </div>
    </>
  )
}
