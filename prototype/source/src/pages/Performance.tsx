import { useMemo, useState } from 'react'
import { Circle, CircleCheck, CircleDashed, CircleDot, CircleX, Sparkles, TrendingDown, TrendingUp } from 'lucide-react'
import { useApp, useOrders, usePrevOrders } from '../store'
import { STORES } from '../data/mock'
import { Button, CountryTag, Drawer, PageHeader, Seg, cx } from '../components/ui'
import { C, Delta as DeltaPill, Fig, Gauge, HeroKpis, Legend, Panel, Spark, StatStrip, TH, TargetBar, TrendChart, nf } from '../components/viz'
import { MarketStat, matured, buckets, fmtPct, fmtPts, hours, marketStats, motifs, rates, series } from '../lib/analytics'

type Metric = 'confR' | 'delivR' | 'delivConfR' | 'unrR'
const METRICS: [Metric, string][] = [['confR', 'Confirmation'], ['delivR', 'Livraison'], ['delivConfR', 'Livraison des remis'], ['unrR', 'Injoignables']]

function Delta({ v, invert }: { v: number | null; invert?: boolean }) {
  if (v === null) return <span className="text-xs text-muted">—</span>
  const good = invert ? v <= 0 : v >= 0
  return <span className={cx('inline-flex items-center gap-0.5 text-xs font-semibold', good ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300')}>{v >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}{fmtPts(v)}</span>
}

export default function Performance() {
  const { filters, state, dispatch, openAssistant } = useApp()
  const cur = useOrders()
  const prev = usePrevOrders()
  const scoped = useOrders({ ignorePeriod: true })
  const goals = state.settings.goals
  const spanDays = (filters.period.to - filters.period.from) / 86_400_000
  const [gran, setGran] = useState<'day' | 'week'>(spanDays > 14 ? 'week' : 'day')
  const [metric, setMetric] = useState<Metric>('confR')
  const [open, setOpen] = useState<MarketStat | null>(null)
  const [sort, setSort] = useState<'n' | 'confR' | 'dConf' | 'delivR'>('n')

  const r = rates(cur), rp = rates(prev)
  const rm = rates(matured(cur)), rpm = rates(matured(prev))
  const dLiv = matured(cur).length >= 10 && prev.length >= 10 ? rm.delivR - rpm.delivR : null
  const d = (a: number, b: number) => (prev.length >= 10 ? a - b : null)
  const bs = useMemo(() => buckets(Math.max(filters.period.from, Math.min(...scoped.map((o) => o.createdAt))), filters.period.to, gran), [filters.period, gran, scoped])
  const global = useMemo(() => {
    const g = series(cur, bs)
    return g.map((x, i) => (Date.now() - bs[i].from < 3 * 86_400_000 ? { ...x, delivR: null, delivConfR: null, ...(Date.now() - bs[i].from < 86_400_000 ? { confR: null, unrR: null } : {}) } : x))
  }, [cur, bs])
  const freshIdx = bs.findIndex((b) => Date.now() - b.from < 3 * 86_400_000)
  const gap: [string, string] | null = freshIdx >= 0 ? [bs[freshIdx].label, bs[bs.length - 1].label] : null
  const ms = useMemo(() => marketStats(cur, prev), [cur, prev])
  const weeks = useMemo(() => buckets(Date.now() - 34 * 86_400_000, Date.now(), 'week').slice(-5), [])
  const wk = useMemo(() => Object.fromEntries(ms.map((m) => [m.code, series(scoped.filter((o) => o.country === m.code), weeks)])), [ms, scoped, weeks])
  const val = (x: any, k: Metric) => (x.n >= 3 ? x[k] : null)
  const sorted = [...ms].sort((a, b) => sort === 'n' ? b.r.n - a.r.n : sort === 'confR' ? b.r.confR - a.r.confR : sort === 'delivR' ? b.r.delivR - a.r.delivR : (a.dConf ?? 0) - (b.dConf ?? 0))
  const counted = ms.filter((m) => m.r.n >= 6)
  const above = counted.filter((m) => m.r.confR >= goals.conf).length
  const top6 = counted.slice(0, 6)
  const [sel, setSel] = useState<string[]>(() => top6.slice(0, 3).map((m) => m.code))
  const toggleSel = (c: string) => setSel((x) => (x.includes(c) ? x.filter((y) => y !== c) : x.length >= 3 ? [...x.slice(1), c] : [...x, c]))
  const SEL_COL = [C.c1, C.c3, C.c2]
  const perMarket = useMemo(() => weeks.map((w, i) => { const row: any = { label: w.label }; top6.forEach((m) => { row[m.code] = val(wk[m.code][i], metric) }); return row }), [weeks, top6, wk, metric])
  const goalOf = (k: Metric) => (k === 'confR' ? goals.conf : k === 'delivR' ? goals.deliv : undefined)
  const COLS = 'minmax(190px,1.4fr) .5fr minmax(220px,1.5fr) .8fr minmax(220px,1.5fr) .8fr .7fr minmax(150px,1.1fr) 92px'
  const dg = (v: number) => nf(v, 1)

  return (
    <>
      <PageHeader title="Performance par marché" sub={`${filters.period.label} · comparé à la période précédente de même durée · clique sur un marché pour le détail`}
        right={<Button variant="primary" onClick={() => openAssistant('Fais-moi un point sur la performance des marchés sur la période : ce qui progresse, ce qui recule, et les 3 actions prioritaires.')}><Sparkles size={15} />Analyser avec l’assistant</Button>} />

      <HeroKpis vs="période préc." items={[
        { label: 'Taux de confirmation', info: 'Confirmées ÷ reçues.', v: dg(r.confR), u: '%', spark: global.map((x) => x.confR), delta: d(r.confR, rp.confR), unit: 'pt', sub: `objectif ${goals.conf} %` },
        { label: 'Taux de livraison', info: 'Livrées ÷ confirmées, sur les commandes de la période. Variation calculée sur les commandes de plus de 3 jours.', v: dg(r.delivR), u: '%', spark: global.map((x) => x.delivR), delta: dLiv, unit: 'pt', sub: `objectif ${goals.deliv} %` },
        { label: 'Livraison des colis remis', info: 'Livrées ÷ (livrées + refusées à la porte).', v: dg(r.delivConfR), u: '%', spark: global.map((x) => x.delivConfR), delta: d(r.delivConfR, rp.delivConfR), unit: 'pt' },
        { label: 'Injoignables', info: 'Commandes restées sans réponse après toutes les relances.', v: dg(r.unrR), u: '%', spark: global.map((x) => x.unrR), sparkColor: C.c3, delta: d(r.unrR, rp.unrR), unit: 'pt', invert: true },
      ]} />
      <StatStrip items={[
        { label: 'Commandes reçues', v: nf(r.n) },
        { label: 'Marchés actifs', v: nf(ms.length) },
        { label: 'Écart confirmation', v: fmtPts(r.confR - goals.conf).replace(' pts', ''), u: 'pt', tone: r.confR >= goals.conf ? 'pos' : 'neg' },
        { label: 'Écart livraison', v: fmtPts(r.delivR - goals.deliv).replace(' pts', ''), u: 'pt', tone: r.delivR >= goals.deliv ? 'pos' : 'neg' },
        { label: 'À confirmer en plus pour l’objectif', v: nf(Math.max(0, Math.ceil((goals.conf / 100) * r.n - r.conf))), u: 'cmd' },
        { label: 'Réponse client médiane', v: r.medianReplyMin === null ? '—' : nf(r.medianReplyMin), u: 'min' },
      ]} />

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
        <Panel title="Évolution des taux" sub={`${gran === 'day' ? 'par jour' : 'semaines ISO'} · date de commande · %`}
          right={<Seg value={gran} onChange={setGran} items={[['day', 'Jours'], ['week', 'Semaines']]} />}
          foot={gap ? 'Zone hachurée : période incomplète. Les livraisons n’y sont pas encore connues et la journée en cours n’est pas affichée (jamais comptées comme 0). Pointillés : objectifs.' : 'Pointillés : objectifs.'}>
          <Legend items={[{ label: 'Confirmation', color: C.c1 }, { label: 'Livraison', color: C.c3, kind: 'dot' }, { label: 'Injoignables', color: C.c2 }, ...(gap ? [{ label: 'Période incomplète', kind: 'hatch' as const }] : [])]} />
          <TrendChart data={global} gap={gap} height={280} yDomain={[0, 100]} yTicks={[0, 25, 50, 75, 100]} yFmt={(v) => `${v}`} tipFmt={(v) => `${nf(v, 1)} %`}
            refs={[{ y: goals.conf, color: C.c1, label: `objectif ${goals.conf}` }, { y: goals.deliv, color: C.c3, label: `objectif ${goals.deliv}` }]}
            series={[{ key: 'confR', name: 'Confirmation', color: C.c1, kind: 'area' }, { key: 'delivR', name: 'Livraison', color: C.c3, kind: 'dots' }, { key: 'unrR', name: 'Injoignables', color: C.c2, kind: 'line' }]} />
        </Panel>
        <Panel title="Objectifs" sub="repères de tous les graphiques">
          <Gauge value={above} total={counted.length} label={`marchés au-dessus de ${goals.conf} % de confirmation`} />
          <label className="flex flex-col gap-2 text-[13px]"><span className="flex justify-between"><span className="text-muted">Taux de confirmation visé</span><b className="tnum">{goals.conf} %</b></span><input type="range" min={50} max={95} value={goals.conf} onChange={(e) => dispatch({ type: 'settings', patch: { goals: { ...goals, conf: +e.target.value } } })} className="accent-[rgb(var(--c1))]" /></label>
          <label className="flex flex-col gap-2 text-[13px]"><span className="flex justify-between"><span className="text-muted">Taux de livraison visé</span><b className="tnum">{goals.deliv} %</b></span><input type="range" min={30} max={90} value={goals.deliv} onChange={(e) => dispatch({ type: 'settings', patch: { goals: { ...goals, deliv: +e.target.value } } })} className="accent-[rgb(var(--c1))]" /></label>
        </Panel>
      </div>

      <Panel title="Comparer les marchés" sub={`${METRICS.find((x) => x[0] === metric)![1].toLowerCase()} · 5 dernières semaines · %`}
        right={<Seg value={metric} onChange={setMetric} items={METRICS} />}
        foot="Clique sur un marché pour le mettre en avant (3 au maximum). Les autres restent en gris pour garder le repère.">
        <div className="flex flex-wrap gap-2">
          {top6.map((m) => {
            const k = sel.indexOf(m.code)
            return (
              <button key={m.code} onClick={() => toggleSel(m.code)} className={cx('flex items-center gap-2 rounded-full px-3 py-1.5 text-[12.5px] font-semibold ring-1 ring-inset transition', k >= 0 ? 'bg-surface ring-line' : 'text-muted ring-line/60 hover:text-ink')}>
                <span className="h-[3px] w-4 rounded-full" style={{ background: k >= 0 ? SEL_COL[k] : 'rgb(var(--muted) / .35)' }} />{m.name}
              </button>
            )
          })}
          {goalOf(metric) && <span className="flex items-center gap-2 px-2 text-[12.5px] text-muted"><span className="w-4 border-t-2 border-dashed border-muted" />objectif {goalOf(metric)} %</span>}
        </div>
        <TrendChart data={perMarket} height={280} yDomain={[0, 100]} yTicks={[0, 25, 50, 75, 100]} tipFmt={(v) => `${nf(v, 1)} %`}
          refs={goalOf(metric) ? [{ y: goalOf(metric)!, color: C.muted }] : []}
          series={[...top6.filter((m) => !sel.includes(m.code)).map((m) => ({ key: m.code, name: m.name, color: C.muted, kind: 'line' as const, muted: true })),
            ...sel.filter((c) => top6.some((m) => m.code === c)).map((c) => ({ key: c, name: top6.find((m) => m.code === c)!.name, color: SEL_COL[sel.indexOf(c)], kind: 'dots' as const }))]} />
      </Panel>

      <Panel title="Chaque marché, semaine par semaine" sub="chiffre : période choisie · courbe : 5 dernières semaines, point à partir de 3 commandes"
        right={<Seg value={metric} onChange={setMetric} items={METRICS} />}
        foot={goalOf(metric) ? `Pointillé orange : objectif de ${goalOf(metric)} %. Une courbe rouge signale une baisse de 3 points ou plus sur la période.` : 'Une courbe rouge signale une baisse de 3 points ou plus sur la période.'}>
        <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {counted.slice(0, 12).map((m) => {
            const data = wk[m.code].map((x: any) => val(x, metric))
            const dm = metric === 'confR' ? m.dConf : metric === 'delivR' ? m.dDeliv : metric === 'unrR' ? (m.prev.n >= 5 ? m.r.unrR - m.prev.unrR : null) : null
            const bad = metric === 'unrR' ? (dm ?? 0) >= 3 : (dm ?? 0) <= -3
            const cur = metric === 'delivR' ? rates(matured(m.list)).delivR : (m.r as any)[metric]
            return (
              <button key={m.code} onClick={() => setOpen(m)} className="flex flex-col gap-2.5 border-t border-line pt-3 text-left hover:opacity-80">
                <span className="flex items-center justify-between gap-2"><span className="flex items-center gap-2 text-[13px] font-semibold"><CountryTag c={m.code} />{m.name}</span><DeltaPill v={dm} unit="pt" invert={metric === 'unrR'} /></span>
                <Fig v={nf(cur, 1)} u="%" size="lg" />
                <span className="flex flex-col gap-1" style={{ width: 236 }}>
                  <Spark data={data} w={236} h={42} target={goalOf(metric)} color={bad ? C.neg : C.c1} />
                  <span className="flex justify-between text-[10.5px] text-muted">{weeks.map((w) => <span key={w.key}>{w.label}</span>)}</span>
                </span>
              </button>
            )
          })}
        </div>
      </Panel>

      <Panel title="Classement des marchés" sub="réel face à l’objectif · variation vs période précédente"
        right={<Seg value={sort} onChange={setSort} items={[['n', 'Volume'], ['confR', 'Confirmation'], ['delivR', 'Livraison'], ['dConf', 'Plus fortes baisses']]} />}
        foot="Trait vertical : objectif. Orange : à moins de 5 points. Rouge avec ⚠ : plus loin. Tendance : confirmation sur 5 semaines, pointillé = objectif.">
        <div className="-mx-2 overflow-x-auto"><div className="min-w-[1240px] px-2">
          <div className="grid items-center gap-4 border-b border-line pb-2.5" style={{ gridTemplateColumns: COLS }}>
            <TH>Marché</TH><TH right sort active={sort === 'n'} onClick={() => setSort('n')}>Cmd</TH><TH right sort active={sort === 'confR'} onClick={() => setSort('confR')}>Confirmation / objectif</TH><TH right sort active={sort === 'dConf'} onClick={() => setSort('dConf')}>Variation</TH>
            <TH right sort active={sort === 'delivR'} onClick={() => setSort('delivR')}>Livraison / objectif</TH><TH right>Remis livrés</TH><TH right>Injoign.</TH><TH>Motif n° 1</TH><TH right>Tendance</TH>
          </div>
          {sorted.map((m) => {
            const mm = rates(matured(m.list))
            return (
              <button key={m.code} onClick={() => setOpen(m)} className="grid w-full items-center gap-4 border-b border-line py-2.5 text-left text-[13px] last:border-0 hover:bg-surface2/60" style={{ gridTemplateColumns: COLS }}>
                <span className="flex items-center gap-3"><CountryTag c={m.code} /><b className="text-[13.5px]">{m.name}</b>{m.r.n < 6 && <span className="text-[11.5px] text-muted">peu de données</span>}</span>
                <span className="tnum text-right font-semibold">{nf(m.r.n)}</span>
                <span className="flex justify-end"><TargetBar value={m.r.confR} target={goals.conf} scale={100} tolerance={5} fmt={(v) => `${nf(v, 1)} %`} /></span>
                <span className="flex justify-end"><DeltaPill v={m.dConf} unit="pt" /></span>
                <span className="flex justify-end">{mm.n >= 3 ? <TargetBar value={mm.delivR} target={goals.deliv} scale={100} tolerance={5} fmt={(v) => `${nf(v, 1)} %`} /> : <span className="text-[12.5px] text-muted">— pas encore connue</span>}</span>
                <span className="tnum text-right">{fmtPct(m.r.delivConfR)}</span>
                <span className="tnum text-right">{fmtPct(m.r.unrR, 0)}</span>
                <span className="truncate text-muted">{m.topMotif ? `${m.topMotif.label} · ${fmtPct(m.topMotif.pct, 0)}` : '—'}</span>
                <span className="flex justify-end"><Spark data={wk[m.code].map((x: any) => val(x, 'confR'))} w={80} h={24} target={goals.conf} color={(m.dConf ?? 0) <= -3 ? C.neg : C.c1} /></span>
              </button>
            )
          })}
        </div></div>
      </Panel>

      <Panel title="Matrice marchés × semaines" sub="taux de confirmation · toutes dates des 5 dernières semaines">
        <div className="overflow-x-auto"><div className="min-w-[680px]">
          <div className="grid gap-1.5 pb-1.5" style={{ gridTemplateColumns: `200px repeat(${weeks.length}, minmax(0,1fr))` }}><span />{weeks.map((w) => <span key={w.key} className="text-center text-[12px] font-semibold text-muted">{w.label}</span>)}</div>
          {ms.map((m) => (
            <div key={m.code} className="grid items-center gap-1.5 pb-1.5" style={{ gridTemplateColumns: `200px repeat(${weeks.length}, minmax(0,1fr))` }}>
              <button onClick={() => setOpen(m)} className="flex items-center gap-2 text-left text-[13px] font-semibold hover:text-brandink"><CountryTag c={m.code} />{m.name}</button>
              {wk[m.code].map((c: any, i: number) => <Cell key={i} v={c.n >= 3 ? c.confR : null} n={c.n} goal={goals.conf} />)}
            </div>
          ))}
          <div className="flex flex-wrap gap-2 pt-3">
            {[['ok', 'Objectif atteint'], ['near', 'À moins de 5 pts'], ['mid', 'À 5 à 15 pts'], ['far', 'Plus de 15 pts'], ['none', 'Moins de 3 commandes']].map(([k, l]) => <span key={k} className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold', CELL[k].cls)}>{CELL[k].icon}{l}</span>)}
          </div>
        </div></div>
      </Panel>

      <MarketDrawer m={open} onClose={() => setOpen(null)} goals={goals} onAsk={(q) => { setOpen(null); openAssistant(q) }} />
    </>
  )
}

const CELL: Record<string, { cls: string; icon: any }> = {
  ok: { cls: 'bg-pos/10 text-pos', icon: <CircleCheck size={12} /> },
  near: { cls: 'bg-info/10 text-info', icon: <CircleDot size={12} /> },
  mid: { cls: 'bg-warn/15 text-warn', icon: <CircleDashed size={12} /> },
  far: { cls: 'bg-neg/10 text-neg', icon: <CircleX size={12} /> },
  none: { cls: 'hatch text-muted ring-1 ring-inset ring-line', icon: <Circle size={12} /> },
}
function Cell({ v, n, goal }: { v: number | null; n: number; goal: number }) {
  const k = v === null ? 'none' : v >= goal ? 'ok' : v >= goal - 5 ? 'near' : v >= goal - 15 ? 'mid' : 'far'
  return <span title={`${n} commandes`} className={cx('tnum flex h-9 items-center justify-center gap-1.5 rounded-lg text-[12px] font-semibold', CELL[k].cls)}>{v === null ? '' : <>{CELL[k].icon}{nf(v, 0)} %</>}</span>
}

function MarketDrawer({ m, onClose, goals, onAsk }: { m: MarketStat | null; onClose: () => void; goals: { conf: number; deliv: number }; onAsk: (q: string) => void }) {
  if (!m) return null
  const mot = motifs(m.list)
  const hs = hours(m.list).filter((h) => h.n >= 2).sort((a, b) => b.conf / b.n - a.conf / a.n)
  const funnel: [string, number][] = [['Commandes', m.r.n], ['Confirmées', m.r.conf], ['Livrées', m.r.deliv]]
  return (
    <Drawer open onClose={onClose} title={<div className="flex items-center gap-3"><CountryTag c={m.code} /><div className="flex flex-col"><b className="text-base">{m.name}</b><span className="text-xs text-muted">{m.r.n} commandes sur la période</span></div></div>}>
      <div className="flex flex-col gap-4 p-5">
        <div className="grid grid-cols-2 gap-2.5">
          {[['Confirmation', fmtPct(m.r.confR), m.dConf, false], ['Livraison', fmtPct(m.r.delivR), m.dDeliv, false], ['Remis livrés', fmtPct(m.r.delivConfR), null, false], ['Injoignables', fmtPct(m.r.unrR), m.prev.n >= 5 ? m.r.unrR - m.prev.unrR : null, true]].map(([l, v, dv, inv]: any) => (
            <div key={l} className="flex flex-col gap-0.5 rounded-xl bg-surface2 px-3 py-2.5"><span className="text-xs text-muted">{l}</span><b className="text-lg">{v}</b><Delta v={dv} invert={inv} /></div>
          ))}
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-semibold">Entonnoir</span>
          {funnel.map(([l, v], i) => <div key={l} className="flex items-center gap-3 text-[13px]"><span className="w-24">{l}</span><span className="h-2.5 flex-1 overflow-hidden rounded-full bg-surface2"><span className={cx('block h-full rounded-full', i === 2 ? 'bg-accent' : 'bg-brand')} style={{ width: `${(v / (m.r.n || 1)) * 100}%` }} /></span><b className="w-10 text-right">{v}</b></div>)}
          <span className="text-xs text-muted">Objectif de confirmation : {goals.conf} % · écart {fmtPts(m.r.confR - goals.conf)}</span>
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-semibold">Motifs d’échec</span>
          {mot.length ? mot.map((x) => <div key={x.key} className="flex items-center gap-3 text-[13px]"><span className="w-44">{x.label}</span><span className="h-2 flex-1 overflow-hidden rounded-full bg-surface2"><span className="block h-full rounded-full bg-h3" style={{ width: `${x.pct}%` }} /></span><b className="w-12 text-right">{fmtPct(x.pct, 0)}</b></div>) : <span className="text-[13px] text-muted">Aucun échec sur la période.</span>}
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-semibold">Par boutique</span>
          {STORES.filter((s) => s.markets.includes(m.code)).map((s) => { const r = rates(m.list.filter((o) => o.store === s.id)); return r.n ? <div key={s.id} className="flex justify-between rounded-xl bg-surface2 px-3 py-2 text-[13px]"><span>{s.name}</span><span className="text-muted">{r.n} cmd · <b className="text-ink">{fmtPct(r.confR)}</b> conf. · {fmtPct(r.delivR)} livr.</span></div> : null })}
        </div>
        {hs.length > 0 && <div className="flex flex-col gap-1.5 text-[13px]"><span className="font-semibold">Créneaux qui confirment le mieux</span><span className="text-muted">{hs.slice(0, 3).map((h) => `${h.h} h (${fmtPct((h.conf / h.n) * 100, 0)})`).join(' · ')}</span></div>}
        <Button variant="primary" onClick={() => onAsk(`Que se passe-t-il au marché ${m.name} ? Explique brièvement les chiffres et donne 3 pistes d’amélioration concrètes.`)}><Sparkles size={15} />Demander à l’assistant ce qui se passe ici</Button>
      </div>
    </Drawer>
  )
}
