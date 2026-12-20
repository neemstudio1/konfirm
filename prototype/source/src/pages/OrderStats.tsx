import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Area, AreaChart, CartesianGrid, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CalendarRange, Clock, Crown, Gauge, Rabbit, ShieldCheck, Sparkles, TrendingDown, TrendingUp, Zap } from 'lucide-react'
import { NOW, useApp, useCat } from '../store'
import { CMAP } from '../data/mock'
import { NicheArt } from '../components/nicheArt'
import { HIST_WEEKS, NICHES, NW, SEASONS, WEEK, nicheOf, nicheOk, productPeriod, productWeeks, weekStart } from '../data/lifecycle'
import { usePeriodWW } from '../components/period'
import { CAT10 } from '../components/fun'
import { PageHeader, Seg, cx } from '../components/ui'
import { compact, nf } from '../components/viz'

const NC_ORDER = ['Sport et Fitness', 'Maison et Décoration', 'Technologie et Gadgets', 'Santé et Bien-être', 'Beauté et Soins personnels', 'Énergie et Autonomie', 'Sommeil et Confort', 'Bébés et Petite enfance', 'Seniors et Mobilité', 'Auto et Moto']
const NCOL: Record<string, string> = Object.fromEntries([...NC_ORDER, ...NICHES.filter((n) => !NC_ORDER.includes(n))].map((n, i) => [n, CAT10[i % 10]]))
const DAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']
const MONTHS = ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc']
const CONF = ['confirmee', 'envoyee', 'en_livraison', 'livree', 'refusee']
const fd = (t: number) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }).replace('.', '')

function Section({ n, t, sub, children, right }: { n: number; t: string; sub: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-end gap-x-3 gap-y-2 md:grid-cols-[auto_minmax(0,1fr)_auto]">
        <span className="tnum text-[40px] font-extrabold leading-none text-gold [-webkit-text-stroke:1.5px_rgb(var(--navy))]">{n}</span>
        <span className="flex flex-col gap-0.5"><b className="text-[20px] leading-tight">{t}</b><span className="text-[13px] text-muted">{sub}</span></span>
        {right && <span className="col-span-2 md:col-span-1">{right}</span>}
      </div>
      {children}
    </section>)
}
const Insight = ({ i: I, l, v, sub, tone }: { i: any; l: string; v: string; sub?: string; tone?: string }) => (
  <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card">
    <span className={cx('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', tone ?? 'bg-surface2 text-navy dark:text-ink')}><I size={20} /></span>
    <span className="flex min-w-0 flex-col"><span className="text-[12px] text-muted">{l}</span><b className="text-[16px] leading-snug">{v}</b>{sub && <span className="text-[11.5px] text-muted">{sub}</span>}</span>
  </div>)

export default function OrderStats() {
  const { cat, ix } = useCat()
  const { state, filters, setFilters } = useApp()
  const P = usePeriodWW()
  const [split, setSplit] = useState<'total' | 'niche'>('niche')
  const [heat, setHeat] = useState<'volume' | 'saison'>('saison')
  const [vel, setVel] = useState<'produits' | 'niches'>('produits')
  const okL = (lid: string) => { const l = ix.lmap[lid]; return !!l && l.status !== 'test' && (!filters.stores.length || filters.stores.includes(l.store)) && (!filters.markets.length || filters.markets.includes(l.market)) && nicheOk(filters.niches, l.productId) }

  // ---- 12 mois : historique Shopify + commandes suivies par Konfirm
  const year = useMemo(() => {
    const W0 = ix.W[0], h0 = weekStart(W0 - HIST_WEEKS * WEEK + 12 * 3_600_000)
    const weeks: number[] = [h0]; while (weeks.length < HIST_WEEKS + NW) weeks.push(weekStart(weeks[weeks.length - 1] + WEEK + 12 * 3_600_000))
    const wi = new Map(weeks.map((w, i) => [w, i]))
    const rows = weeks.map((w) => ({ w, label: fd(w), total: 0, ...Object.fromEntries(NICHES.map((n) => [n, 0])) })) as any[]
    const months: Record<string, Record<string, number>> = {}
    const add = (lid: string, day: number, n: number) => { if (!okL(lid)) return; const l = ix.lmap[lid], ni = nicheOf(l.productId), i = wi.get(weekStart(day)); if (i !== undefined) { rows[i][ni] += n; rows[i].total += n }
      const d = new Date(day), mk = `${d.getFullYear()}-${String(d.getMonth()).padStart(2, '0')}`; (months[mk] ??= {}); months[mk][ni] = (months[mk][ni] ?? 0) + n }
    ;(cat.hist ?? []).forEach((x) => add(x.l, x.d, x.n))
    cat.daily.forEach((x) => add(x.listingId, x.day, x.orders))
    const last = rows[rows.length - 1]; last.partial = true
    return { rows, months, h0, W0 }
  }, [cat, ix, filters])
  const usedN = NICHES.filter((n) => year.rows.some((r: any) => r[n] > 0))
  const mKeys = Object.keys(year.months).sort().slice(-12)
  const mTot = mKeys.map((k) => Object.values(year.months[k]).reduce((s, v) => s + v, 0))
  const daysIn = (k: string, i: number) => { const [y, m] = k.split('-').map(Number), d0 = new Date(y, m, 1).getTime(), d1 = new Date(y, m + 1, 1).getTime(); return i === mKeys.length - 1 ? Math.max(1, (NOW - d0) / 864e5) : i === 0 ? Math.max(1, (d1 - Math.max(d0, year.h0)) / 864e5) : (d1 - d0) / 864e5 }
  const perDay = mKeys.map((k, i) => mTot[i] / daysIn(k, i))
  const best = perDay.indexOf(Math.max(...perDay)), worst = perDay.indexOf(Math.min(...perDay))
  const mLabel = (k: string) => { const [y, m] = k.split('-').map(Number); return `${MONTHS[m]} ${String(y).slice(2)}` }
  // saison de chaque niche : mois où elle dépasse le plus sa moyenne
  // saisonnalité = part de la niche dans le mois, comparée à sa part moyenne (on enlève ainsi la croissance générale du business)
  const nichePeak = usedN.map((n) => { const v = mKeys.map((k, i) => (year.months[k]?.[n] ?? 0) / daysIn(k, i)), sh = mKeys.map((k, i) => (mTot[i] ? (year.months[k]?.[n] ?? 0) / mTot[i] : 0)), avgSh = sh.reduce((s, x) => s + x, 0) / (sh.length || 1), idx = sh.map((x) => (avgSh ? x / avgSh : 0)), mx = Math.max(...idx), i = idx.indexOf(mx); return { n, k: mKeys[i], lift: mx - 1, v, idx, avg: v.reduce((s, x) => s + x, 0) / (v.length || 1) } }).sort((a, b) => b.lift - a.lift)
  // bandes de saison sur la courbe
  const bands = useMemo(() => { const out: { l: string; x1: string; x2: string }[] = []
    SEASONS.filter((s) => s.l !== 'Saison chaude' && s.l !== 'Korité').forEach((s) => { [new Date(NOW).getFullYear() - 1, new Date(NOW).getFullYear()].forEach((y) => {
      const [fm, fdd] = s.from.split('-').map(Number), [tm, tdd] = s.to.split('-').map(Number)
      const a = new Date(y, fm - 1, fdd).getTime(), b = new Date(tm < fm ? y + 1 : y, tm - 1, tdd).getTime()
      const ra = year.rows.find((r: any) => r.w + WEEK > a), rb = [...year.rows].reverse().find((r: any) => r.w <= b)
      if (ra && rb && ra.w <= rb.w && b > year.h0 && a < NOW) out.push({ l: s.l, x1: ra.label, x2: rb.label }) }) })
    return out }, [year])

  // ---- jours et heures (période choisie, heure de chaque pays)
  const grid = useMemo(() => {
    const g = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => ({ n: 0, c: 0 })))
    state.orders.forEach((o) => { if (o.test || o.createdAt < P.from || o.createdAt > P.to) return
      if ((filters.stores.length && !filters.stores.includes(o.store)) || (filters.markets.length && !filters.markets.includes(o.country)) || !nicheOk(filters.niches, o.product.name)) return
      const t = new Date(o.createdAt + (CMAP[o.country]?.tz ?? 0) * 3_600_000), d = (t.getUTCDay() + 6) % 7, h = t.getUTCHours()
      g[d][h].n++; if (CONF.includes(o.status)) g[d][h].c++ })
    return g }, [state.orders, P, filters])
  const tot = grid.flat().reduce((s, x) => s + x.n, 0)
  const byDay = grid.map((r) => r.reduce((s, x) => ({ n: s.n + x.n, c: s.c + x.c }), { n: 0, c: 0 }))
  const byHour = Array.from({ length: 24 }, (_, h) => grid.reduce((s, r) => ({ n: s.n + r[h].n, c: s.c + r[h].c }), { n: 0, c: 0 }))
  const maxCell = Math.max(1, ...grid.flat().map((x) => x.n))
  const bestDay = byDay.map((x, i) => ({ i, ...x })).sort((a, b) => b.n - a.n)
  const slots = Array.from({ length: 24 }, (_, h) => ({ h, n: byHour[h].n + byHour[(h + 1) % 24].n + byHour[(h + 2) % 24].n, c: byHour[h].c + byHour[(h + 1) % 24].c + byHour[(h + 2) % 24].c }))
  const bestSlot = [...slots].sort((a, b) => b.n - a.n)[0], confSlot = [...slots].filter((s) => s.n >= tot * 0.05).sort((a, b) => b.c / b.n - a.c / a.n)[0]
  const quiet = [...slots].sort((a, b) => a.n - b.n)[0]
  const avgConf = tot ? byDay.reduce((s, x) => s + x.c, 0) / tot : 0

  // ---- vitesse de vente
  const speed = useMemo(() => {
    const pids = [...new Set(cat.listings.filter((l) => okL(l.id) && (l.status === 'vente' || l.status === 'pause')).map((l) => l.productId))]
    const pred = (l: { id: string }) => okL(l.id)
    return pids.map((pid) => { const p = ix.pmap[pid], s = productPeriod(cat, ix, pid, { pred }, P.ww), wr = productWeeks(cat, ix, pid, { pred }).slice(0, NW - 1)
      // semaine « solide » : rentable et au moins 70 % de son rythme habituel (médiane des 12 semaines) ; tendance = 4 dernières semaines vs 4 d'avant
      const d12 = wr.slice(-12).map((r) => r.delivered).sort((x, y) => x - y), med = d12[Math.floor(d12.length / 2)] ?? 0
      const last8 = wr.slice(-8), active = last8.filter((r) => r.delivered > 0).length, good = last8.filter((r) => r.delivered > 0 && r.delivered >= 0.7 * med && r.margin - (r.spend ?? 0) > 0).length
      const l4 = wr.slice(-4).reduce((t, r) => t + r.delivered, 0), p4 = wr.slice(-8, -4).reduce((t, r) => t + r.delivered, 0), trend = p4 ? l4 / p4 : 1
      const upd = s.units / P.days
      return { p, pid, niche: nicheOf(pid), upd, opd: s.orders / P.days, d100: upd > 0 ? 100 / upd : null, stab: last8.length ? good / last8.length : 0, active, profit: s.margin - s.spend, spark: wr.slice(-12).map((r) => r.units), safe: good >= 7 && trend >= 0.9 && s.margin - s.spend > 0, trend }
    }).filter((x) => x.upd > 0).sort((a, b) => b.upd - a.upd)
  }, [cat, ix, P, filters])
  const nicheSpeed = useMemo(() => { const g: Record<string, { n: string; upd: number; prods: number; safe: number; profit: number; stab: number }> = {}
    speed.forEach((x) => { const t = (g[x.niche] ??= { n: x.niche, upd: 0, prods: 0, safe: 0, profit: 0, stab: 0 }); t.upd += x.upd; t.prods++; t.safe += x.safe ? 1 : 0; t.profit += x.profit; t.stab += x.stab })
    return Object.values(g).map((x) => ({ ...x, per: x.upd / x.prods, stab: x.stab / x.prods })).sort((a, b) => b.per - a.per) }, [speed])
  const maxUpd = Math.max(0.01, ...speed.map((x) => x.upd)), maxNs = Math.max(0.01, ...nicheSpeed.map((x) => x.per))

  const scope = [filters.stores.length && `${filters.stores.length} boutique(s)`, filters.markets.length && `${filters.markets.length} marché(s)`, filters.niches.length && filters.niches.join(', ')].filter(Boolean).join(' · ') || 'toutes les boutiques, tous les marchés, toutes les niches'
  return (
    <div className="flex flex-col gap-10 pb-10">
      <PageHeader title="Statistiques des commandes" sub={`Saisonnalité sur 12 mois, niches, jours et heures qui vendent, produits qui partent le plus vite. Sélection : ${scope}.`} />

      <Section n={1} t="Tes commandes reçues sur 12 mois" sub="Par semaine. Les mois avant Konfirm viennent de l’historique Shopify importé à la connexion (commandes reçues seulement). Cette courbe ne suit pas la période choisie en haut."
        right={<Seg value={split} onChange={(v) => setSplit(v as any)} items={[['niche', 'Par niche'], ['total', 'Total']]} />}>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <Insight i={TrendingUp} l="Mois le plus fort" v={mKeys[best] ? mLabel(mKeys[best]) : '—'} sub={`${nf(perDay[best] ?? 0)} commandes par jour`} tone="bg-pos/10 text-pos" />
          <Insight i={TrendingDown} l="Mois le plus creux" v={mKeys[worst] ? mLabel(mKeys[worst]) : '—'} sub={`${nf(perDay[worst] ?? 0)} commandes par jour`} tone="bg-warn/15 text-warn" />
          <Insight i={Sparkles} l="Plus forte saison" v={nichePeak[0] ? `${nichePeak[0].n} en ${mLabel(nichePeak[0].k)}` : '—'} sub={nichePeak[0] ? `sa part des commandes monte de ${nf(nichePeak[0].lift * 100, 0)} %` : ''} tone="bg-goldsoft text-accent" />
          <Insight i={CalendarRange} l="Sur 12 mois" v={`${nf(year.rows.reduce((s: number, r: any) => s + r.total, 0))} commandes`} sub={`${nf(perDay[perDay.length - 1] ?? 0)} par jour ce mois-ci`} />
        </div>
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-card">
          <div className="h-[340px]">
            <ResponsiveContainer>
              <AreaChart data={year.rows} margin={{ top: 22, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="rgb(var(--line))" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'rgb(var(--muted))' }} interval={3} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 11, fill: 'rgb(var(--muted))' }} tickLine={false} axisLine={false} width={44} />
                {bands.map((b, i) => <ReferenceArea key={i} x1={b.x1} x2={b.x2} fill="rgb(var(--gold))" fillOpacity={0.12} label={{ value: b.l, position: 'insideTop', fontSize: 10.5, fill: 'rgb(var(--accent))', fontWeight: 700 }} />)}
                <ReferenceArea x1={year.rows[HIST_WEEKS]?.label} x2={year.rows[year.rows.length - 1]?.label} fill="rgb(var(--c1))" fillOpacity={0.04} />
                <Tooltip contentStyle={{ background: 'rgb(var(--surface))', border: '1px solid rgb(var(--line))', borderRadius: 12, fontSize: 12 }} formatter={(v: any, n: any) => [`${nf(v)} commandes`, n === 'total' ? 'Total' : n]} labelFormatter={(l) => `Semaine du ${l}`} />
                {split === 'total' ? <Area type="monotone" dataKey="total" stroke="rgb(var(--c1))" strokeWidth={2} fill="rgb(var(--c1))" fillOpacity={0.15} />
                  : usedN.map((n) => <Area key={n} type="monotone" dataKey={n} stackId="1" stroke={NCOL[n]} strokeWidth={1.5} fill={NCOL[n]} fillOpacity={0.55} />)}
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line pt-3 text-[12px]">
            {split === 'niche' && usedN.map((n) => <button key={n} onClick={() => setFilters({ niches: filters.niches.includes(n) ? filters.niches.filter((x) => x !== n) : [...filters.niches, n] })} className="flex items-center gap-1.5 hover:underline"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: NCOL[n] }} /><NicheArt n={n} size={22} />{n}</button>)}
            <span className="flex items-center gap-1.5 text-muted"><span className="h-2.5 w-4 rounded-sm bg-gold/30" />temps forts (fêtes, Ramadan, Korité, Tabaski, rentrée, Black Friday)</span>
            <span className="ml-auto text-muted">fond bleuté : commandes suivies par Konfirm</span>
          </div>
        </div>
      </Section>

      <Section n={2} t="Les niches mois par mois" sub="Quand chaque niche vend. « Saisonnalité » compare la part de la niche dans les commandes du mois à sa part habituelle (sans l’effet de croissance du business) : plus c’est foncé, plus c’est son moment. Clique une niche pour filtrer tout l’outil dessus."
        right={<Seg value={heat} onChange={(v) => setHeat(v as any)} items={[['saison', 'Saisonnalité'], ['volume', 'Volume']]} />}>
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface p-4 shadow-card">
          <div className="grid min-w-[760px] items-center gap-1" style={{ gridTemplateColumns: `240px repeat(${mKeys.length}, minmax(0,1fr)) 120px` }}>
            <span />{mKeys.map((k) => <span key={k} className="text-center text-[11px] font-semibold text-muted">{mLabel(k)}</span>)}<span className="text-right text-[11px] font-semibold text-muted">son moment</span>
            {nichePeak.sort((a, b) => b.avg - a.avg).map((x) => { const maxV = Math.max(...nichePeak.flatMap((y) => y.v))
              return [
                <button key={x.n} onClick={() => setFilters({ niches: [x.n] })} className="flex min-w-0 items-center gap-2 pr-2 text-left text-[12.5px] font-semibold hover:underline"><NicheArt n={x.n} size={34} /><span className="truncate">{x.n}</span></button>,
                ...x.v.map((v, i) => { const f = heat === 'saison' ? Math.max(0, Math.min(1, (x.idx[i] - 0.7) / 0.7)) : v / maxV
                  return <span key={x.n + i} title={`${x.n} · ${mLabel(mKeys[i])} : ${nf(v, 1)} commandes / jour${` · part du mois ${x.idx[i] >= 1 ? '+' : '−'}${nf(Math.abs(x.idx[i] - 1) * 100, 0)} % vs sa part habituelle`}`} className="flex h-10 items-center justify-center rounded-md text-[11px] font-semibold tnum" style={{ background: `color-mix(in srgb, ${NCOL[x.n]} ${Math.round(8 + f * 82)}%, transparent)`, color: f > 0.55 ? '#fff' : 'rgb(var(--ink))' }}>{nf(v, v < 10 ? 1 : 0)}</span> }),
                <span key={x.n + 'p'} className="text-right text-[12px]"><b>{mLabel(x.k)}</b> <span className="text-pos">+{nf(x.lift * 100, 0)} %</span></span>,
              ] })}
          </div>
          <span className="mt-2 block text-[11.5px] text-muted">Chiffres : commandes reçues par jour en moyenne sur le mois.</span>
        </div>
      </Section>

      <Section n={3} t="Les jours et les heures qui vendent" sub={`Commandes reçues sur la période choisie (${P.label}), à l’heure de chaque pays. Pour mettre plus de budget au bon moment.`}>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <Insight i={Crown} l="Meilleur jour" v={tot ? DAYS[bestDay[0].i] : '—'} sub={tot ? `${nf((bestDay[0].n / tot) * 100, 0)} % des commandes · ensuite ${DAYS[bestDay[1].i].toLowerCase()}` : ''} tone="bg-goldsoft text-accent" />
          <Insight i={Zap} l="Créneau le plus fort" v={tot ? `${bestSlot.h} h – ${(bestSlot.h + 3) % 24} h` : '—'} sub={tot ? `${nf((bestSlot.n / tot) * 100, 0)} % des commandes en 3 heures` : ''} tone="bg-c1/10 text-c1" />
          <Insight i={ShieldCheck} l="Créneau qui confirme le mieux" v={confSlot ? `${confSlot.h} h – ${(confSlot.h + 3) % 24} h` : '—'} sub={confSlot ? `${nf((confSlot.c / confSlot.n) * 100, 0)} % confirmées (moyenne ${nf(avgConf * 100, 0)} %)` : ''} tone="bg-pos/10 text-pos" />
          <Insight i={Clock} l="Moment le plus creux" v={tot ? `${quiet.h} h – ${(quiet.h + 3) % 24} h` : '—'} sub="baisse le budget ou coupe la diffusion" />
        </div>
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div className="overflow-x-auto rounded-2xl border border-line bg-surface p-4 shadow-card">
            <div className="grid min-w-[640px] gap-[3px]" style={{ gridTemplateColumns: '78px repeat(24, minmax(0,1fr))' }}>
              <span />{Array.from({ length: 24 }, (_, h) => <span key={h} className="text-center text-[10px] text-muted">{h % 3 === 0 ? `${h}h` : ''}</span>)}
              {grid.map((r, d) => [<span key={'d' + d} className="pr-2 text-[12px] font-semibold">{DAYS[d].slice(0, 3)}.</span>,
                ...r.map((x, h) => <span key={d + '-' + h} title={`${DAYS[d]} ${h} h : ${x.n} commandes${x.n ? ` · ${nf((x.c / x.n) * 100, 0)} % confirmées` : ''}`} className="h-7 rounded-[4px]" style={{ background: x.n ? `rgb(var(--c1) / ${0.08 + 0.92 * (x.n / maxCell)})` : 'rgb(var(--surface2))' }} />)])}
            </div>
            <div className="mt-3 flex items-center gap-2 text-[11px] text-muted"><span>moins</span><span className="h-2.5 w-28 rounded-sm" style={{ background: 'linear-gradient(90deg, rgb(var(--c1) / .08), rgb(var(--c1)))' }} /><span>plus de commandes</span></div>
          </div>
          <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card">
            <b className="text-[14px]">Par jour de la semaine</b>
            {byDay.map((x, i) => (
              <div key={i} className="grid grid-cols-[72px_1fr_96px] items-center gap-2 text-[12.5px]"><span className={cx(i === bestDay[0].i && 'font-bold')}>{DAYS[i]}</span>
                <span className="h-3 overflow-hidden rounded-full bg-surface2"><span className="block h-full rounded-full bg-c1" style={{ width: `${(x.n / Math.max(1, bestDay[0].n)) * 100}%` }} /></span>
                <span className="tnum text-right"><b>{nf(x.n)}</b> <span className="text-muted">{x.n ? `${nf((x.c / x.n) * 100, 0)} % conf.` : ''}</span></span></div>))}
            <div className="mt-auto flex items-start gap-2 rounded-xl bg-goldsoft/70 p-3 text-[12.5px]"><Sparkles size={15} className="mt-0.5 shrink-0 text-accent" />
              <span>{tot ? <>Concentre ton budget le <b>{DAYS[bestDay[0].i].toLowerCase()}</b> et le <b>{DAYS[bestDay[1].i].toLowerCase()}</b>, entre <b>{bestSlot.h} h et {(bestSlot.h + 3) % 24} h</b>. Programme la diffusion dans le Gestionnaire de publicités (heure de chaque pays).</> : 'Pas assez de commandes sur la période.'}</span></div>
          </div>
        </div>
      </Section>

      <Section n={4} t="Ce qui se vend le plus vite" sub={`Unités livrées par jour sur la période (${P.label}). « Valeur sûre » : rentable et à son rythme habituel au moins 7 semaines sur 8, sans baisse récente (4 dernières semaines au moins à 90 % des 4 d’avant). La régularité compte les semaines rentables et à au moins 70 % de son rythme.`}
        right={<Seg value={vel} onChange={(v) => setVel(v as any)} items={[['produits', 'Produits'], ['niches', 'Niches']]} />}>
        <div className="grid gap-3 md:grid-cols-3">
          <Insight i={Rabbit} l="Le plus rapide" v={speed[0] ? speed[0].p.name : '—'} sub={speed[0] ? `${nf(speed[0].upd, 1)} unités par jour · 100 unités en ${nf(speed[0].d100 ?? 0, 0)} jours` : ''} tone="bg-goldsoft text-accent" />
          <Insight i={ShieldCheck} l="Valeurs sûres" v={`${speed.filter((x) => x.safe).length} produit${speed.filter((x) => x.safe).length > 1 ? 's' : ''}`} sub={speed.filter((x) => x.safe).slice(0, 3).map((x) => x.p.name).join(', ') || 'aucun pour le moment'} tone="bg-pos/10 text-pos" />
          <Insight i={Gauge} l="Niche la plus rapide" v={nicheSpeed[0]?.n ?? '—'} sub={nicheSpeed[0] ? `${nf(nicheSpeed[0].per, 1)} unités par jour et par produit` : ''} tone="bg-c1/10 text-c1" />
        </div>
        {vel === 'produits' ? (
          <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-card">
            <div className="grid min-w-[860px] grid-cols-[34px_minmax(200px,1.6fr)_minmax(160px,1fr)_110px_120px_110px_110px] items-center gap-3 border-b border-line px-4 py-2.5 text-[11px] font-bold uppercase tracking-[.06em] text-muted">
              <span>#</span><span>Produit</span><span>Vitesse (unités / jour)</span><span className="text-right">100 unités en</span><span>12 semaines</span><span className="text-right">Régularité</span><span className="text-right">Bénéfice</span>
            </div>
            {speed.map((x, i) => (
              <Link key={x.pid} to={`/produits/${x.pid}`} className="grid min-w-[860px] grid-cols-[34px_minmax(200px,1.6fr)_minmax(160px,1fr)_110px_120px_110px_110px] items-center gap-3 border-b border-line px-4 py-2.5 text-[13px] last:border-0 hover:bg-surface2/60">
                <span className="tnum font-bold text-muted">{i + 1}</span>
                <span className="flex min-w-0 flex-col"><span className="flex items-center gap-2"><b className="truncate">{x.p.name}</b>{x.safe && <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-pos/10 px-2 py-0.5 text-[10.5px] font-bold text-pos"><ShieldCheck size={11} />valeur sûre</span>}</span><span className="flex items-center gap-1.5 text-[11.5px] text-muted"><NicheArt n={x.niche} size={18} />{x.niche}</span></span>
                <span className="flex items-center gap-2"><span className="h-2.5 flex-1 overflow-hidden rounded-full bg-surface2"><span className="block h-full rounded-full" style={{ width: `${(x.upd / maxUpd) * 100}%`, background: NCOL[x.niche] }} /></span><b className="tnum w-10 text-right">{nf(x.upd, 1)}</b></span>
                <span className="tnum text-right">{x.d100 ? `${nf(x.d100, 0)} j` : '—'}</span>
                <svg viewBox="0 0 120 28" className="h-7 w-[120px]" aria-hidden>{(() => { const mx = Math.max(1, ...x.spark), bw = 120 / x.spark.length; return x.spark.map((v, j) => <rect key={j} x={j * bw + 1} y={28 - (v / mx) * 26} width={bw - 2} height={Math.max(1, (v / mx) * 26)} rx="1.5" fill={NCOL[x.niche]} opacity={j === x.spark.length - 1 ? 1 : 0.55} />) })()}</svg>
                <span className="flex items-center justify-end gap-1.5"><span className="flex gap-[2px]">{Array.from({ length: 8 }, (_, j) => <span key={j} className={cx('h-3 w-1.5 rounded-sm', j < Math.round(x.stab * 8) ? 'bg-pos' : 'bg-surface2')} />)}</span><b className="tnum text-[12px]">{nf(x.stab * 8, 0)}/8</b></span>
                <b className={cx('tnum text-right', x.profit < 0 && 'text-neg')}>{compact(x.profit)} F</b>
              </Link>))}
            {!speed.length && <p className="p-4 text-[13px] text-muted">Aucune vente sur la période et la sélection.</p>}
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {nicheSpeed.map((x, i) => (
              <button key={x.n} onClick={() => setFilters({ niches: [x.n] })} className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 text-left shadow-card hover:bg-surface2/40">
                <span className="flex items-center gap-2"><span className="tnum text-[22px] font-extrabold text-muted">{i + 1}</span><NicheArt n={x.n} size={52} /><b className="text-[15px] leading-tight">{x.n}</b></span>
                <span className="flex items-baseline gap-1.5"><b className="tnum text-[26px] leading-none">{nf(x.per, 1)}</b><span className="text-[12px] text-muted">unités par jour et par produit</span></span>
                <span className="h-2.5 overflow-hidden rounded-full bg-surface2"><span className="block h-full rounded-full" style={{ width: `${(x.per / maxNs) * 100}%`, background: NCOL[x.n] }} /></span>
                <span className="grid grid-cols-3 gap-px overflow-hidden rounded-xl bg-line text-[12px]">{[['Produits', nf(x.prods)], ['Valeurs sûres', `${x.safe}`], ['Bénéfice', `${compact(x.profit)} F`]].map(([l, v]) => <span key={l} className="flex flex-col bg-surface px-2.5 py-1.5"><span className="text-[10.5px] text-muted">{l}</span><b className="tnum">{v}</b></span>)}</span>
                <span className="text-[11.5px] text-muted">Régularité moyenne : {nf(x.stab * 100, 0)} % des semaines · clique pour filtrer</span>
              </button>))}
          </div>)}
      </Section>
    </div>
  )
}
