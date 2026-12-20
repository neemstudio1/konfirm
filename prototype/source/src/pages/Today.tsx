import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { AlertOctagon, ArrowRight, BadgeCheck, Banknote, Boxes, Check, ChevronDown, Clock, FlaskConical, Megaphone, MessageCircle, Moon, PhoneCall, Play, RotateCcw, Rocket, Sparkles, SquareKanban, Sun, Sunset, Target, TrendingUp, Truck, Wrench } from 'lucide-react'
import { useApp, useCat } from '../store'
import { TEAM } from '../data/mock'
import { NW } from '../data/lifecycle'
import { Decision, Link as ChainLink } from '../lib/insights'
import { TIERS } from './Forecast'
import { Mark, amountLabel, fcfa, morningMessage, palier, useBrief, useDayMarks } from '../components/brief'
import { cx } from '../components/ui'
import { Spot, SpotKind } from '../components/spots'
import { nf } from '../components/viz'
import { DaySky, MiniRider, Phase, greetingOf, phaseOf } from '../components/daySky'
import { Avatar, Eff, KIND, MIN, OWNER, RULES, SUBJ, SUBJECTS, Subject, URG, Who, fmtMin, useRanked, waitLabel } from '../components/actions'

const LSPOT: Record<ChainLink['id'], SpotKind> = { pub: 'megaphone', conf: 'phone', deliv: 'scooter', cash: 'bank', stock: 'boxes' }
const LINK_I: Record<ChainLink['id'], any> = { pub: Megaphone, conf: PhoneCall, deliv: Truck, cash: Banknote, stock: Boxes }
const STATE: Record<ChainLink['state'], [string, string]> = { bon: ['Solide', 'text-pos'], moyen: ['À renforcer', 'text-warn'], faible: ['Fragile', 'text-neg'] }
const TIER_PLAN: string[][] = [
  ['Une boutique, 1 ou 2 pays', '2 tests produits par semaine', 'La pub saisie chaque mercredi'],
  ['Une closeuse dédiée aux commandes à traiter', 'Une agence fiable par pays, payée à date fixe', '4 semaines de stock sur les gagnants'],
  ['Un media buyer et 2 nouvelles créas par semaine', '3 à 4 pays actifs', 'Le réappro planifié, plus de rupture'],
  ['Une 2e agence dans les gros pays', '6 semaines de stock, tests 5 par semaine', 'Le rapport de la semaine lu en équipe'],
  ['Plusieurs boutiques par niche', 'Une personne responsable par pays', 'Une trésorerie réservée au stock'],
  ['Des process écrits pour chaque rôle', 'Des fournisseurs en direct', 'Un tableau de bord par pays et par boutique'],
  ['Délégation complète du quotidien', 'Nouveaux pays chaque trimestre', 'Ta marque connue dans chaque pays'],
]
const DOTS = '[background-image:radial-gradient(rgb(var(--ink)/.08)_1.2px,transparent_1.3px)] [background-size:12px_12px]'

// ---------- la tournée du jour : un point par décision, le livreur avance quand tu coches
function TourRoad({ items, marks, minLeft }: { items: Decision[]; marks: Record<string, Mark>; minLeft: number }) {
  const rk = (d: Decision) => (marks[d.id] === 'fait' ? 0 : marks[d.id] === 'encours' ? 1 : marks[d.id] === 'demain' ? 3 : 2)
  items = [...items].sort((x, y) => rk(x) - rk(y))
  const n = items.length, done = items.filter((d) => marks[d.id] === 'fait').length, pct = n ? done / n : 1
  return (
    <div className="relative overflow-hidden rounded-2xl bg-navy px-5 pb-4 pt-4 text-white">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="flex items-baseline gap-2"><b className="text-[15px]">Ta tournée du jour</b><span className="text-[12.5px] text-white/70">{done} sur {n} faite{done > 1 ? 's' : ''}{minLeft ? ` · il reste ≈ ${fmtMin(minLeft)}` : ''}</span></span>
        <b className="tnum text-[20px] text-gold">{nf(pct * 100, 0)} %</b>
      </div>
      <div className="relative mt-2 h-[64px]">
        <div className="kroad absolute inset-x-0 bottom-[10px] !h-[14px]" />
        {items.map((d, i) => { const m = marks[d.id], x = ((i + 1) / (n + 1)) * 100
          return <span key={d.id} title={d.t} style={{ left: `${x}%` }} className={cx('absolute bottom-[10px] flex h-3.5 w-3.5 -translate-x-1/2 items-center justify-center rounded-full text-[10px] font-bold transition sm:bottom-[7px] sm:h-5 sm:w-5 [&>*]:hidden sm:[&>*]:inline', m === 'fait' ? 'bg-gold text-goldink' : m === 'demain' ? 'bg-white/25 text-white' : m === 'encours' ? 'bg-c1 text-white' : 'bg-white text-navy')}>{m === 'fait' ? <Check size={12} strokeWidth={3.5} /> : m === 'demain' ? <Clock size={11} /> : <span>{i + 1}</span>}</span> })}
        <span className="absolute bottom-[4px] right-0 flex flex-col items-center"><svg width="22" height="30" viewBox="0 0 22 30" aria-hidden><path d="M3 2v27" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" /><path d="M4 3h15l-4 5 4 5H4Z" fill="rgb(var(--gold))" /></svg></span>
        <span className="absolute bottom-[18px] -translate-x-1/2 transition-[left] duration-700 ease-out" style={{ left: `${Math.max(3, (done / (n + 1)) * 100)}%` }}><MiniRider size={64} /></span>
      </div>
    </div>)
}

// ---------- une carte d'action illustrée
function ActionCard({ d, e, mark, stamp, canLater, onDone, onRun, onLater }: { d: Decision; e: Eff; mark?: Mark; stamp: boolean; canLater: boolean; onDone: () => void; onRun: () => void; onLater: () => void }) {
  const K = KIND[d.kind], S = SUBJ[K.subj], wl = waitLabel(e)
  return (
    <article className="k-pop group relative flex flex-col overflow-hidden rounded-2xl bg-surface shadow-card ring-1 ring-line transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className="relative h-[86px]" style={{ background: S.tint }}>
        <span className={cx('absolute inset-0', DOTS)} />
        <div className="absolute -bottom-8 left-2 transition group-hover:-translate-y-1"><Spot k={K.spot} size={92} /></div>
        <div className="absolute right-3 top-3 flex items-center gap-1.5">
          {mark === 'encours' && <span className="rounded-full bg-c1 px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-[.05em] text-white">En cours</span>}
          <span className={cx('rounded-full px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-[.05em]', URG[e.urg][1])}>{URG[e.urg][0]}</span>
        </div>
        {wl && <span className="absolute left-[100px] top-3.5 flex items-center gap-1 rounded-full bg-surface/90 px-2 py-0.5 text-[10.5px] font-bold text-warn"><Clock size={11} />{wl}</span>}
        {d.amount > 0 && <span className="absolute bottom-2.5 right-3 flex items-baseline gap-1 rounded-lg bg-surface/95 px-2 py-1 shadow-sm"><b className="tnum text-[13.5px]">{fcfa(d.amount)}</b><span className="text-[10.5px] text-muted">{d.per === 'mois' ? '/ mois' : 'en jeu'}</span></span>}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 px-4 pb-3 pt-10">
        <span className={cx('text-[10.5px] font-bold uppercase tracking-[.1em]', S.ink)}>{K.l}</span>
        <b className="text-[14.5px] leading-snug">{d.t}</b>
        <span className="line-clamp-2 text-[12.5px] leading-relaxed text-muted">{d.why}</span>
        <span className="mt-auto flex items-center gap-2 pt-2 text-[12px] text-muted"><Avatar who={d.who} size={24} /><span className="truncate font-medium text-ink">{OWNER[d.who].first}</span><span className="ml-auto flex shrink-0 items-center gap-1"><Clock size={13} />≈ {MIN[d.kind]} min</span></span>
      </div>
      <div className="flex items-center gap-1 border-t border-dashed border-line px-2 py-2">
        <button onClick={onDone} className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[12px] font-semibold text-pos hover:bg-pos/10"><Check size={15} strokeWidth={2.6} />Fait</button>
        <button onClick={onRun} title={mark === 'encours' ? 'Remettre à faire' : 'Je m’en occupe'} className={cx('inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[12px] font-medium hover:bg-surface2', mark === 'encours' ? 'text-c1' : 'text-muted hover:text-ink')}><Play size={13} />{mark === 'encours' ? 'En cours' : 'Je m’y mets'}</button>
        <button onClick={onLater} disabled={!canLater} title={canLater ? 'Demain' : `Déjà repoussée ${RULES.maxPostpone} fois : fais-la ou délègue-la`} aria-label="Demain" className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-surface2 hover:text-ink disabled:opacity-30"><Clock size={15} /></button>
        <Link to={d.to} className="ml-auto inline-flex h-8 items-center gap-1 rounded-lg bg-navy px-2.5 text-[12px] font-semibold text-white hover:brightness-125">{d.cta}<ArrowRight size={13} /></Link>
      </div>
      {stamp && <div className="absolute inset-0 z-10 flex items-center justify-center bg-surface/75 backdrop-blur-[1px]"><span className="k-stamp flex items-center gap-2 rounded-2xl bg-pos px-5 py-2.5 text-[20px] font-extrabold text-white shadow-lg"><Check size={22} strokeWidth={3.5} />Bien joué</span></div>}
    </article>)
}

// la chaîne : 5 maillons, le plus faible fissuré
function Chain({ links, weak }: { links: ChainLink[]; weak: string }) {
  const W = 1000, n = links.length, step = W / n
  const col = (s: ChainLink['state']) => s === 'bon' ? 'rgb(var(--pos))' : s === 'moyen' ? 'rgb(var(--warn))' : 'rgb(var(--neg))'
  return (
    <svg viewBox={`0 0 ${W} 130`} className="h-auto w-full" aria-hidden>
      <defs><filter id="glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="7" /></filter></defs>
      {links.map((l, i) => { const cx0 = step * i + step / 2, isW = l.id === weak
        return (
          <g key={l.id}>
            {isW && <rect x={cx0 - 92} y={22} width={184} height={86} rx={43} fill="rgb(var(--gold))" opacity=".45" filter="url(#glow)" />}
            <rect x={cx0 - 88} y={26} width={176} height={78} rx={39} fill="none" stroke={col(l.state)} strokeWidth={16} strokeDasharray={isW ? '150 14 999' : undefined} />
            <rect x={cx0 - 88} y={26} width={176} height={78} rx={39} fill="none" stroke="#fff" strokeOpacity=".28" strokeWidth={4} transform="translate(0 -4)" />
            {isW && <path d={`M${cx0 - 6} 14 l9 9 -8 6 9 9`} stroke="rgb(var(--surface))" strokeWidth="6" fill="none" strokeLinecap="round" strokeLinejoin="round" />}
            {i < n - 1 && <rect x={cx0 + 70} y={57} width={step - 140} height={16} rx={8} fill="rgb(var(--muted) / .45)" />}
          </g>) })}
    </svg>)
}
// l'escalier des paliers
function Stairs({ cur, monthly }: { cur: number; monthly: number }) {
  const n = TIERS.length, sw = 120, sh = 34, H = 50 + n * sh + 40
  return (
    <svg viewBox={`0 0 ${n * sw + 20} ${H}`} className="h-auto w-full" role="img" aria-label="Paliers de bénéfice par mois">
      {TIERS.map((t, i) => { const x = 10 + i * sw, y = H - 30 - (i + 1) * sh, done = i <= cur, next = i === cur + 1
        return (
          <g key={t.name}>
            <rect x={x} y={y} width={sw - 6} height={H - 30 - y} rx="8" fill={done ? 'rgb(var(--navy))' : next ? 'rgb(var(--gold) / .25)' : 'rgb(var(--surface2))'} stroke={next ? 'rgb(var(--gold))' : 'none'} strokeWidth="2.5" strokeDasharray={next ? '7 5' : undefined} />
            <text x={x + 12} y={y + 22} fontSize="13" fontWeight="800" fill={done ? '#fff' : 'rgb(var(--ink))'}>{t.name}</text>
            <text x={x + 12} y={y + 40} fontSize="11.5" fill={done ? 'rgba(255,255,255,.7)' : 'rgb(var(--muted))'}>{t.v >= 1e6 ? `${t.v / 1e6} M / mois` : ''}</text>
            {i === cur && <g transform={`translate(${x + sw / 2 - 6} ${y - 44})`}><line x1="0" y1="0" x2="0" y2="40" stroke="rgb(var(--ink))" strokeWidth="3" /><path d="M0 0 L30 9 L0 18Z" fill="rgb(var(--gold))" /></g>}
            {next && <text x={x + 12} y={y - 10} fontSize="12" fontWeight="700" fill="rgb(var(--accent))">prochain palier</text>}
          </g>) })}
      {cur < 0 && <text x="14" y={H - 44 - sh} fontSize="12" fontWeight="700" fill="rgb(var(--ink))">Tu démarres : {nf(monthly / 1e3)} k F / mois</text>}
      <line x1="6" y1={H - 30} x2={n * sw + 14} y2={H - 30} stroke="rgb(var(--line))" strokeWidth="2" />
    </svg>)
}
// téléphone WhatsApp
export function PhoneMock({ text, who, buttons = ['✅ C’est fait', '⏰ Plus tard', '📊 Ouvrir Konfirm'] }: { text: string; who: string; buttons?: string[] }) {
  const md = (s: string) => s.split(/(\*[^*]+\*)/g).map((p, i) => p.startsWith('*') && p.endsWith('*') ? <b key={i}>{p.slice(1, -1)}</b> : <span key={i}>{p}</span>)
  return (
    <div className="mx-auto w-[300px] rounded-[38px] border-[10px] border-[#0A112E] bg-[#0A112E] shadow-2xl">
      <div className="overflow-hidden rounded-[28px] bg-[#EFE7DC] dark:bg-[#0B141A]">
        <div className="flex items-center gap-2.5 bg-[#075E54] px-3.5 py-2.5 text-white dark:bg-[#1F2C34]">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gold text-[12px] font-extrabold text-goldink">K</span>
          <span className="flex flex-col leading-tight"><b className="text-[13px]">Konfirm · copilote</b><span className="text-[10.5px] text-white/70">à {who}</span></span>
        </div>
        <div className="flex max-h-[430px] min-h-[300px] flex-col gap-1.5 overflow-y-auto p-3">
          <div className="max-w-[92%] whitespace-pre-wrap rounded-xl rounded-tl-sm bg-white px-3 py-2 text-[12.5px] leading-snug text-[#111B21] shadow-sm dark:bg-[#202C33] dark:text-[#E9EDEF]">{text.split('\n').map((l, i) => <div key={i} className="min-h-[1em]">{md(l)}</div>)}<div className="mt-1 text-right text-[10px] text-[#667781]">08:00</div></div>
          {buttons.map((b) => <div key={b} className="max-w-[92%] rounded-xl bg-white py-1.5 text-center text-[12.5px] font-semibold text-[#027EB5] shadow-sm dark:bg-[#202C33] dark:text-[#53BDEB]">{b}</div>)}
        </div>
      </div>
    </div>)
}

// ---------- la page
export default function Today() {
  const b = useBrief()
  const { marks, set } = useDayMarks()
  const { filters } = useApp()
  const { cat, ix } = useCat()
  const { search } = useLocation()
  const [hour, setHour] = useState(() => new Date().getHours())
  useEffect(() => { const t = setInterval(() => setHour(new Date().getHours()), 60000); return () => clearInterval(t) }, [])
  const [sky, setSky] = useState<Phase | null>(() => { const q = new URLSearchParams(search).get('ciel'); return q === 'jour' || q === 'soir' || q === 'nuit' ? q : null })
  const h = sky ? { jour: 9, soir: 18, nuit: 22 }[sky] : hour, phase = phaseOf(h)
  const [subj, setSubj] = useState<'all' | Subject>('all')
  const [who, setWho] = useState<'all' | Who>('all')
  const [stamping, setStamping] = useState<string[]>([])
  const [more, setMore] = useState<string[]>([])
  const R = useRanked(b.decisions)
  const later = (id: string) => { if (!R.canPostpone(id)) return; R.postpone(id); set(id, 'demain') }
  const isOpen = (d: Decision) => marks[d.id] !== 'fait' && marks[d.id] !== 'demain'
  const openAll = R.sorted.filter(isOpen)
  const open = openAll.filter((d) => (subj === 'all' || KIND[d.kind].subj === subj) && (who === 'all' || d.who === who))
  const closed = R.sorted.filter((d) => !isOpen(d))
  const stake = openAll.reduce((s, d) => s + d.amount, 0)
  const minLeft = openAll.reduce((s, d) => s + MIN[d.kind], 0)
  const doIt = (id: string) => { setStamping((x) => [...x, id]); setTimeout(() => { set(id, 'fait'); setStamping((x) => x.filter((y) => y !== id)) }, 700) }
  const P = palier(b.monthly), gap = P.next ? Math.max(0, P.next.v - b.monthly) : 0
  const prog = P.next ? Math.min(1, Math.max(0, (b.monthly - (P.cur?.v ?? 0)) / (P.next.v - (P.cur?.v ?? 0)))) : 1
  const weak = b.ranked[0]
  const freins = b.ranked.filter((l) => l.gain > 0 || l.state !== 'bon').slice(0, 3)
  const gFix = b.ranked.filter((l) => l.per === 'mois').slice(0, 3).reduce((s, l) => s + l.gain, 0)
  const nWin = b.avgWinner > 0 ? Math.ceil(gap / b.avgWinner) : 0, nTests = b.winRate > 0 ? Math.ceil(nWin / b.winRate) : 0
  const budget = b.roiPub > 0 ? gap / b.roiPub : 0
  const dv = b.w7p.profit ? (b.w7.profit - b.w7p.profit) / Math.abs(b.w7p.profit) : null
  const date = new Date(b.t0).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
  const streak = (() => { let s = 0; for (let i = NW - 2; i >= 0; i--) { const w = ix.W[i]; const miss = cat.listings.some((l) => l.status !== 'test' && (ix.wk.get(`${l.id}|${w}`)?.orders ?? 0) > 0 && !ix.ad.get(`${l.id}|${w}`)); if (miss) break; s++ } return s })()
  const wks = ix.W.slice(NW - 9, NW - 1).map((w) => ({ w, ok: !cat.listings.some((l) => l.status !== 'test' && (ix.wk.get(`${l.id}|${w}`)?.orders ?? 0) > 0 && !ix.ad.get(`${l.id}|${w}`)) }))
  const me = TEAM[0]
  const scoped = filters.stores.length || filters.markets.length
  const feat = open[0]
  const rest = open.slice(1)
  const card = (d: Decision) => <ActionCard key={d.id} d={d} e={R.info[d.id]} mark={marks[d.id]} stamp={stamping.includes(d.id)} canLater={R.canPostpone(d.id)} onDone={() => doIt(d.id)} onRun={() => set(d.id, marks[d.id] === 'encours' ? null : 'encours')} onLater={() => later(d.id)} />
  const PhI = phase === 'jour' ? Sun : phase === 'soir' ? Sunset : Moon

  return (
    <div className="flex flex-col gap-10 pb-10">
      {/* 1. bonjour / bonsoir */}
      <section className="relative isolate min-h-[560px] overflow-hidden rounded-3xl bg-navy text-white sm:min-h-[460px] lg:min-h-[400px]">
        <DaySky phase={phase} className="absolute inset-0 -z-10 h-full w-full" />
        <div className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(10,17,46,.82),rgba(10,17,46,.45)_55%,transparent_78%)] lg:bg-[linear-gradient(90deg,rgba(10,17,46,.9),rgba(10,17,46,.55)_42%,transparent_66%)]" />
        <div className="flex flex-col gap-4 p-6 sm:p-8 lg:max-w-[620px]">
          <span className="inline-flex items-center gap-2 self-start rounded-full bg-white/10 px-3 py-1 text-[12px] font-bold uppercase tracking-[.12em] text-gold backdrop-blur-sm"><PhI size={14} />{date}</span>
          <h1 className="text-[32px] font-extrabold leading-tight sm:text-[40px]">{greetingOf(h)} {me.name}</h1>
          <p className="max-w-[520px] text-[16px] leading-relaxed text-white/90">
            Hier, tu as {b.yest.profit >= 0 ? 'gagné' : 'perdu'} <b className="text-gold">{fcfa(Math.abs(b.yest.profit))}</b> de bénéfice. Sur les 7 derniers jours : <b className="text-white">{fcfa(b.w7.profit)}</b>{dv !== null && <span className={dv >= 0 ? 'text-[#7EE2A8]' : 'text-[#FF9C9C]'}> ({dv >= 0 ? '▲' : '▼'} {nf(Math.abs(dv) * 100, 0)} %)</span>}.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <a href="#decisions" className="inline-flex items-center gap-2 rounded-xl bg-white/15 px-3.5 py-2.5 text-[13px] backdrop-blur-sm hover:bg-white/25"><Sparkles size={15} className="text-gold" /><b>{openAll.length}</b> décision{openAll.length > 1 ? 's' : ''} à prendre{stake ? <> · <b>{fcfa(stake)}</b> en jeu</> : null}</a>
            <a href="#maillon" className="inline-flex items-center gap-2 rounded-xl bg-white/15 px-3.5 py-2.5 text-[13px] backdrop-blur-sm hover:bg-white/25"><Wrench size={15} className="text-gold" />Frein n°1 : <b>{weak.t}</b></a>
            <a href="#palier" className="inline-flex items-center gap-2 rounded-xl bg-white/15 px-3.5 py-2.5 text-[13px] backdrop-blur-sm hover:bg-white/25"><Rocket size={15} className="text-gold" />{P.cur ? <>Palier <b>{P.cur.name}</b></> : 'Avant le 1er palier'}{P.next && <> → {P.next.name}</>}</a>
          </div>
          {scoped ? <span className="text-[11.5px] text-white/65">Boutiques et marchés choisis en haut pris en compte. La période, elle, ne change rien ici : la journée regarde hier, 7 jours et 28 jours.</span> : null}
        </div>
        <div className="absolute right-3 top-3 flex items-center gap-0.5 rounded-full bg-black/25 p-1 text-[11px] backdrop-blur-sm" role="group" aria-label="Aperçu du ciel">
          {([['jour', Sun, 'Matin'], ['soir', Sunset, 'Soir'], ['nuit', Moon, 'Nuit']] as const).map(([k2, I, l]) => <button key={k2} onClick={() => setSky(sky === k2 ? null : k2)} title={`Aperçu : ${l.toLowerCase()}`} className={cx('flex items-center gap-1 rounded-full px-2 py-1 font-semibold', phase === k2 ? 'bg-white text-navy' : 'text-white/80 hover:bg-white/15')}><I size={12} /><span className="hidden sm:inline">{l}</span></button>)}
        </div>
      </section>

      {/* 2. décisions */}
      <section id="decisions" className="scroll-mt-4 flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <span className="tnum text-[44px] font-extrabold leading-none text-gold [-webkit-text-stroke:1.5px_rgb(var(--navy))]">1</span>
          <span className="flex flex-col gap-0.5"><b className="text-[22px] leading-tight">Tes décisions du jour</b><span className="text-[13px] text-muted">La plus urgente d’abord. Une action qui attend trop longtemps remonte toute seule. Coche au fur et à mesure : ton livreur avance.</span></span>
          <Link to="/journee/tableau" className="ml-auto inline-flex h-10 items-center gap-2 rounded-xl bg-surface px-3.5 text-[13px] font-semibold shadow-card ring-1 ring-line hover:bg-surface2"><SquareKanban size={16} className="text-accent" />Voir en tableau</Link>
        </div>
        <TourRoad items={R.sorted} marks={marks} minLeft={minLeft} />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
          {([{ id: 'all', t: 'Tout', spot: 'clipboard' as SpotKind }, ...SUBJECTS.filter((x) => x.id !== 'perso')] as { id: 'all' | Subject; t: string; spot: SpotKind }[]).map((x) => { const its = openAll.filter((d) => x.id === 'all' || KIND[d.kind].subj === x.id), on = subj === x.id, amt = its.reduce((s, d) => s + d.amount, 0)
            return (
              <button key={x.id} onClick={() => setSubj(x.id)} className={cx('flex items-center gap-2.5 rounded-2xl p-2.5 text-left transition', on ? 'bg-navy text-white shadow-card' : 'bg-surface shadow-card ring-1 ring-line hover:-translate-y-0.5', !its.length && !on && 'opacity-60')}>
                <span className={cx('rounded-xl', on && 'bg-white/95')}><Spot k={x.spot} size={46} /></span>
                <span className="flex min-w-0 flex-col"><b className="truncate text-[13.5px]">{x.t}</b><span className={cx('text-[11.5px]', on ? 'text-white/75' : 'text-muted')}>{its.length} à faire{amt ? ` · ${fcfa(amt)}` : ''}</span></span>
              </button>) })}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
          <span className="mr-1 text-muted">Qui s’en occupe :</span>
          <button onClick={() => setWho('all')} className={cx('h-8 rounded-full px-3 font-semibold', who === 'all' ? 'bg-navy text-white' : 'bg-surface2 hover:bg-line')}>Toute l’équipe</button>
          {(Object.keys(OWNER) as Who[]).map((w) => { const n = openAll.filter((d) => d.who === w).length
            return <button key={w} onClick={() => setWho(w)} className={cx('flex h-8 items-center gap-1.5 rounded-full pl-1 pr-3 font-semibold', who === w ? 'bg-navy text-white' : 'bg-surface2 hover:bg-line', !n && 'opacity-50')}><Avatar who={w} size={24} />{OWNER[w].first}<span className="tnum text-[11px] opacity-70">{n}</span></button> })}
        </div>
        {feat ? <>
          {/* la décision n°1, en grand */}
          {(() => { const d = feat, K = KIND[d.kind], S = SUBJ[K.subj], e = R.info[d.id], wl = waitLabel(e)
            return (
              <div className="k-pop relative grid overflow-hidden rounded-3xl bg-surface shadow-card ring-1 ring-line md:grid-cols-[260px_minmax(0,1fr)_auto] md:items-stretch">
                <div className="relative flex min-h-[180px] items-center justify-center" style={{ background: S.tint }}>
                  <span className={cx('absolute inset-0', DOTS)} />
                  <span className="absolute left-4 top-4 rounded-full bg-navy px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[.08em] text-gold">À faire en premier</span>
                  <svg className="absolute right-8 top-10" width="22" height="22" viewBox="-11 -11 22 22" aria-hidden><path d="M0-10 2.6-2.6 10 0 2.6 2.6 0 10-2.6 2.6-10 0-2.6-2.6Z" fill="rgb(var(--gold))" /></svg>
                  <svg className="absolute bottom-8 left-8" width="14" height="14" viewBox="-11 -11 22 22" aria-hidden><path d="M0-10 2.6-2.6 10 0 2.6 2.6 0 10-2.6 2.6-10 0-2.6-2.6Z" fill="rgb(var(--gold))" /></svg>
                  <div className="k-float relative pt-6"><Spot k={K.spot} size={156} /></div>
                </div>
                <div className="flex min-w-0 flex-col gap-2 p-5">
                  <span className="flex flex-wrap items-center gap-2"><span className={cx('rounded-full px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-[.05em]', URG[e.urg][1])}>{URG[e.urg][0]}</span>{wl && <span className="flex items-center gap-1 text-[11px] font-bold text-warn"><Clock size={12} />{wl}</span>}<span className={cx('text-[11px] font-bold uppercase tracking-[.1em]', S.ink)}>{K.l}</span>{marks[d.id] === 'encours' && <span className="rounded-full bg-c1 px-2 py-0.5 text-[10.5px] font-bold uppercase text-white">En cours</span>}</span>
                  <b className="text-[21px] leading-snug">{d.t}</b>
                  <span className="text-[13.5px] leading-relaxed text-muted">{d.why}</span>
                  <span className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[12.5px]"><span className="flex items-center gap-1.5"><Clock size={14} className="text-muted" />≈ {MIN[d.kind]} min</span><span className="flex items-center gap-1.5"><Avatar who={d.who} size={26} />{OWNER[d.who].name}</span></span>
                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <Link to={d.to} className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-navy px-4 text-[13.5px] font-semibold text-white hover:brightness-125">{d.cta}<ArrowRight size={15} /></Link>
                    <button onClick={() => doIt(d.id)} className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-pos/10 px-3.5 text-[13px] font-semibold text-pos hover:bg-pos/15"><Check size={15} strokeWidth={2.6} />C’est fait</button>
                    <button onClick={() => set(d.id, marks[d.id] === 'encours' ? null : 'encours')} className="inline-flex h-10 items-center gap-1.5 rounded-[10px] px-3 text-[13px] font-medium text-muted hover:bg-surface2 hover:text-ink"><Play size={14} />{marks[d.id] === 'encours' ? 'En cours' : 'Je m’y mets'}</button>
                    <button onClick={() => later(d.id)} disabled={!R.canPostpone(d.id)} title={R.canPostpone(d.id) ? undefined : `Déjà repoussée ${RULES.maxPostpone} fois : fais-la ou délègue-la`} className="inline-flex h-10 items-center gap-1.5 rounded-[10px] px-3 text-[13px] font-medium text-muted hover:bg-surface2 hover:text-ink disabled:opacity-35"><Clock size={15} />Demain</button>
                  </div>
                </div>
                {d.amount > 0 && <div className="flex items-center p-5 md:pl-0"><div className="kticket min-w-[190px] [--stub:44px]"><span className="stub text-accent"><Banknote size={20} /></span><span className="flex flex-col gap-0.5 py-4 pl-4 pr-5"><span className="text-[11px] font-bold uppercase tracking-[.08em] text-muted">{d.per === 'mois' ? 'par mois' : 'en jeu'}</span><b className="tnum text-[26px] leading-none">{fcfa(d.amount)}</b><span className="text-[11.5px] text-muted">{d.per === 'mois' ? 'si tu ne fais rien' : 'bloqué ou menacé'}</span></span></div></div>}
                {stamping.includes(d.id) && <div className="absolute inset-0 z-10 flex items-center justify-center bg-surface/75 backdrop-blur-[1px]"><span className="k-stamp flex items-center gap-2 rounded-2xl bg-pos px-6 py-3 text-[24px] font-extrabold text-white shadow-lg"><Check size={26} strokeWidth={3.5} />Bien joué</span></div>}
              </div>) })()}
          {/* le reste, rangé par sujet */}
          {SUBJECTS.filter((g) => g.id !== 'perso').map((g) => { const items = rest.filter((d) => KIND[d.kind].subj === g.id); if (!items.length) return null
            const sum = items.reduce((s2, d) => s2 + d.amount, 0)
            return (
              <div key={g.id} className="flex flex-col gap-3">
                <div className="flex items-center gap-3 pt-2">
                  <Spot k={g.spot} size={44} />
                  <span className="flex flex-col"><b className="text-[16px]">{g.t}</b><span className="text-[12px] text-muted">{items.length} décision{items.length > 1 ? 's' : ''}{sum ? ` · ${fcfa(sum)} en jeu` : ''}</span></span>
                  <span className="ml-2 h-px flex-1 bg-[linear-gradient(90deg,rgb(var(--line))_55%,transparent_0)] [background-size:10px_1px]" />
                </div>
                <div className="grid gap-x-3 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">{(more.includes(g.id) ? items : items.slice(0, 3)).map(card)}</div>
                {items.length > 3 && <button onClick={() => setMore((m) => (m.includes(g.id) ? m.filter((x) => x !== g.id) : [...m, g.id]))} className="inline-flex h-9 items-center gap-1.5 self-center rounded-full bg-surface px-4 text-[12.5px] font-semibold shadow-card ring-1 ring-line hover:bg-surface2">{more.includes(g.id) ? 'Réduire' : `Voir les ${items.length - 3} autres ${g.t.toLowerCase()}`}<ChevronDown size={14} className={cx('transition', more.includes(g.id) && 'rotate-180')} /></button>}
              </div>) })}
        </> : (
          <div className="flex flex-col items-center gap-2 rounded-3xl bg-surface p-10 text-center shadow-card ring-1 ring-line">
            <Spot k="calm" size={110} />
            <b className="text-[18px]">{openAll.length ? 'Rien pour ce filtre.' : 'Tournée terminée, bravo !'}</b>
            <span className="text-[13px] text-muted">{openAll.length ? 'Change de sujet ou de personne au-dessus.' : 'Profites-en pour lancer un test ou préparer une nouvelle créa.'}</span>
          </div>)}
        {closed.length > 0 && <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-muted"><span>Déjà traitées aujourd’hui :</span>{closed.map((d) => <button key={d.id} onClick={() => { if (marks[d.id] === 'demain') R.unpostpone(d.id); set(d.id, null) }} title="Remettre dans la liste" className="inline-flex items-center gap-1.5 rounded-full bg-surface2 px-2.5 py-1 hover:bg-line">{marks[d.id] === 'fait' ? <Check size={12} className="text-pos" /> : <Clock size={12} />}<span className="max-w-[220px] truncate">{d.t}</span><RotateCcw size={11} /></button>)}</div>}
      </section>

      {/* 3. maillon faible */}
      <section id="maillon" className="scroll-mt-4 flex flex-col gap-5">
        <div className="flex flex-wrap items-end gap-3">
          <span className="tnum text-[44px] font-extrabold leading-none text-gold [-webkit-text-stroke:1.5px_rgb(var(--navy))]">2</span>
          <span className="flex flex-col gap-0.5"><b className="text-[22px] leading-tight">Ton maillon faible</b><span className="text-[13px] text-muted">Ton argent passe par 5 étapes. Une chaîne casse toujours au maillon le plus faible : c’est lui qu’il faut renforcer en premier. Sur les 28 derniers jours.</span></span>
        </div>
        <div className="rounded-3xl border border-line bg-surface p-5 shadow-card">
          <div className="hidden md:block"><Chain links={b.links} weak={weak.id} /></div>
          <div className="grid gap-2 md:grid-cols-5">
            {b.links.map((l) => { const I = LINK_I[l.id], isW = l.id === weak.id
              return (
                <Link key={l.id} to={l.to} className={cx('flex flex-col items-center gap-1 rounded-2xl px-2 py-3 text-center transition hover:bg-surface2', isW && 'bg-goldsoft/60')}>
                  <Spot k={LSPOT[l.id]} size={64} />
                  <span className="flex items-center gap-1.5 text-[13px] font-bold"><I size={15} />{l.t}</span>
                  <b className="tnum text-[22px] leading-none">{l.v}</b>
                  <span className="text-[11.5px] text-muted">{l.target}</span>
                  <span className={cx('text-[11.5px] font-bold', STATE[l.state][1])}>{l.state === 'bon' ? '✓' : l.state === 'moyen' ? '⚠' : '✕'} {STATE[l.state][0]}</span>
                  {isW && <span className="mt-1 rounded-full bg-navy px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-[.06em] text-gold">frein n°1</span>}
                </Link>) })}
          </div>
        </div>
        <div className="grid gap-3 lg:grid-cols-3">
          {freins.map((l, i) => { const I = LINK_I[l.id]
            return (
              <div key={l.id} className={cx('flex flex-col gap-3 rounded-2xl border p-5 shadow-card', i === 0 ? 'border-navy bg-navy text-white' : 'border-line bg-surface')}>
                <span className="flex items-center gap-3"><span className={cx('rounded-2xl p-1', i === 0 && 'bg-white/90')}><Spot k={LSPOT[l.id]} size={58} /></span><span className={cx('tnum text-[34px] font-extrabold leading-none', i === 0 ? 'text-gold' : 'text-muted')}>{i + 1}</span><span className="flex flex-col"><span className={cx('text-[11px] font-bold uppercase tracking-[.08em]', i === 0 ? 'text-gold' : 'text-muted')}>Frein n°{i + 1}</span><b className="flex items-center gap-1.5 text-[16px]"><I size={16} />{l.t} · {l.v}</b></span></span>
                <span className={cx('text-[12.5px]', i === 0 ? 'text-white/75' : 'text-muted')}>{l.detail} · {l.target}</span>
                {l.gain > 0 && <span className="flex flex-col"><span className={cx('text-[11.5px]', i === 0 ? 'text-white/70' : 'text-muted')}>{l.per === 'mois' ? 'Gain si tu atteins l’objectif' : l.id === 'cash' ? 'Trésorerie à débloquer' : 'Ventes à sauver'}</span><b className="tnum text-[24px] leading-tight">{l.per === 'mois' ? `+ ${fcfa(l.gain)} / mois` : fcfa(l.gain)}</b></span>}
                <ul className="flex flex-col gap-1.5">{l.plays.map((p) => <li key={p} className="flex items-start gap-2 text-[12.5px]"><Check size={14} className={cx('mt-[2px] shrink-0', i === 0 ? 'text-gold' : 'text-pos')} />{p}</li>)}</ul>
                <Link to={l.to} className={cx('mt-auto inline-flex h-9 items-center justify-center gap-1.5 rounded-[10px] px-3.5 text-[13px] font-semibold', i === 0 ? 'bg-gold text-goldink hover:brightness-105' : 'border border-line hover:bg-surface2')}>Voir le détail<ArrowRight size={14} /></Link>
              </div>) })}
        </div>
      </section>

      {/* 4. palier */}
      <section id="palier" className="scroll-mt-4 flex flex-col gap-5">
        <div className="flex flex-wrap items-end gap-3">
          <span className="tnum text-[44px] font-extrabold leading-none text-gold [-webkit-text-stroke:1.5px_rgb(var(--navy))]">3</span>
          <span className="flex flex-col gap-0.5"><b className="text-[22px] leading-tight">Ton palier et comment monter</b><span className="text-[13px] text-muted">Bénéfice au rythme des 28 derniers jours, ramené au mois (pub des tests et charges déduites, comme dans Santé financière).</span></span>
        </div>
        <div className="grid gap-5 rounded-3xl border border-line bg-surface p-5 shadow-card xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <Stairs cur={P.i} monthly={b.monthly} />
          <div className="flex flex-col justify-center gap-3">
            <span className="text-[12px] font-bold uppercase tracking-[.08em] text-muted">Ton rythme</span>
            <b className="tnum text-[34px] leading-none">{fcfa(b.monthly)} <span className="text-[15px] font-semibold text-muted">/ mois</span></b>
            {P.next ? <>
              <span className="text-[13px]">Prochain palier : <b>{P.next.name}</b> à {fcfa(P.next.v)} par mois. Il te manque <b className="text-accent">{fcfa(gap)}</b>.</span>
              <div className="flex flex-col gap-1"><div className="h-3.5 overflow-hidden rounded-full bg-surface2"><div className="h-full rounded-full bg-gold" style={{ width: `${prog * 100}%` }} /></div><span className="flex justify-between text-[11px] text-muted"><span>{P.cur ? `${P.cur.name} · ${fcfa(P.cur.v)}` : '0 F'}</span><span>{P.next.name} · {fcfa(P.next.v)}</span></span></div>
            </> : <span className="text-[13px]">Tu as atteint le dernier palier. Légende.</span>}
            {b.topShare > 0.4 && <span className="flex items-start gap-2 rounded-xl bg-warn/10 px-3 py-2 text-[12.5px]"><AlertOctagon size={15} className="mt-0.5 shrink-0 text-warn" />Attention : ton meilleur produit fait {nf(b.topShare * 100, 0)} % de ton bénéfice. S’il s’essouffle, tout baisse : il te faut d’autres gagnants.</span>}
          </div>
        </div>
        {P.next && gap > 0 && <>
          <b className="text-[16px]">3 chemins pour gagner {fcfa(gap)} de plus par mois</b>
          <div className="grid gap-3 lg:grid-cols-3">
            {[
              { i: Wrench, t: 'Répare tes freins', v: gFix, line: `Atteindre tes objectifs de pub, confirmation et livraison rapporterait environ ${fcfa(gFix)} par mois.`, to: '#maillon', cta: 'Voir les freins' },
              { i: FlaskConical, t: 'Trouve des produits gagnants', v: nWin * b.avgWinner, line: nWin ? `Un gagnant te rapporte en moyenne ${fcfa(b.avgWinner)} par mois. Il en faut ${nWin} de plus. Avec ton win rate de ${nf(b.winRate * 100, 0)} %, c’est environ ${nTests} tests, soit ${Math.ceil(nTests / 8)} par semaine pendant 2 mois.` : 'Pas encore assez de produits gagnants pour calculer.', to: '/tests', cta: 'Lancer un test' },
              { i: TrendingUp, t: 'Monte la pub sur ce qui marche', v: budget > 0 ? gap : 0, line: budget > 0 ? `Chaque franc de pub rapporte aujourd’hui ${nf(b.roiPub, 2)} F de bénéfice. À CPA égal, il faudrait environ ${fcfa(budget)} de pub en plus par mois, sur les lignes saines seulement.` : 'Ton CPA moyen est au-dessus de ta marge : monter la pub ferait perdre de l’argent. Répare d’abord les freins.', to: '/pub', cta: 'Voir les lignes saines' },
            ].map((c) => { const cov = gap ? Math.min(1, c.v / gap) : 0
              return (
                <div key={c.t} className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5 shadow-card">
                  <span className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-surface2 text-navy dark:text-ink"><c.i size={22} /></span><b className="text-[15px]">{c.t}</b></span>
                  <span className="text-[12.5px] text-muted">{c.line}</span>
                  <div className="mt-auto flex flex-col gap-1"><span className="flex justify-between text-[11.5px]"><span className="text-muted">couvre le palier à</span><b className="tnum">{nf(cov * 100, 0)} %</b></span><div className="h-2.5 overflow-hidden rounded-full bg-surface2"><div className={cx('h-full rounded-full', cov >= 1 ? 'bg-pos' : 'bg-c1')} style={{ width: `${cov * 100}%` }} /></div></div>
                  {c.to.startsWith('#') ? <a href={c.to} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[10px] border border-line text-[13px] font-semibold hover:bg-surface2">{c.cta}<ArrowRight size={14} /></a> : <Link to={c.to} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[10px] border border-line text-[13px] font-semibold hover:bg-surface2">{c.cta}<ArrowRight size={14} /></Link>}
                </div>) })}
          </div>
          <div className="flex flex-col gap-3 rounded-2xl bg-surface2/70 p-5">
            <span className="flex items-center gap-2"><Target size={17} className="text-accent" /><b className="text-[14.5px]">Ce qu’ont en place ceux qui sont au palier {P.next.name}</b></span>
            <div className="grid gap-2 md:grid-cols-3">{(TIER_PLAN[P.i + 1] ?? TIER_PLAN[TIER_PLAN.length - 1]).map((x) => <span key={x} className="flex items-start gap-2 rounded-xl bg-surface px-3 py-2.5 text-[13px]"><BadgeCheck size={16} className="mt-0.5 shrink-0 text-accent" />{x}</span>)}</div>
          </div>
        </>}
      </section>

      {/* 5. ta routine */}
      <section className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5 shadow-card">
          <b className="text-[15px]">Ta régularité</b>
          <span className="text-[12.5px] text-muted">Une semaine est « clôturée » quand toute la pub est saisie. Des chiffres justes, ce sont des décisions justes.</span>
          <div className="flex items-end gap-2">
            {wks.map((x) => <span key={x.w} className="flex flex-1 flex-col items-center gap-1"><span className={cx('flex h-10 w-full items-center justify-center rounded-lg', x.ok ? 'bg-navy text-gold' : 'border-2 border-dashed border-line text-muted')}>{x.ok ? <Check size={16} strokeWidth={3} /> : '—'}</span><span className="tnum text-[10.5px] text-muted">{new Date(x.w).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })}</span></span>)}
          </div>
          <span className="text-[13px]">{streak ? <><b>{streak} semaine{streak > 1 ? 's' : ''} d’affilée</b> clôturée{streak > 1 ? 's' : ''}. Continue !</> : <>La semaine passée n’est pas encore clôturée. <Link to="/saisie" className="font-semibold text-brandink hover:underline">Saisir la pub</Link></>}</span>
        </div>
        <div className="grid items-center gap-4 rounded-2xl border border-line bg-surface p-5 shadow-card sm:grid-cols-[minmax(0,1fr)_auto]">
          <div className="flex flex-col gap-2.5">
            <span className="flex items-center gap-2"><MessageCircle size={18} className="text-[#25D366]" /><b className="text-[15px]">Reçois ça chaque matin sur WhatsApp</b></span>
            <span className="text-[12.5px] text-muted">Le copilote t’envoie à 8 h ton bénéfice d’hier et tes décisions du jour. Ton media buyer reçoit la pub, ton logisticien le stock et les agences.</span>
            <Link to="/whatsapp/copilote" className="inline-flex h-9 items-center gap-1.5 self-start rounded-[10px] bg-navy px-3.5 text-[13px] font-semibold text-white hover:brightness-125">Régler le copilote<ArrowRight size={14} /></Link>
          </div>
          <div className="mx-auto h-[452px] w-[240px] overflow-hidden"><div className="w-[300px] origin-top-left scale-[.8]"><PhoneMock text={morningMessage(b, me.name, 'patron', 0)} who={me.name} /></div></div>
        </div>
      </section>
    </div>
  )
}
