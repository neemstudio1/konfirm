import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowRight, Users, Receipt, Truck, Landmark, PiggyBank, CheckCircle2, ChevronRight, ClipboardCopy, Download, Target } from 'lucide-react'
import { usePeriodWW } from '../components/period'
import { NOW, useApp, useCat } from '../store'
import { CMAP, DAY_MS } from '../data/mock'
import { weekWeights, countryCosts, aggPeriod, AGG0, Agg, NW, aggWeek, aggWeeks, allMoves, balance, courierDue, moneyMap, productWeeks, wDate, wFull, wLabel } from '../data/lifecycle'
import { Button, CountryTag, Input, PageHeader, cx } from '../components/ui'
import { BarsChart, C, HeroKpis, Legend, Panel, TH, compact, nf } from '../components/viz'
import { Ring } from '../components/gamify'
import { TIERS, tierOf } from './Forecast'
import { WeekNav } from './Weekly'

// ------------------------------------------------------------------ Comment l'argent bouge
const RULES: [string, string, string, string, string, string, string][] = [
  // action, où, trésorerie du pays, chez les livreurs, stock, CA livré, carte produit
  ['Commande reçue', 'Shopify (webhook / app)', '—', '—', '—', '—', 'Commandes de la semaine, CPL'],
  ['Commande confirmée', 'Agent IA, confirmatrice', '—', '—', '—', '—', 'Taux de confirmation'],
  ['Commande livrée', 'Livreur, statut manuel, import par l’agent', '—', '+ montant − frais du livreur', '− unités dans le pays', '+ montant, semaine de livraison', 'Livrées, unités, CA, CPA, bénéfice'],
  ['Colis refusé / retour', 'Livreur, statut manuel', '—', '− coût du retour', 'Inchangé (le colis revient)', '—', 'Coût des retours'],
  ['Reversement de l’agence', 'Saisie › Reversements', '+ montant reçu', '− montant reçu − frais', '—', '— (déjà compté à la livraison)', '—'],
  ['Pub par produit', 'Saisie › Pub par produit', '− compte choisi', '—', '—', '—', 'Pub, CPA réel, bénéfice'],
  ['Pub testing', 'Tests › Mettre à jour', '− compte choisi', '—', '—', '—', 'Coût par réservation du test'],
  ['Création d’expédition', 'Stock › Expéditions', '− achat (compte choisi)', '—', '+ en transit', '—', 'Point mort du produit'],
  ['Réception', 'Stock › Expéditions', '− transit (poids réel)', '—', 'En transit → en stock (sans les défectueux)', '—', 'Coût de revient réel par unité'],
  ['Frais de la semaine', 'Saisie › Frais', '− compte choisi', '—', '—', '—', 'Point mort si rattaché à un produit'],
  ['Apport, remboursement', 'Finances › Entrée', '+ compte choisi', '—', '—', '—', '—'],
  ['Virement entre comptes', 'Finances › Virement', '− compte A, + compte B', '—', '—', '—', '—'],
]
export function MoneyRules() {
  const { cat, ix, fee } = useCat()
  const P = usePeriodWW()
  const mm = moneyMap(cat, ix, NOW, fee)
  const due = courierDue(cat, NOW)
  const accM = Object.fromEntries(cat.accounts.map((a) => [a.id, a.market]))
  // Contrôles, du plus grave au moins grave, avec l'argent en jeu
  const last4 = ix.W.slice(NW - 5, NW - 1)
  const missRows = last4.flatMap((w) => Object.entries(aggWeek(cat, ix, w, (l) => l.id)).filter(([, x]) => x.missing).map(([k, x]) => ({ k, x })))
  const lateP = Object.entries(due).filter(([, x]) => x.due > 0 && x.weeks >= 2)
  const neg = cat.accounts.filter((a) => balance(cat, a.id, NOW) < 0)
  const arrived = cat.shipments.filter((s) => !s.rec && s.eta < NOW)
  const tests = cat.tests.filter((t) => (t.verdict === 'cours' || t.verdict === 'prolonge') && !t.spent && NOW - t.start > 2 * DAY_MS)
  const oldPub = cat.moves.filter((m) => m.manual && m.kind === 'pub')
  const checks = [
    { lvl: 3, on: neg.length > 0, t: `${neg.length} compte(s) à découvert`, amt: -neg.reduce((s, a) => s + balance(cat, a.id, NOW), 0), d: 'Une entrée oubliée (reversement, apport) ou une sortie passée sur le mauvais compte.', to: '/comptes', cta: 'Voir les comptes' },
    { lvl: 3, on: lateP.length > 0, t: `Reversements en retard : ${lateP.map(([m]) => CMAP[m].n).join(', ')}`, amt: lateP.reduce((s, [, x]) => s + x.due, 0), d: 'Plus de 2 semaines sans reversement : relance l’agence.', to: '/saisie/reversements', cta: 'Enregistrer un reversement' },
    { lvl: 2, on: missRows.length > 0, t: `${missRows.length} lignes produit × pays sans pub saisie`, amt: missRows.reduce((s, r) => s + r.x.marginC * 0 + r.x.revenue * 0.15, 0), d: 'Le bénéfice et le CPA de ces semaines sont faux tant que la pub manque. Montant : estimation de la pub manquante (15 % du CA).', to: '/saisie', cta: 'Saisir la pub' },
    { lvl: 2, on: arrived.length > 0, t: `${arrived.length} expédition(s) arrivée(s) mais pas réceptionnée(s)`, amt: arrived.reduce((s, x) => s + x.estCost, 0), d: 'Le transit n’est pas encore débité et le stock n’est pas disponible à la vente.', to: '/expeditions', cta: 'Réceptionner' },
    { lvl: 1, on: tests.length > 0, t: `${tests.length} test(s) en cours sans pub saisie`, amt: tests.reduce((s, t) => s + t.budget, 0), d: 'La pub des tests sort de la trésorerie quand tu mets le test à jour. Montant : budgets prévus.', to: '/tests', cta: 'Mettre à jour' },
    { lvl: 1, on: oldPub.length > 0, t: `${oldPub.length} sortie(s) « Pub evergreen » sans produit ni pays`, amt: -oldPub.reduce((s, m) => s + m.amount, 0), d: 'Elles comptent dans la trésorerie mais dans aucune carte produit.', to: '/finances/mouvements?cat=Pub%20evergreen', cta: 'Corriger' },
  ]
  const todo = checks.filter((c) => c.on).sort((a, b) => b.lvl - a.lvl || b.amt - a.amt), okN = checks.length - todo.length
  const LV: Record<number, [string, string]> = { 3: ['Urgent', 'bg-neg text-white'], 2: ['Important', 'bg-warn text-white'], 1: ['À faire', 'bg-surface2 text-ink'] }
  // Le circuit sur la période
  const per = aggPeriod(cat, ix, P.ww, () => 'all').all ?? AGG0
  const mv = allMoves(cat).filter((m) => m.at >= P.from && m.at <= P.to && accM[m.account])
  const sum = (f: (m: typeof mv[number]) => boolean) => mv.filter(f).reduce((s, m) => s + m.amount, 0)
  const reverse = sum((m) => m.kind === 'cod'), feesKept = -sum((m) => m.kind === 'livraison')
  const apports = sum((m) => m.amount > 0 && m.kind !== 'cod' && m.kind !== 'virement')
  const outs = [
    { l: 'Pub produits', v: -sum((m) => m.kind === 'pub'), c: C.c3 }, { l: 'Pub testing', v: -sum((m) => m.kind === 'pub_test'), c: 'rgb(var(--c3) / .6)' },
    { l: 'Achat de stock', v: -sum((m) => m.kind === 'achat'), c: C.c1 }, { l: 'Transit', v: -sum((m) => m.kind === 'expedition'), c: 'rgb(var(--c1) / .6)' },
    { l: 'Charges et frais', v: -sum((m) => m.kind === 'autre' && m.amount < 0), c: 'rgb(var(--warn))' },
  ].filter((x) => x.v > 0)
  const outT = outs.reduce((s, x) => s + x.v, 0)
  const Box = ({ t, v, sub, i: I }: { t: string; v: number; sub?: string; c?: string; i: any }) => <div className="kticket"><span className="stub text-muted"><I size={18} strokeWidth={1.8} /></span><div className="flex flex-col gap-0.5 py-2.5 pl-3.5 pr-3"><span className="text-[11.5px] font-semibold text-muted">{t}</span><b className="tnum text-[18px] leading-tight">{compact(v)} F</b>{sub && <span className="text-[11px] text-muted">{sub}</span>}</div></div>
  const Arrow = () => <span className="hidden items-center justify-center text-muted lg:flex"><ArrowRight size={22} /></span>
  return (
    <>
      <PageHeader title="Comment l’argent bouge" sub="Trois questions, dans l’ordre : qu’est-ce qui cloche et que faut-il faire ? Où est passé l’argent sur la période ? Où est-il maintenant, pays par pays ? Les règles de calcul sont en bas, pour référence." />

      <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5 shadow-card">
        <div className="flex flex-wrap items-center gap-3"><b className="text-[17px]">1 · À faire maintenant</b>
          <span className="flex items-center gap-1.5 text-[12.5px] text-muted"><span className="h-2 w-24 overflow-hidden rounded-full bg-surface2"><span className="block h-full rounded-full bg-pos" style={{ width: `${(okN / checks.length) * 100}%` }} /></span>{okN}/{checks.length} contrôles au vert</span></div>
        {todo.length === 0 ? <p className="flex items-center gap-2 rounded-xl bg-pos/10 p-3 text-[13px] text-pos"><CheckCircle2 size={17} />Tout est en ordre : les chiffres sont fiables.</p> :
          <div className="flex flex-col divide-y divide-line overflow-hidden rounded-xl border border-line">
            {todo.map((c) => (
              <div key={c.t} className="flex flex-wrap items-center gap-3 bg-surface px-4 py-3">
                <span className={cx('w-[78px] shrink-0 rounded-md px-2 py-0.5 text-center text-[11px] font-bold', LV[c.lvl][1])}>{LV[c.lvl][0]}</span>
                <span className="flex min-w-[220px] flex-1 flex-col"><b className="text-[13.5px]">{c.t}</b><span className="text-[12px] text-muted">{c.d}</span></span>
                <span className="flex flex-col items-end"><b className="tnum text-[15px]">{compact(c.amt)} F</b><span className="text-[10.5px] text-muted">en jeu</span></span>
                <Link to={c.to}><Button size="sm">{c.cta}</Button></Link>
              </div>
            ))}
          </div>}
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5 shadow-card">
        <div className="flex flex-wrap items-baseline gap-2"><b className="text-[17px]">2 · Le circuit de l’argent</b><span className="text-[12.5px] text-muted">{P.label} · {P.range}</span></div>
        <div className="grid items-stretch gap-3 lg:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1.2fr]">
          <div className="flex flex-col gap-2"><span className="text-[12px] font-bold uppercase tracking-wide text-muted">Clients</span><Box t="CA livré" v={per.revenue} sub={`${nf(per.delivered)} commandes livrées`} i={Users} /></div>
          <Arrow />
          <div className="flex flex-col gap-2"><span className="text-[12px] font-bold uppercase tracking-wide text-muted">Agences de livraison</span><Box t="Frais gardés" v={feesKept} sub="livraison, retours, commission" i={Receipt} /><Box t="Encore chez elles" v={mm.couriers} sub="aujourd’hui, à réclamer" i={Truck} /></div>
          <Arrow />
          <div className="flex flex-col gap-2"><span className="text-[12px] font-bold uppercase tracking-wide text-muted">Tes comptes</span><Box t="Reversé" v={reverse - feesKept} sub="arrivé sur les comptes" i={Landmark} />{apports > 0 && <Box t="Apports et autres entrées" v={apports} i={PiggyBank} />}</div>
          <Arrow />
          <div className="flex flex-col gap-2"><span className="text-[12px] font-bold uppercase tracking-wide text-muted">Sorties · {compact(outT)} F</span>
            <div className="flex flex-col gap-1.5 rounded-xl bg-surface2/60 p-3">{outs.map((x) => <div key={x.l} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-[12.5px]"><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: x.c }} />{x.l}</span><b className="tnum">{compact(x.v)}</b><span className="col-span-2 h-1.5 overflow-hidden rounded-full bg-surface"><span className="block h-full rounded-full" style={{ width: `${(x.v / Math.max(1, outT)) * 100}%`, background: x.c }} /></span></div>)}</div></div>
        </div>
        <p className="text-[12px] text-muted">Le CA compte dès la livraison ; l’argent n’arrive sur les comptes qu’au reversement de l’agence. L’achat de stock sort à la création de l’expédition, le transit à la réception : ce n’est pas une perte, l’argent devient du stock.</p>
      </section>

      <Panel title="3 · Où est l’argent, pays par pays" sub="aujourd’hui · comptes, chez les agences, stock au coût" foot="Les virements entre pays font passer l’argent d’une ligne à l’autre sans changer le total.">
        <div className="-mx-2 overflow-x-auto"><div className="min-w-[720px] px-2">
          <div className="grid items-center gap-3 border-b border-line pb-2.5" style={{ gridTemplateColumns: 'minmax(160px,1.2fr) repeat(3, 1fr) 1.4fr' }}><TH>Pays</TH><TH right>Sur les comptes</TH><TH right>Chez l’agence</TH><TH right>En stock (coût)</TH><TH>Total</TH></div>
          {(() => { const rs = [...new Set(cat.accounts.map((a) => a.market))].map((m) => {
            const cash = cat.accounts.filter((a) => a.market === m).reduce((s, a) => s + balance(cat, a.id, NOW), 0)
            const cour = Math.max(0, due[m]?.due ?? 0)
            const st = Object.entries(cat.stock).filter(([k, u]) => k.endsWith(`|${m}`) && u > 0).reduce((s, [k, u]) => { const c = ix.unit(k.split('|')[0], m); return s + u * (c.purchase + c.ship) }, 0)
            return { m, cash, cour, st, tot: cash + cour + st } }).sort((a, b) => b.tot - a.tot); const mx = Math.max(1, ...rs.map((r) => r.tot))
            return rs.map((r) => (
              <div key={r.m} className="grid items-center gap-3 border-b border-line py-2 text-[13px] tnum last:border-0" style={{ gridTemplateColumns: 'minmax(160px,1.2fr) repeat(3, 1fr) 1.4fr' }}>
                <span className="flex items-center gap-2"><CountryTag c={r.m} />{CMAP[r.m].n}</span><span className={cx('text-right', r.cash < 0 && 'text-neg')}>{compact(r.cash)}</span><span className="text-right">{compact(r.cour)}</span><span className="text-right">{compact(r.st)}</span>
                <span className="flex items-center gap-2"><span className="flex h-2.5 flex-1 overflow-hidden rounded-full bg-surface2">{[[r.cash, C.c2], [r.cour, C.c3], [r.st, C.c1]].map(([v, c], i) => <span key={i} style={{ width: `${(Math.max(0, v as number) / mx) * 100}%`, background: c as string }} />)}</span><b className="w-14 text-right">{compact(r.tot)}</b></span>
              </div>)) })()}
        </div></div>
      </Panel>

      <details className="group rounded-2xl border border-line bg-surface p-5 shadow-card">
        <summary className="flex cursor-pointer list-none items-center gap-2 text-[15px] font-bold"><ChevronRight size={17} className="transition group-open:rotate-90" />Référence : chaque action et ce qu’elle change<span className="text-[12.5px] font-normal text-muted">· {RULES.length} actions</span></summary>
        <div className="-mx-2 mt-3 overflow-x-auto"><div className="min-w-[1100px] px-2">
          <div className="grid items-center gap-3 border-b border-line pb-2.5" style={{ gridTemplateColumns: '1.1fr 1.2fr 1fr 1fr 1fr 1fr 1.2fr' }}><TH>Action</TH><TH>Où</TH><TH>Trésorerie du pays</TH><TH>Chez les agences</TH><TH>Stock</TH><TH>CA livré</TH><TH>Carte produit</TH></div>
          {RULES.map((r) => (
            <div key={r[0]} className="grid items-start gap-3 border-b border-line py-2.5 text-[12.5px] last:border-0" style={{ gridTemplateColumns: '1.1fr 1.2fr 1fr 1fr 1fr 1fr 1.2fr' }}>
              <b className="text-[13px]">{r[0]}</b><span className="text-muted">{r[1]}</span>
              {r.slice(2).map((x, i) => <span key={i} className={cx(x.startsWith('+') ? 'font-semibold text-pos' : x.startsWith('−') ? 'font-semibold' : x === '—' ? 'text-muted' : '')}>{x}</span>)}
            </div>
          ))}
        </div></div>
      </details>
    </>
  )
}

// ------------------------------------------------------------------ Objectifs et paliers
export function Goals() {
  const { cat, ix, set } = useCat()
  const { toast } = useApp()
  // même bénéfice que Santé financière : marge des ventes − pub − pub des tests − charges, au jour près
  const extra = (a: number, b: number) => Object.values(countryCosts(cat, a, b)).reduce((s2, x) => s2 + x.pubTest + x.charges, 0)
  const l4from = ix.W[NW - 5], l4to = ix.W[NW - 1] - 1
  const last4 = aggWeeks(cat, ix, ix.W.slice(NW - 5, NW - 1), () => 'all').all ?? AGG0
  const monthly = (last4.margin - last4.spend - extra(l4from, l4to)) * 30 / 28
  const goals = cat.goals ?? { profit: Math.ceil(monthly * 1.15 / 1e6) * 1e6, ca: {} as Record<string, number> }
  const [g, setG] = useState(String(goals.profit))
  const d = new Date(NOW), mStart = new Date(d.getFullYear(), d.getMonth(), 1).getTime(), mEnd = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime()
  const wwM = weekWeights(ix, mStart, NOW, NOW)
  const mtd = aggPeriod(cat, ix, wwM, () => 'all').all ?? AGG0
  const profit = mtd.margin - mtd.spend - extra(mStart, NOW)
  const elapsed = Math.max(1, (NOW - mStart) / DAY_MS), days = (mEnd - mStart) / DAY_MS
  const proj = profit / elapsed * days
  const ti = tierOf(monthly)
  const byM = aggPeriod(cat, ix, wwM, (l) => l.market)
  const ms = Object.keys(byM).sort((a, b) => byM[b].revenue - byM[a].revenue)
  const save = () => { set((c) => ({ ...c, goals: { ...goals, profit: +g || 0 } })); toast('Objectif du mois enregistré') }
  const setCa = (m: string, v: string) => set((c) => ({ ...c, goals: { ...goals, ca: { ...goals.ca, [m]: +v || 0 } } }))
  const pct = goals.profit ? (profit / goals.profit) * 100 : 0
  const month = d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })
  return (
    <>
      <PageHeader title="Objectifs et paliers" sub={`Un objectif de bénéfice pour le mois, un objectif de CA livré par pays, et les paliers à franchir. Bénéfice = le même que dans Santé financière : CA livré − coût des unités vendues − livraison, retours, commission − pub − pub des tests − charges.`} />
      <div className="grid items-stretch gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <Panel title={`Objectif de ${month}`} sub="bénéfice après pub">
          <div className="flex flex-wrap items-center gap-6">
            <Ring value={pct} size={150} stroke={14}><b className="tnum text-[28px] leading-none">{nf(pct, 0)} %</b><span className="text-[11.5px] text-muted">de l’objectif</span></Ring>
            <div className="flex flex-col gap-2 text-[13px]">
              <span className="flex flex-col"><span className="text-muted">Fait depuis le 1er</span><b className={cx('tnum text-[22px]', profit < 0 && 'text-neg')}>{nf(profit)} F</b></span>
              <span className="flex flex-col"><span className="text-muted">Si le rythme continue</span><b className={cx('tnum text-[18px]', proj >= goals.profit ? 'text-pos' : 'text-warn')}>{nf(proj)} F en fin de mois</b></span>
              <label className="flex items-center gap-2"><Target size={15} className="text-muted" /><span className="w-36"><Input aria-label="Objectif du mois" inputMode="numeric" value={g} onChange={(e) => setG(e.target.value.replace(/\D/g, ''))} className="tnum" /></span><Button size="sm" onClick={save}>Enregistrer</Button></label>
            </div>
          </div>
        </Panel>
        <Panel title="Paliers" sub={`rythme actuel : ${compact(monthly)} F de bénéfice par mois (4 dernières semaines)`}>
          <div className="flex flex-col gap-2">
            {TIERS.map((t, i) => { const I = t.icon; const done = i <= ti, next = i === ti + 1
              return (
                <div key={t.name} className={cx('flex items-center gap-3 rounded-xl border p-2.5', done ? 'border-pos/40 bg-pos/5' : next ? 'border-gold bg-gold/10' : 'border-line opacity-60')}>
                  <span className={cx('flex h-9 w-9 items-center justify-center rounded-lg', done ? 'bg-pos/15 text-pos' : next ? 'bg-gold text-goldink' : 'bg-surface2 text-muted')}><I size={17} /></span>
                  <b className="w-24">{t.name}</b><span className="tnum text-[12.5px] text-muted">{compact(t.v)} F / mois</span>
                  <span className="ml-auto flex w-40 items-center gap-2">{next ? <><span className="h-2 flex-1 rounded-full bg-surface2"><span className="block h-2 rounded-full bg-gold" style={{ width: `${Math.min(100, (monthly / t.v) * 100)}%` }} /></span><span className="tnum text-[11.5px]">{nf((monthly / t.v) * 100, 0)} %</span></> : done ? <span className="text-[12px] font-semibold text-pos">Atteint</span> : null}</span>
                </div>
              ) })}
          </div>
        </Panel>
      </div>
      <Panel title="CA livré par pays ce mois-ci" sub="objectif modifiable pour chaque pays" foot="CA livré : commandes livrées dans les semaines du mois (une commande compte dans la semaine de sa livraison).">
        <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          {ms.map((m) => { const x = byM[m], goal = goals.ca[m] ?? Math.round(x.revenue / Math.max(0.3, elapsed / days) / 100000) * 100000, p = goal ? (x.revenue / goal) * 100 : 0
            return (
              <div key={m} className="flex flex-col gap-2 rounded-xl border border-line p-3">
                <div className="flex items-center gap-2"><CountryTag c={m} /><b>{CMAP[m].n}</b><span className="ml-auto tnum text-[12.5px] text-muted">{nf(p, 0)} %</span></div>
                <span className="h-2 rounded-full bg-surface2"><span className={cx('block h-2 rounded-full', p >= (elapsed / days) * 100 ? 'bg-pos' : 'bg-warn')} style={{ width: `${Math.min(100, p)}%` }} /></span>
                <div className="flex items-center gap-2 text-[12.5px]"><span className="tnum">{compact(x.revenue)} F</span><span className="text-muted">sur</span><input aria-label={`Objectif ${CMAP[m].n}`} inputMode="numeric" defaultValue={goal} onBlur={(e) => setCa(m, e.target.value.replace(/\D/g, ''))} className="tnum w-28 rounded-md border border-line bg-transparent px-2 py-0.5 text-right outline-none focus:border-brand" /><span className="text-muted">F</span></div>
              </div>
            ) })}
        </div>
      </Panel>
    </>
  )
}

// ------------------------------------------------------------------ Rapport de la semaine
export function Reports() {
  const { cat, ix } = useCat()
  const { toast } = useApp()
  const [wi, setWi] = useState(NW - 2)
  const w = ix.W[wi], end = wi < NW - 1 ? ix.W[wi + 1] : NOW
  const all = aggWeek(cat, ix, w, () => 'all').all ?? AGG0
  const prev = wi > 0 ? aggWeek(cat, ix, ix.W[wi - 1], () => 'all').all ?? AGG0 : AGG0
  const byM = aggWeek(cat, ix, w, (l) => l.market)
  const prods = useMemo(() => cat.products.filter((p) => p.phase === 'catalogue').map((p) => { const r = productWeeks(cat, ix, p.id, {}).find((x) => x.week === w); return { p, r } }).filter((x) => x.r && x.r.delivered > 0), [cat, ix, w])
  const ranked = prods.filter((x) => x.r!.profit !== null).sort((a, b) => b.r!.profit! - a.r!.profit!)
  const mv = allMoves(cat).filter((m) => m.at >= w && m.at < end && m.kind !== 'virement')
  const inn = mv.filter((m) => m.amount > 0).reduce((s, m) => s + m.amount, 0), out = -mv.filter((m) => m.amount < 0).reduce((s, m) => s + m.amount, 0)
  // bénéfice comme dans Santé financière : la pub des tests et les charges du pays sont déduites
  const ccW = countryCosts(cat, w, end - 1), ccP = wi > 0 ? countryCosts(cat, ix.W[wi - 1], w - 1) : {}
  const ex = (c: Record<string, { pubTest: number; charges: number }>, m?: string) => m ? (c[m]?.pubTest ?? 0) + (c[m]?.charges ?? 0) : Object.values(c).reduce((s2, x) => s2 + x.pubTest + x.charges, 0)
  const pr = (a: Agg, m?: string, c = ccW) => a.margin - a.spend - ex(c, m)
  const dl = (a: number, b: number) => (b ? ((a - b) / Math.abs(b)) * 100 : null)
  const txt = [
    `*Rapport ${wFull(w)}* (${wDate(w)})`,
    `Commandes : ${nf(all.orders)} · confirmées ${nf(all.confirmed)} (${nf(all.orders ? all.confirmed / all.orders * 100 : 0, 0)} %) · livrées ${nf(all.delivered)}`,
    `CA livré : ${nf(all.revenue)} F · pub ${nf(all.spend)} F · bénéfice ${nf(pr(all))} F${all.missing ? ` (pub manquante sur ${all.missing} lignes)` : ''}`,
    `Trésorerie : +${nf(inn)} F entrés · −${nf(out)} F sortis`,
    '', '*Par pays*', ...Object.entries(byM).sort((a, b) => b[1].revenue - a[1].revenue).map(([m, x]) => `${CMAP[m].n} : ${nf(x.delivered)} livrées · ${nf(x.revenue)} F · bénéfice ${nf(pr(x, m))} F`),
    '', '*Top produits*', ...ranked.slice(0, 3).map((x) => `✅ ${x.p.name} : ${nf(x.r!.profit!)} F`),
    ...(ranked.length > 3 ? ['', '*À surveiller*', ...ranked.slice(-3).reverse().filter((x) => x.r!.profit! < 0).map((x) => `🔻 ${x.p.name} : ${nf(x.r!.profit!)} F`)] : []),
  ].join('\n')
  const copy = () => { try { navigator.clipboard.writeText(txt); toast('Rapport copié : colle-le dans WhatsApp') } catch { toast('Copie impossible dans cet aperçu') } }
  const csv = () => {
    const rows = [['pays', 'commandes', 'confirmees', 'livrees', 'ca_livre', 'pub', 'benefice'], ...Object.entries(byM).map(([m, x]) => [m, x.orders, x.confirmed, x.delivered, Math.round(x.revenue), x.spend, Math.round(pr(x, m))])]
    const url = URL.createObjectURL(new Blob([rows.map((r) => r.join(';')).join('\n')], { type: 'text/csv' }))
    const a = document.createElement('a'); a.href = url; a.download = `rapport-${wFull(w)}.csv`; a.click(); URL.revokeObjectURL(url)
  }
  const hist = ix.W.map((x) => { const a = aggWeek(cat, ix, x, () => 'all').all ?? AGG0; return { label: wLabel(x), ca: Math.round(a.revenue), pub: a.spend } })
  return (
    <>
      <PageHeader title="Rapport de la semaine" sub="Le résumé à envoyer à l’équipe chaque mercredi : commandes, livraisons, CA, pub, bénéfice, trésorerie, par pays et par produit."
        right={<><Button onClick={csv}><Download size={15} />Exporter CSV</Button><Button variant="primary" onClick={copy}><ClipboardCopy size={15} />Copier pour WhatsApp</Button></>} />
      <WeekNav wi={wi} setWi={setWi} />
      <HeroKpis vs="semaine d’avant" items={[
        { label: 'Commandes livrées', v: nf(all.delivered), delta: dl(all.delivered, prev.delivered), sub: `${nf(all.orders)} reçues · ${nf(all.confirmed)} confirmées` },
        { label: 'CA livré', v: compact(all.revenue), u: 'FCFA', delta: dl(all.revenue, prev.revenue) },
        { label: 'Pub', v: compact(all.spend), u: 'FCFA', delta: dl(all.spend, prev.spend), invert: true, sub: all.missing ? `${all.missing} lignes sans pub saisie` : 'tout est saisi' },
        { label: 'Bénéfice', v: compact(pr(all)), u: 'FCFA', delta: dl(pr(all), pr(prev, undefined, ccP)) },
      ]} />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Panel title="Par pays" sub={wFull(w)}>
          <div className="flex flex-col divide-y divide-line">
            {Object.entries(byM).sort((a, b) => b[1].revenue - a[1].revenue).map(([m, x]) => (
              <div key={m} className="grid grid-cols-[minmax(120px,1fr)_repeat(4,minmax(70px,auto))] items-center gap-3 py-2 text-[13px] tnum">
                <span className="flex items-center gap-2"><CountryTag c={m} />{CMAP[m].n}</span><span className="text-right">{nf(x.delivered)} livr.</span><span className="text-right">{compact(x.revenue)} F</span><span className="text-right text-muted">pub {compact(x.spend)}</span><b className={cx('text-right', pr(x, m) < 0 && 'text-neg')}>{compact(pr(x, m))}</b>
              </div>
            ))}
          </div>
        </Panel>
        <Panel title="Le message" sub="prêt à coller dans le groupe WhatsApp de l’équipe">
          <pre className="max-h-[360px] overflow-auto whitespace-pre-wrap rounded-xl bg-surface2 p-3 font-sans text-[12.5px]">{txt}</pre>
        </Panel>
      </div>
      <Panel title="CA livré et pub, semaine par semaine" sub="FCFA">
        <Legend items={[{ label: 'CA livré', color: C.c2, kind: 'square' }, { label: 'Pub', color: C.c3, kind: 'square' }]} />
        <BarsChart height={220} data={hist} series={[{ key: 'ca', name: 'CA livré', color: C.c2 }, { key: 'pub', name: 'Pub', color: C.c3 }]} yFmt={compact} tipFmt={(v) => `${nf(v)} F`} gap={[hist[NW - 2].label, hist[NW - 1].label]} />
      </Panel>
    </>
  )
}
