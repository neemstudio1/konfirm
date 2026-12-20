import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Check, CheckCircle2, ChevronRight, CircleDot, Clock, Compass, Lightbulb, LifeBuoy, MapPin, Play, RotateCcw, Search, Sigma, Sparkles, X } from 'lucide-react'
import { useApp, useCat } from '../store'
import { COUNTRIES, STORES } from '../data/mock'
import { agencyOf } from '../data/lifecycle'
import { Spot } from '../components/spots'
import { NicheArt } from '../components/nicheArt'
import { DAILY, GLOSSARY, PHASES, SCREENS, SCREEN_LIST, STEPS, WEEK_PLAN } from '../data/help'
import { Drawer, PageHeader, cx } from '../components/ui'

// ---------- état du parcours : coches automatiques + coches à la main (gardées dans le navigateur) ----------
const LS = 'konfirm.onboard', LSC = 'konfirm.coach'
const read = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d } catch { return d } }
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* */ } window.dispatchEvent(new Event('konfirm-help')) }
function useLS<T>(k: string, d: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => read(k, d))
  useEffect(() => { const h = () => setV(read(k, d)); window.addEventListener('konfirm-help', h); return () => window.removeEventListener('konfirm-help', h) }, [k])
  return [v, (x: T) => write(k, x)]
}
type St = { ok: boolean; note?: string; auto: boolean }
export function useOnboarding() {
  const { state } = useApp()
  const { cat } = useCat()
  const [manual, setManual] = useLS<Record<string, boolean>>(LS, {})
  const auto = useMemo(() => {
    const off = state.settings.marketsOff ?? {}
    const act = COUNTRIES.map((c) => c.c).filter((m) => !off[m])
    const wa = state.sessions.filter((s) => s.status !== 'connecte').length
    const noAg = act.filter((m) => !agencyOf(cat, m)), noAcc = act.filter((m) => !cat.accounts.some((a) => a.market === m && !a.closed))
    const r: Record<string, St | undefined> = {
      marches: { ok: act.length > 0, note: `${act.length} marchés actifs`, auto: true },
      boutiques: { ok: STORES.length + state.storesExtra.length > 0, note: `${STORES.length + state.storesExtra.length} boutiques connectées`, auto: true },
      whatsapp: { ok: state.sessions.length > 0 && wa === 0, note: wa ? `${wa} numéro(s) déconnecté(s)` : `${state.sessions.length} numéros connectés`, auto: true },
      couts: { ok: act.every((m) => cat.markets[m] || agencyOf(cat, m)), auto: true },
      agences: { ok: noAg.length === 0, note: noAg.length ? `${noAg.length} pays sans agence` : 'tous les pays ont une agence', auto: true },
      transitaires: { ok: cat.forwarders.length > 0, note: `${cat.forwarders.length} transitaires`, auto: true },
      comptes: { ok: noAcc.length === 0, note: noAcc.length ? `${noAcc.length} pays sans compte` : 'un compte dans chaque pays', auto: true },
      test: { ok: cat.tests.length > 0, note: `${cat.tests.length} tests`, auto: true },
      conclure: { ok: cat.tests.some((t) => t.verdict === 'valide' || t.verdict === 'rejete'), auto: true },
      relier: { ok: state.unmatched.length === 0, note: state.unmatched.length ? `${state.unmatched.length} fiche(s) à relier` : undefined, auto: true },
      expedition: { ok: cat.shipments.length > 0, auto: true },
      reception: { ok: cat.shipments.some((s) => s.status === 'recue'), auto: true },
      objectifs: { ok: !!cat.goals?.profit, auto: true },
    }
    return r
  }, [state, cat])
  const status = (id: string): St => { const a = auto[id]; if (manual[id]) return { ok: true, note: a?.note, auto: false }; return a ?? { ok: false, auto: false } }
  const counted = STEPS.filter((s) => !s.phase.ritual)
  const done = counted.filter((s) => status(s.id).ok).length
  return { status, done, total: counted.length, manual, toggle: (id: string) => setManual({ ...manual, [id]: !manual[id] }), reset: () => setManual({}) }
}
export function useCoach() {
  const [c, setC] = useLS<{ on: boolean; i: number }>(LSC, { on: false, i: 0 })
  return { ...c, start: (i = 0) => setC({ on: true, i }), go: (i: number) => setC({ on: true, i: Math.max(0, Math.min(STEPS.length - 1, i)) }), stop: () => setC({ ...c, on: false }) }
}

// ---------- petits éléments ----------
function Ring({ v, t, size = 120, onDark }: { v: number; t: number; size?: number; onDark?: boolean }) {
  const r = size / 2 - 9, L = 2 * Math.PI * r, f = t ? v / t : 0
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${v} étapes sur ${t}`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={onDark ? "rgba(255,255,255,.15)" : "rgb(var(--surface2))"} strokeWidth="12" />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--gold))" strokeWidth="12" strokeLinecap="round" strokeDasharray={`${L * f} ${L}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      <text x="50%" y={size >= 100 ? "47%" : "56%"} textAnchor="middle" fontSize={size / 4.2} fontWeight="800" fill={onDark ? "#fff" : "rgb(var(--ink))"}>{v}<tspan fontSize={size / 8} fill={onDark ? "rgba(255,255,255,.6)" : "rgb(var(--muted))"} fontWeight="600">/{t}</tspan></text>
      {size >= 100 && <text x="50%" y="66%" textAnchor="middle" fontSize={size / 11} fill="rgb(var(--muted))">étapes faites</text>}
    </svg>)
}
const lc = (t: string) => t[0].toLowerCase() + t.slice(1)
const Where = ({ s }: { s: string }) => <span className="inline-flex self-start items-center gap-1 rounded-md bg-surface2 px-2 py-0.5 text-[11.5px] font-medium text-muted"><MapPin size={12} />{s.split(' › ').map((x, i, a) => <span key={i} className="flex items-center gap-1">{x}{i < a.length - 1 && <ChevronRight size={11} />}</span>)}</span>

// ---------- Bien démarrer ----------
export function HelpStart() {
  const ob = useOnboarding()
  const coach = useCoach()
  const nav = useNavigate()
  const next = STEPS.findIndex((s) => !s.phase.ritual && !ob.status(s.id).ok)
  const startAt = next < 0 ? 0 : next
  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow="Aide" title="Bien démarrer avec Konfirm" sub="Les grandes étapes, dans l’ordre : ce qu’il faut configurer avant tes premiers tests, le cycle d’un produit, ta routine du matin avec Ta journée, le rituel de chaque semaine et le pilotage. Les étapes se cochent toutes seules quand Konfirm voit qu’elles sont faites." />

      <section className="grid gap-5 rounded-2xl border border-line bg-surface p-5 shadow-card lg:grid-cols-[auto_minmax(0,1fr)]">
        <div className="flex items-center gap-5">
          <Ring v={ob.done} t={ob.total} size={132} />
          <div className="flex max-w-[260px] flex-col gap-2.5">
            <b className="text-[17px] leading-snug">{ob.done === ob.total ? 'Tout est en place. Place au pilotage !' : next >= 0 ? `Prochaine étape : ${lc(STEPS[next].t)}` : ''}</b>
            <button onClick={() => { coach.start(startAt); nav(STEPS[startAt].to) }} className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-gold px-4 text-[13.5px] font-semibold text-goldink hover:brightness-105"><Play size={15} />Suivre le tutoriel pas à pas</button>
            <span className="text-[11.5px] text-muted">Un guide reste affiché en bas de l’écran et t’emmène d’une page à l’autre.</span>
          </div>
        </div>
        {/* la carte du parcours : 5 phases sur une route */}
        <div className="flex flex-col justify-center gap-3">
          <span className="text-[11px] font-bold uppercase tracking-[.08em] text-muted">Ton parcours</span>
          <div className="relative">
            <div aria-hidden className="kroad absolute left-[10%] right-[10%] top-[18px] z-[1] hidden sm:block" />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {PHASES.map((p) => { const st = p.steps.map((s) => ob.status(s.id).ok), d = st.filter(Boolean).length, full = !p.ritual && d === st.length
                return (
                  <a key={p.id} href={`#phase-${p.id}`} onClick={(e) => { e.preventDefault(); document.getElementById(`phase-${p.id}`)?.scrollIntoView({ behavior: 'smooth' }) }} className="group flex flex-col items-center gap-1.5 rounded-2xl px-2 pb-2 text-center hover:bg-surface2/60">
                    <span className={cx('relative z-10 flex h-12 w-12 items-center justify-center rounded-full border-[3px] border-navy', full ? 'bg-navy text-gold' : 'bg-surface text-ink')}>{full ? <Check size={20} strokeWidth={3} /> : <p.i size={19} />}</span>
                    <span className="text-[11px] font-bold uppercase tracking-[.08em] text-muted">Phase {p.n}</span>
                    <b className="text-[13.5px] leading-tight">{p.t}</b>
                    <span className="text-[11.5px] text-muted">{p.ritual ? `${p.steps.length} gestes · ${p.dur}` : `${d}/${st.length} · ${p.dur}`}</span>
                  </a>) })}
            </div>
          </div>
        </div>
      </section>

      {PHASES.map((p) => (
        <section key={p.id} id={`phase-${p.id}`} className="scroll-mt-4 flex flex-col gap-4">
          <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
            <span className="tnum text-[44px] font-extrabold leading-none text-gold [-webkit-text-stroke:1.5px_rgb(var(--navy))]">{p.n}</span>
            <span className="flex flex-col gap-0.5"><b className="text-[20px] leading-tight">{p.t}</b><span className="text-[13px] text-muted">{p.sub}</span></span>
            <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-surface2 px-3 py-1 text-[12px] font-semibold"><Clock size={13} />{p.dur}</span>
          </div>
          {p.id === 'semaine' && <WeekPlan />}
          <div className="relative grid gap-3 pl-0 sm:pl-14">
            <div aria-hidden className="kroad-v absolute bottom-6 left-[17px] top-6 hidden sm:block" />
            {p.steps.map((s) => { const st = ob.status(s.id), gi = STEPS.findIndex((x) => x.id === s.id)
              return (
                <div key={s.id} className="relative">
                  <span className={cx('absolute -left-14 top-4 z-10 hidden h-[46px] w-[46px] items-center justify-center rounded-full border-[3px] border-navy text-[15px] font-extrabold sm:flex', st.ok && !p.ritual ? 'bg-navy text-gold' : 'bg-surface text-ink')}>{st.ok && !p.ritual ? <Check size={19} strokeWidth={3} /> : gi + 1}</span>
                  <div className={cx('grid gap-4 rounded-2xl border bg-surface p-4 shadow-card md:grid-cols-[64px_minmax(0,1fr)_auto]', st.ok && !p.ritual ? 'border-line opacity-90' : 'border-line')}>
                    <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-surface2 text-navy dark:text-ink">{s.niche ? <NicheArt n={s.niche} size={64} /> : s.spot ? <Spot k={s.spot} size={68} /> : <s.i size={28} strokeWidth={1.7} />}</span>
                    <div className="flex min-w-0 flex-col gap-1.5">
                      <span className="flex flex-wrap items-center gap-2"><b className="text-[15.5px]">{s.t}</b>
                        {!p.ritual && (st.ok ? <span className="inline-flex items-center gap-1 rounded-full bg-pos/10 px-2 py-0.5 text-[11.5px] font-semibold text-pos"><CheckCircle2 size={12} />Fait{st.note ? ` · ${st.note}` : ''}</span>
                          : <span className="inline-flex items-center gap-1 rounded-full bg-warn/15 px-2 py-0.5 text-[11.5px] font-semibold text-warn"><CircleDot size={12} />À faire{st.note ? ` · ${st.note}` : ''}</span>)}
                        {s.min && <span className="text-[11.5px] text-muted">≈ {s.min} min</span>}</span>
                      <span className="text-[13px] text-muted">{s.why}</span>
                      <ul className="flex flex-col gap-1 pt-0.5">{s.do.map((d) => <li key={d} className="flex items-start gap-2 text-[13px]"><ArrowRight size={14} className="mt-[3px] shrink-0 text-accent" />{d}</li>)}</ul>
                      <span className="pt-1"><Where s={s.where} /></span>
                    </div>
                    <div className="flex flex-row items-start gap-2 md:flex-col md:items-stretch">
                      <Link to={s.to} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[10px] bg-navy px-3.5 text-[13px] font-semibold text-white hover:brightness-125">Y aller<ArrowRight size={14} /></Link>
                      {!p.ritual && !(st.ok && st.auto) && <button onClick={() => ob.toggle(s.id)} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[10px] border border-line px-3 text-[12.5px] font-medium hover:bg-surface2">{ob.manual[s.id] ? <><RotateCcw size={13} />Décocher</> : <><Check size={14} />C’est fait</>}</button>}
                      <button onClick={() => { coach.start(gi); nav(s.to) }} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[10px] px-3 text-[12.5px] font-medium text-brandink hover:bg-brandsoft"><Compass size={14} />Guide</button>
                    </div>
                  </div>
                </div>) })}
          </div>
        </section>))}

      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-surface2/70 p-4 text-[13px]">
        <Lightbulb size={18} className="text-accent" /><span className="flex-1">Tu veux savoir à quoi sert un écran ? Le <Link to="/aide/ecrans" className="font-semibold text-brandink hover:underline">guide des écrans</Link> explique chaque page. Un mot pas clair ? Va dans <Link to="/aide/lexique" className="font-semibold text-brandink hover:underline">les mots de Konfirm</Link>. Et sur chaque page, le bouton <b>Aide</b> en haut explique la page où tu es.</span>
        {Object.keys(ob.manual).length > 0 && <button onClick={ob.reset} className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-muted hover:text-ink"><RotateCcw size={13} />Effacer mes coches</button>}
      </div>
    </div>
  )
}

// La semaine type, du mercredi au mardi
function WeekPlan() {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card">
      <span className="flex flex-wrap items-baseline justify-between gap-2"><b className="text-[14px]">Ta semaine type</b><span className="text-[12px] text-muted">semaine W du mercredi au mardi</span></span>
      <div className="grid grid-cols-7 gap-1.5">
        {WEEK_PLAN.map((d, i) => (
          <div key={d.d} className={cx('flex min-h-[132px] flex-col gap-1.5 rounded-xl p-2', i === 0 ? 'bg-navy text-white' : 'bg-surface2/70')}>
            <span className={cx('text-[11px] font-bold uppercase tracking-[.08em]', i === 0 ? 'text-gold' : 'text-muted')}>{d.d}</span>
            {d.items.map((x) => <Link key={x.t} to={x.to} className={cx('flex flex-col gap-1 rounded-lg p-1.5 text-[11.5px] font-semibold leading-tight', i === 0 ? 'bg-white/10 hover:bg-white/20' : 'bg-surface hover:bg-line')}><x.i size={14} className={i === 0 ? 'text-gold' : 'text-accent'} />{x.t}</Link>)}
          </div>))}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-dashed border-line pt-3 text-[12.5px]">
        <span className="text-[11px] font-bold uppercase tracking-[.08em] text-muted">Tous les jours</span>
        {DAILY.map((x) => <Link key={x.t} to={x.to} className="ktag"><x.i size={14} />{x.t}</Link>)}
      </div>
    </div>
  )
}

// ---------- Guide des écrans ----------
export function HelpScreens() {
  const [q, setQ] = useState('')
  const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  const groups = SCREENS.map((g) => ({ ...g, items: g.items.filter((s) => !q || norm([s.t, s.path, ...s.see, ...s.act].join(' ')).includes(norm(q))) })).filter((g) => g.items.length)
  return (
    <div className="flex flex-col gap-5">
      <PageHeader eyebrow="Aide" title="Guide des écrans" sub="Chaque page de Konfirm : ce que tu y vois, ce que tu y fais, et où la trouver dans le menu." />
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex h-10 min-w-[260px] flex-1 items-center gap-2 rounded-[10px] border border-line bg-surface px-3 text-[13px] focus-within:border-brand sm:max-w-[380px]"><Search size={16} className="text-muted" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher : stock, reversement, créa…" className="flex-1 bg-transparent outline-none" /></label>
        {SCREENS.map((g) => <a key={g.g} href={`#ecr-${g.g}`} onClick={(e) => { e.preventDefault(); document.getElementById(`ecr-${g.g}`)?.scrollIntoView({ behavior: 'smooth' }) }} className="ktag">{g.g}<span className="n">{g.items.length}</span></a>)}
      </div>
      {groups.map((g) => (
        <section key={g.g} id={`ecr-${g.g}`} className="scroll-mt-4 flex flex-col gap-3">
          <span className="eyebrow">{g.g}</span>
          <div className="grid gap-3 lg:grid-cols-2 min-[1700px]:grid-cols-3">{g.items.map((s) => <ScreenCard key={s.to} s={s} />)}</div>
        </section>))}
      {!groups.length && <p className="text-[13px] text-muted">Aucun écran ne correspond à « {q} ».</p>}
    </div>
  )
}
function ScreenCard({ s, compact }: { s: typeof SCREEN_LIST[number] | (typeof SCREENS)[number]['items'][number]; compact?: boolean }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="flex items-start gap-3">
        <span className="kticket !grid-cols-[40px_1fr] [--stub:40px]"><span className="stub h-11 text-navy dark:text-ink"><s.i size={18} /></span><span className="flex items-center px-3 text-[14.5px] font-bold">{s.t}</span></span>
        {!compact && <Link to={s.to} className="ml-auto inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[12.5px] font-semibold text-brandink hover:bg-brandsoft">Ouvrir<ArrowRight size={13} /></Link>}
      </div>
      <Where s={s.path + ' › ' + s.t} />
      <div className={cx('grid gap-3 text-[12.5px]', !compact && 'sm:grid-cols-2')}>
        <div className="flex flex-col gap-1"><span className="text-[11px] font-bold uppercase tracking-[.08em] text-muted">Tu y vois</span>{s.see.map((x) => <span key={x} className="flex items-start gap-2"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-c1" />{x}</span>)}</div>
        <div className="flex flex-col gap-1"><span className="text-[11px] font-bold uppercase tracking-[.08em] text-muted">Tu y fais</span>{s.act.map((x) => <span key={x} className="flex items-start gap-2"><ArrowRight size={13} className="mt-[3px] shrink-0 text-accent" />{x}</span>)}</div>
      </div>
      {s.tip && <span className="flex items-start gap-2 rounded-xl bg-goldsoft/70 px-3 py-2 text-[12.5px]"><Lightbulb size={14} className="mt-0.5 shrink-0 text-accent" />{s.tip}</span>}
    </div>
  )
}

// ---------- Lexique ----------
export function HelpGlossary() {
  return (
    <div className="flex flex-col gap-5">
      <PageHeader eyebrow="Aide" title="Les mots de Konfirm" sub="Les chiffres que tu croises partout, expliqués simplement, avec leur calcul." />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {GLOSSARY.map((g) => (
          <div key={g.t} className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4 shadow-card">
            <b className="text-[15px]">{g.t}</b>
            <span className="text-[13px] text-muted">{g.d}</span>
            {g.f && <span className="flex items-start gap-2 rounded-xl bg-surface2 px-3 py-2 text-[12.5px] font-semibold"><Sigma size={14} className="mt-0.5 shrink-0 text-accent" />{g.f}</span>}
            {g.to && <Link to={g.to} className="mt-auto inline-flex items-center gap-1 self-start text-[12.5px] font-semibold text-brandink hover:underline">Où le voir<ArrowRight size={13} /></Link>}
          </div>))}
      </div>
    </div>
  )
}

// ---------- bouton « Aide » en haut : l'aide de la page où l'on est ----------
export function PageHelpButton() {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  const coach = useCoach()
  const s = SCREEN_LIST.find((x) => x.m.test(pathname))
  useEffect(() => setOpen(false), [pathname])
  return (
    <>
      <button onClick={() => setOpen(true)} className="flex h-10 items-center gap-2 rounded-[10px] border border-line bg-surface px-3 text-[13px] hover:bg-surface2"><LifeBuoy size={16} /><span className="hidden sm:inline">Aide</span></button>
      <Drawer open={open} onClose={() => setOpen(false)} title={<span className="flex items-center gap-2"><LifeBuoy size={18} />Aide sur cette page</span>}>
        <div className="flex flex-col gap-4 p-5">
          {s ? <ScreenCard s={s} compact /> : <p className="text-[13px] text-muted">Pas encore d’aide pour cette page. Le guide des écrans couvre toutes les grandes pages.</p>}
          <div className="grid gap-2">
            <Link to="/aide" onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-xl bg-surface2/70 p-3 text-[13px] hover:bg-surface2"><Compass size={18} className="text-accent" /><span className="flex flex-1 flex-col"><b>Bien démarrer</b><span className="text-muted">les étapes pour tout configurer</span></span><ArrowRight size={15} /></Link>
            <Link to="/aide/ecrans" onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-xl bg-surface2/70 p-3 text-[13px] hover:bg-surface2"><MapPin size={18} className="text-accent" /><span className="flex flex-1 flex-col"><b>Guide des écrans</b><span className="text-muted">à quoi sert chaque page</span></span><ArrowRight size={15} /></Link>
            <Link to="/aide/lexique" onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-xl bg-surface2/70 p-3 text-[13px] hover:bg-surface2"><Sigma size={18} className="text-accent" /><span className="flex flex-1 flex-col"><b>Les mots de Konfirm</b><span className="text-muted">CPA max, CA livré, win rate…</span></span><ArrowRight size={15} /></Link>
            {!coach.on && <button onClick={() => { coach.start(coach.i); setOpen(false) }} className="flex items-center gap-3 rounded-xl bg-surface2/70 p-3 text-left text-[13px] hover:bg-surface2"><Play size={18} className="text-accent" /><span className="flex flex-1 flex-col"><b>Reprendre le tutoriel</b><span className="text-muted">étape {coach.i + 1} sur {STEPS.length}</span></span><ArrowRight size={15} /></button>}
          </div>
        </div>
      </Drawer>
    </>
  )
}

// ---------- le guide qui suit l'utilisateur de page en page ----------
export function CoachPanel() {
  const coach = useCoach()
  const ob = useOnboarding()
  const nav = useNavigate()
  const { pathname } = useLocation()
  const [mini, setMini] = useState(false)
  if (!coach.on) return null
  const s = STEPS[coach.i], st = ob.status(s.id), here = pathname === s.to || (s.to !== '/' && pathname.startsWith(s.to))
  const go = (i: number) => { coach.go(i); setMini(false); nav(STEPS[Math.max(0, Math.min(STEPS.length - 1, i))].to) }
  if (mini) return <button onClick={() => setMini(false)} className="fixed bottom-5 left-4 z-40 flex h-11 items-center gap-2 rounded-full bg-navy px-4 text-[13px] font-semibold text-white shadow-2xl lg:left-[264px]"><Compass size={16} className="text-gold" />Tutoriel · {coach.i + 1}/{STEPS.length}</button>
  return (
    <aside aria-label="Tutoriel" className="fixed bottom-5 left-4 z-40 w-[min(380px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl lg:left-[264px]">
      <div className="flex items-center gap-2 bg-navy px-4 py-2.5 text-white">
        <Compass size={16} className="text-gold" /><b className="text-[12.5px]">Tutoriel · phase {s.phase.n} · {s.phase.t}</b>
        <span className="ml-auto flex items-center gap-1"><button aria-label="Réduire" onClick={() => setMini(true)} className="rounded p-1 hover:bg-white/10"><ChevronRight size={15} className="rotate-90" /></button><button aria-label="Quitter le tutoriel" onClick={coach.stop} className="rounded p-1 hover:bg-white/10"><X size={15} /></button></span>
      </div>
      <div className="flex gap-[3px] px-4 pt-3">{STEPS.map((x, i) => <span key={x.id} className={cx('h-1.5 flex-1 rounded-full', i < coach.i ? 'bg-navy dark:bg-muted' : i === coach.i ? 'bg-gold' : 'bg-surface2')} />)}</div>
      <div className="flex flex-col gap-2.5 p-4">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface2 text-navy dark:text-ink"><s.i size={22} /></span>
          <span className="flex flex-col"><span className="text-[11px] font-bold uppercase tracking-[.08em] text-muted">Étape {coach.i + 1} sur {STEPS.length}</span><b className="text-[15px] leading-snug">{s.t}</b></span>
        </div>
        <span className="text-[12.5px] text-muted">{s.why}</span>
        <ul className="flex flex-col gap-1">{s.do.map((d) => <li key={d} className="flex items-start gap-2 text-[12.5px]"><ArrowRight size={13} className="mt-[3px] shrink-0 text-accent" />{d}</li>)}</ul>
        {here ? <span className="flex items-center gap-1.5 rounded-lg bg-pos/10 px-2.5 py-1.5 text-[12px] font-semibold text-pos"><MapPin size={13} />Tu es sur la bonne page</span>
          : <button onClick={() => nav(s.to)} className="flex items-center gap-1.5 rounded-lg bg-brandsoft px-2.5 py-1.5 text-left text-[12px] font-semibold text-brandink"><MapPin size={13} />Aller sur : {s.where.split(' › ').slice(-1)[0]}</button>}
        {!s.phase.ritual && st.ok && <span className="flex items-center gap-1.5 text-[12px] font-semibold text-pos"><Sparkles size={13} />Konfirm voit que c’est fait{st.note ? ` (${st.note})` : ''}</span>}
        <div className="flex items-center gap-2 pt-1">
          <button disabled={coach.i === 0} onClick={() => go(coach.i - 1)} className="inline-flex h-9 items-center gap-1 rounded-[10px] border border-line px-3 text-[12.5px] font-medium hover:bg-surface2 disabled:opacity-40"><ArrowLeft size={14} />Précédent</button>
          <Link to="/aide" className="text-[12px] text-muted hover:text-ink hover:underline">Voir tout</Link>
          {coach.i < STEPS.length - 1
            ? <button onClick={() => { if (!s.phase.ritual && !st.ok) ob.toggle(s.id); go(coach.i + 1) }} className="ml-auto inline-flex h-9 items-center gap-1 rounded-[10px] bg-navy px-3.5 text-[12.5px] font-semibold text-white hover:brightness-125">{!s.phase.ritual && !st.ok ? 'C’est fait, suivant' : 'Suivant'}<ArrowRight size={14} /></button>
            : <button onClick={() => { coach.stop(); nav('/aide') }} className="ml-auto inline-flex h-9 items-center gap-1 rounded-[10px] bg-navy px-3.5 text-[12.5px] font-semibold text-white">Terminer<Check size={14} /></button>}
        </div>
      </div>
    </aside>
  )
}

// ---------- bandeau du tableau de bord pour un nouveau compte ----------
export function StartBanner() {
  const ob = useOnboarding()
  const [hide, setHide] = useLS<boolean>('konfirm.startHidden', false)
  if (hide || ob.done >= ob.total) return null
  const next = STEPS.find((s) => !s.phase.ritual && !ob.status(s.id).ok)
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-navy p-4 text-white">
      <Ring v={ob.done} t={ob.total} size={72} onDark />
      <span className="flex min-w-[220px] flex-1 flex-col gap-0.5"><b className="text-[15px]">Bien démarrer avec Konfirm</b><span className="text-[12.5px] text-white/70">{next ? `Prochaine étape : ${lc(next.t)}.` : ''} Les grandes étapes pour que tous les chiffres soient justes.</span></span>
      <Link to="/aide" className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-white px-3.5 text-[13px] font-semibold text-[#0A112E] hover:bg-white/90">Voir le parcours<ArrowRight size={15} /></Link>
      <button aria-label="Masquer" onClick={() => setHide(true)} className="rounded-lg p-2 text-white/60 hover:bg-white/10 hover:text-white"><X size={16} /></button>
    </div>
  )
}
