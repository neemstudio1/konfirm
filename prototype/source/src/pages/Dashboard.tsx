import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowUpRight, CalendarClock, ChevronRight, PhoneOff, Send, Sparkles, TrendingDown, TriangleAlert } from 'lucide-react'
import { buckets, marketStats, matured, rates as aRates } from '../lib/analytics'
import { useApp, useOrders, usePrevOrders } from '../store'
import { DAY_MS, MOTIFS, Order, STATUS } from '../data/mock'
import { Button, Card, CountryTag, PageHeader, Seg, ago, cx } from '../components/ui'
import { FinanceBoard } from '../components/FinanceBoard'
import { WinRatePanel } from '../components/winrate'
import { Donut } from '../components/fun'
import { StartBanner } from './Help'
import { C, Delta, Fig, Gauge, HeroKpis, Legend, Panel, PriorityList, Prio, Spark, SplitBars, TH, TargetBar, TrendChart, compact, nf } from '../components/viz'

export const CONFIRMED = ['confirmee', 'envoyee', 'en_livraison', 'livree', 'refusee']
export function rates(list: Order[]) {
  list = list.filter((o) => !o.test) // les commandes de test (produit sans stock) ne comptent pas dans les taux
  const n = list.length || 1
  const conf = list.filter((o) => CONFIRMED.includes(o.status)).length
  const deliv = list.filter((o) => o.status === 'livree').length
  const unr = list.filter((o) => o.status === 'injoignable').length
  const cancel = list.filter((o) => o.status === 'annulee').length
  return { n: list.length, conf, deliv, unr, cancel, confR: (conf / n) * 100, delivR: (deliv / n) * 100, unrR: (unr / n) * 100 }
}

const DAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
const d1 = (v: number) => nf(v, 1)
const fmtDate = (t: number) => new Date(t).toLocaleDateString('fr-FR')
const STAGE_COLORS = ['rgb(var(--c1) / .45)', 'rgb(var(--warn))', 'rgb(var(--c1))', 'rgb(var(--c3))', 'rgb(var(--neg) / .75)']
// Anneau « réel face à l'objectif » : l'arc montre le taux, le trait jaune l'objectif
function GoalRing({ label, v, target, delta, color, note }: { label: string; v: number | null; target: number; delta: number | null; color: string; note?: string }) {
  const S = 132, r = 52, L = 2 * Math.PI * r, f = Math.max(0, Math.min(100, v ?? 0)) / 100, a = (target / 100) * 2 * Math.PI - Math.PI / 2
  const gap = v === null ? null : v - target, tone = gap === null ? 'text-muted' : gap >= 0 ? 'text-pos' : gap >= -5 ? 'text-warn' : 'text-neg'
  return (
    <div className="flex flex-col items-center gap-1 text-center">
      <svg width={S} height={S} viewBox={`0 0 ${S} ${S}`} role="img" aria-label={`${label} ${v === null ? 'pas encore connue' : `${nf(v, 1)} %`}, objectif ${target} %`}>
        <circle cx={S / 2} cy={S / 2} r={r} fill="none" stroke="rgb(var(--surface2))" strokeWidth="13" />
        {v !== null && <circle cx={S / 2} cy={S / 2} r={r} fill="none" stroke={color} strokeWidth="13" strokeLinecap="round" strokeDasharray={`${L * f} ${L}`} transform={`rotate(-90 ${S / 2} ${S / 2})`} />}
        <line x1={S / 2 + (r - 11) * Math.cos(a)} y1={S / 2 + (r - 11) * Math.sin(a)} x2={S / 2 + (r + 11) * Math.cos(a)} y2={S / 2 + (r + 11) * Math.sin(a)} stroke="rgb(var(--gold))" strokeWidth="4" strokeLinecap="round" />
        <text x="50%" y="50%" textAnchor="middle" fontSize="25" fontWeight="800" fill="rgb(var(--ink))">{v === null ? '—' : nf(v, 0)}<tspan fontSize="13" fill="rgb(var(--muted))"> %</tspan></text>
        <text x="50%" y="64%" textAnchor="middle" fontSize="10.5" fill="rgb(var(--muted))">objectif {target} %</text>
      </svg>
      <b className="text-[13px]">{label}</b>
      <span className={cx('text-[11.5px] font-semibold', tone)}>{gap === null ? 'pas encore connue' : gap >= 0 ? `✓ objectif atteint (+${nf(gap, 1)} pt)` : `${gap >= -5 ? '⚠' : '✕'} ${nf(Math.abs(gap), 1)} pt sous l’objectif`}</span>
      {delta !== null && <span className="text-[11px] text-muted">{delta >= 0 ? '▲' : '▼'} {nf(Math.abs(delta), 1)} pt vs période préc.</span>}
      {note && <span className="text-[10.5px] text-muted">{note}</span>}
    </div>
  )
}
const RECENT = 3 * DAY_MS // livraisons encore inconnues sur les 3 derniers jours

export default function Dashboard() {
  const { filters, setFilters, state, openAssistant } = useApp()
  const goals = state.settings.goals
  const nav = useNavigate()
  const list = useOrders()
  const prevList = usePrevOrders()
  const all = useOrders({ ignorePeriod: true })
  const r = aRates(list), rp = aRates(prevList)
  const rm = aRates(matured(list)), rpm = aRates(matured(prevList))
  const okPrev = prevList.length >= 15
  // Livrées et CA livré : comptés le jour de la livraison (comme dans Santé financière et Finances)
  const span = filters.period.to - filters.period.from
  const dlIn = (a: number, b: number) => all.filter((o) => !o.test && o.deliveredAt && o.deliveredAt >= a && o.deliveredAt <= b)
  const dl = useMemo(() => dlIn(filters.period.from, filters.period.to), [all, filters.period])
  const dlp = useMemo(() => dlIn(filters.period.from - span - 1, filters.period.from - 1), [all, filters.period])
  const caL = dl.reduce((s2, o) => s2 + o.amountXof, 0), caLp = dlp.reduce((s2, o) => s2 + o.amountXof, 0)
  const caByM = dl.reduce((m, o) => { m[o.country] = (m[o.country] ?? 0) + o.amountXof; return m }, {} as Record<string, number>)
  const pctDelta = (a: number, b: number) => (okPrev && b ? ((a - b) / b) * 100 : null)
  const ptDelta = (a: number, b: number) => (okPrev ? a - b : null)

  const spanDays = (filters.period.to - filters.period.from) / DAY_MS
  const [gran, setGran] = useState<'day' | 'week'>(spanDays > 31 ? 'week' : 'day')
  const bs = useMemo(() => buckets(gran === 'day' ? Math.max(filters.period.from, Date.now() - 45 * DAY_MS) : filters.period.from, filters.period.to, gran), [filters.period, gran])
  const pts = useMemo(() => bs.map((b) => {
    const l = list.filter((o) => o.createdAt >= b.from && o.createdAt <= b.to)
    const x = aRates(l)
    const fresh = Date.now() - b.from < RECENT
    const cad = all.filter((o) => !o.test && o.deliveredAt && o.deliveredAt >= b.from && o.deliveredAt <= b.to).reduce((s2, o) => s2 + o.amountXof, 0)
    return { label: b.label, from: b.from, n: x.n, conf: x.conf, deliv: fresh ? null : x.deliv, confR: x.n ? x.confR : null, delivR: x.n && !fresh ? x.delivR : null, ca: cad }
  }), [list, all, bs])
  const fresh = pts.filter((p) => Date.now() - p.from < RECENT)
  const gap: [string, string] | null = fresh.length ? [fresh[0].label, pts[pts.length - 1].label] : null

  const ms = useMemo(() => marketStats(list, prevList), [list, prevList])
  const weeks = useMemo(() => buckets(Date.now() - 34 * DAY_MS, Date.now(), 'week').slice(-5), [])
  const trend = (code: string) => weeks.map((w) => { const x = aRates(all.filter((o) => o.country === code && o.createdAt >= w.from && o.createdAt <= w.to)); return x.n >= 3 ? x.confR : null })

  const contacted = list.filter((o) => o.status !== 'nouvelle' && !['sans_whatsapp', 'numero_invalide', 'doublon'].includes(o.motif || '')).length
  const replied = list.filter((o) => o.messages.some((m) => m.who === 'client')).length
  const funnel = [['Reçues', r.n], ['Contactées', contacted], ['Ont répondu', replied], ['Confirmées', r.conf], ['Livrées', r.deliv]] as [string, number][]

  const todo = {
    human: all.filter((o) => o.status === 'a_traiter').length,
    ship: all.filter((o) => o.status === 'confirmee').length,
    report: all.filter((o) => o.status === 'reportee').length,
    call: all.filter((o) => o.status === 'injoignable' && o.motif === 'sans_whatsapp').length,
  }
  const alerts = ms.filter((m) => m.r.n >= 6 && (m.r.confR < goals.conf - 5 || (m.dConf !== null && m.dConf <= -3))).sort((a, b) => a.r.confR - b.r.confR)
  const prios: Prio[] = [
    ...(todo.human ? [{ icon: TriangleAlert, tone: 'neg' as const, title: `${todo.human} conversations attendent un humain`, sub: 'L’agent a passé la main : prix discuté, réclamation ou adresse floue', to: '/a-traiter' }] : []),
    ...alerts.slice(0, 2).map((m) => ({
      icon: TrendingDown, tone: 'warn' as const, title: `Confirmation basse · ${m.name}`,
      sub: `${d1(m.r.confR)} % pour un objectif de ${goals.conf} %${m.topMotif ? ` · motif n° 1 : ${m.topMotif.label.toLowerCase()}` : ''}`,
      onClick: () => openAssistant(`Que se passe-t-il au marché ${m.name} ? Explique brièvement et donne 3 pistes concrètes.`),
      extra: <span className="hidden items-center gap-1 rounded-md bg-brandsoft px-2 py-1 text-[11.5px] font-semibold text-brandink sm:flex"><Sparkles size={12} />Pourquoi ?</span>,
    })),
    ...(todo.ship ? [{ icon: Send, tone: 'info' as const, title: `${todo.ship} commandes confirmées à envoyer`, sub: 'À transmettre au livreur ou à la 3PL', to: '/commandes?status=confirmee' }] : []),
    ...(todo.report ? [{ icon: CalendarClock, tone: 'warn' as const, title: `${todo.report} livraisons reportées`, sub: 'Le client a demandé une autre date : l’agent relance la veille', to: '/commandes?status=reportee' }] : []),
    ...(todo.call ? [{ icon: PhoneOff, tone: 'neg' as const, title: `${todo.call} clients sans WhatsApp`, sub: 'À appeler par téléphone', to: '/commandes?status=injoignable' }] : []),
  ].slice(0, 5)

  const handled = list.filter((o) => o.status !== 'nouvelle')
  const auto = handled.filter((o) => !o.takeover && o.status !== 'a_traiter').length
  const mot = useMemo(() => {
    const m: Record<string, number> = {}
    list.filter((o) => ['annulee', 'injoignable', 'refusee'].includes(o.status)).forEach((o) => { const k = o.motif || 'autre'; m[k] = (m[k] || 0) + 1 })
    const tot = Object.values(m).reduce((a, b) => a + b, 0) || 1
    return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => ({ label: MOTIFS[k] || 'Autre', n: v, p: (v / tot) * 100 }))
  }, [list])
  const heat = useMemo(() => {
    const g = Array.from({ length: 7 }, () => Array(24).fill(0))
    list.forEach((o) => { const d = new Date(o.createdAt); g[(d.getDay() + 6) % 7][d.getHours()]++ })
    return { g, max: Math.max(...g.flat(), 1) }
  }, [list])

  const vs = 'période préc.'
  const watch = ms.filter((m) => m.r.n >= 6 && (m.r.confR < goals.conf || (m.dConf !== null && m.dConf <= -3))).sort((a, b) => a.r.confR - b.r.confR)
  const agentMsgs = list.reduce((s2, o) => s2 + o.messages.filter((m) => m.who === 'agent').length, 0)
  const feedLong = useMemo(() => all.flatMap((o) => o.events.map((e) => ({ ...e, o }))).filter((e) => e.at <= Date.now()).sort((a, b) => b.at - a.at).slice(0, 7), [all])
  const tiles = [
    { l: 'À traiter par un humain', v: todo.human, to: '/a-traiter', i: TriangleAlert, c: 'bg-neg/10 text-neg' },
    { l: 'Confirmées à envoyer à la 3PL', v: todo.ship, to: '/commandes?status=confirmee', i: Send, c: 'bg-pos/10 text-pos' },
    { l: 'Livraisons reportées à suivre', v: todo.report, to: '/commandes?status=reportee', i: CalendarClock, c: 'bg-warn/15 text-warn' },
    { l: 'Sans WhatsApp · à appeler', v: todo.call, to: '/commandes?status=injoignable', i: PhoneOff, c: 'bg-c3/10 text-c3' },
  ]
  const STG: { k: string; l: string; st: string[] }[] = [
    { k: 'confirmer', l: 'À confirmer', st: ['nouvelle', 'contactee', 'discussion', 'a_traiter'] },
    { k: 'relancer', l: 'À relancer', st: ['injoignable', 'reportee', 'liste_attente'] },
    { k: 'route', l: 'En route', st: ['confirmee', 'envoyee', 'en_livraison'] },
    { k: 'livrees', l: 'Livrées', st: ['livree'] },
    { k: 'perdues', l: 'Perdues', st: ['annulee', 'refusee'] },
  ]
  const real = list.filter((o) => !o.test)
  const stages = STG.map((g) => ({ ...g, n: real.filter((o) => g.st.includes(o.status)).length }))
  const COLS = 'minmax(220px,1.5fr) .6fr minmax(230px,1.6fr) minmax(230px,1.6fr) 100px .6fr .6fr'

  return (
    <>
      <PageHeader title="Tableau de bord"
        sub={`${filters.period.label} · du ${fmtDate(filters.period.from)} au ${fmtDate(Math.min(filters.period.to, Date.now()))} · tout se met à jour avec la période, les boutiques et les marchés choisis en haut · FCFA`}
        right={<Button onClick={() => openAssistant('Fais-moi un point rapide sur la période : ce qui va bien, ce qui coince, et les 3 actions prioritaires.')}><Sparkles size={15} />Faire le point avec l’assistant</Button>} />

      <StartBanner />

      <FinanceBoard />

      <WinRatePanel />

      <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 shadow-card">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex flex-col"><b className="text-[17px]">Commandes et confirmation</b><span className="text-[12.5px] text-muted">{filters.period.label} · du {fmtDate(filters.period.from)} au {fmtDate(Math.min(filters.period.to, Date.now()))} · reçues et confirmées : date de commande · livrées et CA : date de livraison, comme dans Santé financière · hors commandes de test</span></span>
          <span className="ml-auto" />
          <Link to="/performance" className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-brandink hover:underline">Performance par marché<ArrowUpRight size={13} /></Link>
          <Link to="/commandes" className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-brandink hover:underline">Commandes<ArrowUpRight size={13} /></Link>
        </div>
        <HeroKpis vs={vs} items={[
          { label: 'Commandes reçues', info: 'Toutes les commandes Shopify reçues sur la période, quel que soit leur statut.', v: nf(r.n), spark: pts.map((p) => p.n), delta: pctDelta(r.n, rp.n) },
          { label: 'Taux de confirmation', info: 'Commandes confirmées par le client ÷ commandes reçues.', v: d1(r.confR), u: '%', spark: pts.map((p) => p.confR), delta: ptDelta(r.confR, rp.confR), unit: 'pt' },
          { label: 'Taux de livraison', info: 'Parmi les commandes confirmées de la période, la part déjà livrée et encaissée (même calcul que dans Santé financière). Les commandes des 3 derniers jours ne sont pas encore toutes livrées. La variation ne compte que les commandes de plus de 3 jours.', v: d1(r.delivR), u: '%', spark: pts.map((p) => p.delivR), delta: ptDelta(rm.delivR, rpm.delivR), unit: 'pt' },
          { label: 'CA livré', info: 'Montant des commandes livrées et encaissées pendant la période, compté le jour de la livraison, en FCFA. Même chiffre que dans Santé financière.', v: nf(caL), u: 'FCFA', spark: pts.map((p) => p.ca), delta: pctDelta(caL, caLp) },
        ]} />
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-line sm:grid-cols-4 xl:grid-cols-7">
          {([
            ['Commandes confirmées', nf(r.conf), `${nf(r.confR, 1)} % des reçues`, '/commandes?status=confirmee', ''],
            ['Déjà livrées', nf(r.deliv), `${nf(r.delivR, 1)} % des confirmées`, '/livraisons', ''],
            ['Commandes livrées', nf(dl.length), 'livrées pendant la période', '/livraisons', ''],
            ['Injoignables', `${d1(r.unrR)} %`, `${nf(r.unr)} commandes`, '/commandes?status=injoignable', r.unrR > 20 ? 'text-neg' : ''],
            ['En attente d’un humain', nf(todo.human), 'l’agent a passé la main', '/a-traiter', todo.human > 10 ? 'text-neg' : ''],
            ['Délai du 1er message', '48 s', 'après la commande', '/agent', ''],
            ['Réponse client médiane', r.medianReplyMin === null ? '—' : `${nf(r.medianReplyMin)} min`, 'après le 1er message', '/conversations', ''],
          ] as const).map(([l, v, sub, to, tone]) => (
            <Link key={l} to={to} className="flex flex-col gap-0.5 bg-surface px-3.5 py-3 transition hover:bg-surface2">
              <span className="text-[11.5px] text-muted">{l}</span><b className={cx('tnum text-[16px]', tone)}>{v}</b><span className="truncate text-[11px] text-muted">{sub}</span>
            </Link>
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-2 rounded-xl border border-line p-4"><b className="text-[13.5px]">Que deviennent les commandes reçues</b><span className="-mt-1.5 text-[12px] text-muted">statut actuel des commandes de la période</span>
            <Donut data={stages.map((g, i) => ({ label: g.l, v: g.n, color: STAGE_COLORS[i] }))} center={nf(r.n)} centerSub="reçues" fmt={(v) => nf(v)} onPick={(d) => { const g = stages.find((x) => x.l === d.label); if (g) nav(`/commandes?status=stage:${g.k}`) }} /></div>
          <div className="flex flex-col gap-3 rounded-xl border border-line p-4"><b className="text-[13.5px]">Face aux objectifs</b><span className="-mt-2.5 text-[12px] text-muted">objectifs réglés dans Paramètres</span>
            <div className="grid flex-1 grid-cols-2 items-center gap-2">
              <GoalRing label="Confirmation" note="confirmées ÷ reçues" v={r.confR} target={goals.conf} delta={ptDelta(r.confR, rp.confR)} color={C.c1} />
              <GoalRing label="Livraison" v={r.n ? r.delivR : null} target={goals.deliv} delta={ptDelta(rm.delivR, rpm.delivR)} color={C.c3} note="livrées ÷ confirmées" />
            </div>
          </div>
          <div className="flex flex-col gap-2 rounded-xl border border-line p-4 lg:col-span-2 2xl:col-span-1"><b className="text-[13.5px]">À faire maintenant</b><span className="-mt-1.5 text-[12px] text-muted">toutes périodes confondues</span>
            <div className="grid flex-1 grid-cols-2 gap-2 lg:grid-cols-4 2xl:grid-cols-2">
              {tiles.map((t) => (
                <Link key={t.l} to={t.to} className="group flex flex-col justify-between gap-2 rounded-xl bg-surface2/70 p-3 transition hover:bg-surface2">
                  <span className="flex items-center justify-between"><span className={cx('flex h-8 w-8 items-center justify-center rounded-lg', t.c)}><t.i size={15} /></span><ChevronRight size={15} className="text-muted transition group-hover:translate-x-0.5 group-hover:text-ink" /></span>
                  <span className="flex flex-col gap-0.5"><Fig v={nf(t.v)} size="md" /><span className="text-[12px] leading-tight text-muted">{t.l}</span></span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
        <Panel title="Commandes, confirmées et livrées" sub={`${gran === 'day' ? 'par jour' : 'par semaine ISO'} · date de commande`}
          right={<Seg value={gran} onChange={setGran} items={[['day', 'Jours'], ['week', 'Semaines']]} />}
          foot={gap ? 'Zone hachurée : les 3 derniers jours sont incomplets. Les livraisons n’y sont pas encore connues (jamais comptées comme 0) et les commandes du jour sont encore en cours de confirmation.' : undefined}>
          <Legend items={[{ label: 'Reçues', color: C.c1 }, { label: 'Confirmées', color: C.c2 }, { label: 'Livrées', color: C.c3, kind: 'dot' }, ...(gap ? [{ label: 'Période incomplète', kind: 'hatch' as const }] : [])]} />
          <TrendChart data={pts} gap={gap} height={260} tipFmt={(v) => nf(v)}
            series={[{ key: 'n', name: 'Reçues', color: C.c1, kind: 'area' }, { key: 'conf', name: 'Confirmées', color: C.c2, kind: 'line' }, { key: 'deliv', name: 'Livrées', color: C.c3, kind: 'dots' }]} />
        </Panel>

        <Panel title="Par marché" sub={`${ms.length} actifs · FCFA`} right={<Link to="/performance" className="flex items-center gap-1 text-[12.5px] font-semibold text-brandink hover:underline">Détail<ArrowUpRight size={13} /></Link>}>
          <SplitBars legend={['Confirmées', 'dont livrées']} rows={ms.slice(0, 6).map((m) => ({
            key: m.code, name: m.name, sub: `${nf(m.r.n)} cmd · conf. ${nf(m.r.confR, 0)} %`, a: m.r.conf, b: m.r.deliv, max: Math.max(...ms.map((x) => x.r.conf), 1),
            right: compact(caByM[m.code] ?? 0), rightSub: `livr. ${nf(m.r.delivR, 0)} %`, onClick: () => setFilters({ markets: [m.code] }),
          }))} />
        </Panel>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel title="Évolution des taux" sub={`confirmation et livraison · ${gran === 'day' ? 'par jour' : 'par semaine'} · %`}
          right={<Link to="/performance" className="flex items-center gap-1 text-[12.5px] font-semibold text-brandink hover:underline">Voir par marché<ArrowUpRight size={13} /></Link>}
          foot="Pointillés : objectifs. Zone hachurée : livraisons pas encore connues, jamais comptées comme 0.">
          <Legend items={[{ label: 'Confirmation', color: C.c1 }, { label: 'Livraison', color: C.c3, kind: 'dot' }, { label: `Objectifs ${goals.conf} % / ${goals.deliv} %`, color: C.muted, kind: 'dash' }]} />
          <TrendChart data={pts.map((p) => ({ ...p, confR: p.confR === null || Date.now() - p.from < DAY_MS ? null : +p.confR.toFixed(1), delivR: p.delivR === null ? null : +p.delivR.toFixed(1) }))} gap={gap} height={240} yDomain={[0, 100]} yTicks={[0, 25, 50, 75, 100]} tipFmt={(v) => `${nf(v, 1)} %`}
            refs={[{ y: goals.conf, color: C.c1, label: `objectif ${goals.conf}` }, { y: goals.deliv, color: C.c3, label: `objectif ${goals.deliv}` }]}
            series={[{ key: 'confR', name: 'Confirmation', color: C.c1, kind: 'area' }, { key: 'delivR', name: 'Livraison', color: C.c3, kind: 'dots' }]} />
        </Panel>
        <Panel title="Marchés à surveiller" sub={`sous ${goals.conf} % ou en baisse de 3 pt et plus`}>
          {watch.length === 0 && <p className="text-[13px] text-muted">Tous les marchés sont à l’objectif. Bravo.</p>}
          <div className="flex flex-col divide-y divide-line">
            {watch.slice(0, 5).map((m) => (
              <div key={m.code} className="flex items-center gap-3 py-3">
                <CountryTag c={m.code} />
                <span className="flex min-w-0 flex-1 flex-col"><b className="text-[13.5px]">{m.name}</b><span className="truncate text-[12px] text-muted">{m.topMotif ? `motif n° 1 : ${m.topMotif.label.toLowerCase()}` : 'aucun échec'}</span></span>
                <span className="flex flex-col items-end gap-1"><Fig v={nf(m.r.confR, 1)} u="%" size="md" className={m.r.confR < goals.conf - 5 ? 'text-neg' : ''} /><Delta v={m.dConf} unit="pt" /></span>
                <button onClick={() => openAssistant(`Que se passe-t-il au marché ${m.name} ? Explique brièvement et donne 3 pistes concrètes.`)} className="flex items-center gap-1 rounded-md bg-brandsoft px-2 py-1 text-[11.5px] font-semibold text-brandink hover:brightness-95"><Sparkles size={12} />Pourquoi ?</button>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <Panel title="Confirmation et livraison face aux objectifs" sub="même période, même périmètre · trait vertical : objectif"
        right={<Link to="/performance" className="flex items-center gap-1 text-[12.5px] font-semibold text-brandink hover:underline">Tous les marchés<ArrowUpRight size={13} /></Link>}
        foot={`Orange : à moins de 5 points de l’objectif. Rouge avec ⚠ : plus loin. La livraison ne compte que les commandes de plus de 3 jours. Tendance : confirmation sur 5 semaines, pointillé = objectif ${goals.conf} %.`}>
        <div className="-mx-2 overflow-x-auto"><div className="min-w-[1120px] px-2">
          <div className="grid items-center gap-4 border-b border-line pb-2.5" style={{ gridTemplateColumns: COLS }}>
            <TH sort>Marché</TH><TH right sort active>Commandes</TH><TH right>Confirmation réel / objectif</TH><TH right>Livraison réel / objectif</TH><TH right>Tendance</TH><TH right>Injoign.</TH><TH right>Annulées</TH>
          </div>
          {ms.map((m) => {
            const mm = aRates(matured(m.list))
            return (
              <button key={m.code} onClick={() => { setFilters({ markets: [m.code] }); nav('/commandes') }} title="Voir les commandes de ce marché"
                className="grid w-full items-center gap-4 border-b border-line py-2.5 text-left text-[13px] last:border-0 hover:bg-surface2/60" style={{ gridTemplateColumns: COLS }}>
                <span className="flex items-center gap-3"><CountryTag c={m.code} /><span className="flex flex-col"><b className="text-[13.5px]">{m.name}</b><span className="truncate text-[12px] text-muted">{m.topMotif ? `motif n° 1 : ${m.topMotif.label.toLowerCase()}` : 'aucun échec'}</span></span></span>
                <span className="tnum text-right font-semibold">{nf(m.r.n)}</span>
                <span className="flex justify-end"><TargetBar value={m.r.confR} target={goals.conf} scale={100} tolerance={5} fmt={(v) => `${nf(v, 1)} %`} /></span>
                <span className="flex justify-end">{mm.n >= 3 ? <TargetBar value={mm.delivR} target={goals.deliv} scale={100} tolerance={5} fmt={(v) => `${nf(v, 1)} %`} /> : <span className="text-[12.5px] text-muted">— pas encore connue</span>}</span>
                <span className="flex justify-end"><Spark data={trend(m.code)} w={76} h={24} target={goals.conf} color={(m.dConf ?? 0) <= -3 ? C.neg : C.c1} /></span>
                <span className="tnum text-right">{nf(m.r.unrR, 0)} %</span>
                <span className="tnum text-right">{nf(m.r.cancel)}</span>
              </button>
            )
          })}
        </div></div>
      </Panel>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <Panel title="De la commande à l’encaissement" sub="entonnoir de la période">
          <div className="flex h-[210px] gap-3 border-b border-line">
            {funnel.map(([l, v], i) => {
              const h = (v / (r.n || 1)) * 88
              return (
                <div key={l} className="relative flex-1" title={`${l} : ${nf(v)}`}>
                  <span className="tnum absolute inset-x-0 text-center text-[12px] font-bold" style={{ bottom: `calc(${h}% + 4px)` }}>{nf(v)}</span>
                  <span className={cx('absolute inset-x-[16%] bottom-0 rounded-t-[4px]', i === 0 ? 'bg-c1' : i === funnel.length - 1 ? 'bg-c3' : 'bg-c1/25 ring-1 ring-inset ring-c1/30')} style={{ height: `${h}%` }} />
                </div>
              )
            })}
          </div>
          <div className="flex gap-3">{funnel.map(([l, v]) => <span key={l} className="flex flex-1 flex-col items-center text-center text-[11.5px] leading-tight text-muted"><span>{l}</span><b className="tnum text-ink">{nf((v / (r.n || 1)) * 100, 0)} %</b></span>)}</div>
          <div className="grid grid-cols-3 border-t border-line pt-4">
            {[['Délai du 1er message', '48', 's'], ['Réponse client médiane', r.medianReplyMin === null ? '—' : nf(r.medianReplyMin), 'min'], ['Messages par confirmée', nf(agentMsgs / (r.conf || 1), 1), '']].map(([l, v, u], i) => (
              <div key={l} className={cx('flex flex-col gap-1.5 px-3', i > 0 && 'border-l border-line')}><span className="text-[12px] text-muted">{l}</span><Fig v={v} u={u || undefined} size="md" /></div>
            ))}
          </div>
        </Panel>
        <Panel title="À traiter en priorité" sub={`${prios.length} sujets`} right={<Link to="/a-traiter" className="flex items-center gap-1 text-[12.5px] font-semibold text-brandink hover:underline">File humaine<ArrowUpRight size={13} /></Link>}>
          {prios.length ? <PriorityList items={prios} /> : <p className="text-[13px] text-muted">Rien d’urgent. L’agent tient la boutique.</p>}
        </Panel>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Panel title="Prise en charge par l’agent" sub="sans intervention humaine">
          <Gauge value={auto} total={handled.length} label="commandes traitées de bout en bout par l’agent" />
          <div className="grid grid-cols-2 border-t border-line pt-4">
            <div className="flex flex-col gap-1.5 px-3"><span className="text-[12px] text-muted">Reprises par un humain</span><Fig v={nf(handled.filter((o) => o.takeover).length)} size="md" /></div>
            <div className="flex flex-col gap-1.5 border-l border-line px-3"><span className="text-[12px] text-muted">En attente d’un humain</span><Fig v={nf(handled.filter((o) => o.status === 'a_traiter').length)} size="md" /></div>
          </div>
        </Panel>

        <Panel title="Motifs d’échec" sub="annulées, injoignables, refusées">
          <div className="flex flex-col gap-3.5">
            {mot.map((m) => (
              <div key={m.label} className="flex flex-col gap-1.5">
                <div className="flex justify-between text-[13px]"><span>{m.label}</span><span className="tnum"><b>{nf(m.p, 0)} %</b> <span className="text-muted">· {m.n}</span></span></div>
                <div className="h-[7px] rounded-full bg-surface2"><div className="h-full rounded-full bg-c1" style={{ width: `${(m.p / (mot[0]?.p || 1)) * 100}%` }} /></div>
              </div>
            ))}
            {!mot.length && <p className="text-[13px] text-muted">Aucun échec sur la période.</p>}
          </div>
        </Panel>

        <Panel title="Commandes par heure" sub="jour × heure · pour caler les relances">
          <div className="flex flex-col gap-[3px] overflow-x-auto">
            {heat.g.map((row, di) => (
              <div key={di} className="grid min-w-[340px] items-center gap-[3px]" style={{ gridTemplateColumns: '30px repeat(24, minmax(8px, 1fr))' }}>
                <span className="text-[11px] text-muted">{DAYS[di]}</span>
                {row.map((v, h) => <div key={h} title={`${DAYS[di]} ${h} h · ${v} commandes`} className="h-[15px] rounded-[3px]" style={{ background: v ? `rgb(var(--c1) / ${0.12 + (v / heat.max) * 0.88})` : 'rgb(var(--surface2))' }} />)}
              </div>
            ))}
            <div className="grid min-w-[340px] gap-[3px]" style={{ gridTemplateColumns: '30px repeat(24, minmax(8px, 1fr))' }}><span />{Array.from({ length: 24 }, (_, h) => <span key={h} className="text-[10px] text-muted">{h % 6 === 0 ? `${h}h` : ''}</span>)}</div>
            <div className="flex items-center gap-2 pt-2 text-[11.5px] text-muted">Moins{[0.15, 0.35, 0.6, 0.85, 1].map((a) => <span key={a} className="h-2.5 w-4 rounded-[2px]" style={{ background: `rgb(var(--c1) / ${a})` }} />)}Plus</div>
          </div>
        </Panel>

        <Panel title="Activité de l’agent" right={<span className="flex items-center gap-1.5 text-[12px] font-semibold text-pos"><span className="h-2 w-2 animate-pulse rounded-full bg-pos" />En ligne</span>}>
          <div className="flex flex-col divide-y divide-line">
            {feedLong.map((e, i) => (
              <Link key={i} to={`/commandes/${encodeURIComponent(e.o.id)}`} className="flex items-start gap-3 py-2.5 hover:opacity-80">
                <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', STATUS[e.o.status].dot)} />
                <span className="flex min-w-0 flex-1 flex-col"><span className="truncate text-[13px]"><b>{e.o.id}</b> · {e.text}</span><span className="text-[12px] text-muted">{e.o.name} · {ago(e.at)}</span></span>
              </Link>
            ))}
          </div>
        </Panel>
      </div>
    </>
  )
}
