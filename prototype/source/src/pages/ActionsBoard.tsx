// Tableau Kanban des actions : les décisions du jour arrivent toutes seules, on les glisse d'une colonne à l'autre
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, ArrowUpCircle, Check, ChevronDown, Clock, GripVertical, Hourglass, Plus, Sparkles, Trash2, UserRound, X } from 'lucide-react'
import { Mark, fcfa, useBrief, useDayMarks } from '../components/brief'
import { Avatar, Col, DAY, KIND, MIN, OWNER, RULES, SUBJ, SUBJECTS, Subject, URG, URG_RANK, Who, fmtMin, useRanked, useTasks, waitLabel } from '../components/actions'
import { Spot, SpotKind } from '../components/spots'
import { Decision } from '../lib/insights'
import { cx } from '../components/ui'

const COLS: { id: Col; t: string; spot: SpotKind; tint: string; hint: string; empty: string }[] = [
  { id: 'afaire', t: 'À faire', spot: 'clipboard', tint: 'rgb(var(--c1) / .07)', hint: 'Les plus urgentes en haut', empty: 'Plus rien à faire. Belle journée !' },
  { id: 'encours', t: 'En cours', spot: 'scooter', tint: 'rgb(var(--gold) / .14)', hint: 'Quelqu’un est dessus', empty: 'Glisse ici ce que tu attaques' },
  { id: 'plustard', t: 'Plus tard', spot: 'hourglass', tint: 'rgb(var(--c2) / .09)', hint: `Revient demain · ${RULES.maxPostpone} fois max`, empty: 'Rien de repoussé' },
  { id: 'fait', t: 'Fait', spot: 'calm', tint: 'rgb(var(--pos) / .09)', hint: 'S’efface tout seul au bout de 24 h', empty: 'Coche ta première action' },
]
const ORDER: Col[] = ['afaire', 'encours', 'plustard', 'fait']
const COL_OF: Record<Mark, Col> = { encours: 'encours', demain: 'plustard', fait: 'fait' }
const MARK_OF: Record<Col, Mark | null> = { afaire: null, encours: 'encours', plustard: 'demain', fait: 'fait' }
type Item = { id: string; t: string; why?: string; who: Who; col: Col; subj: Subject; spot: SpotKind; label: string; min?: number; amount?: number; per?: Decision['per']; urg: Decision['urg']; to?: string; cta?: string; custom: boolean; age: number; wait: string; escalated: boolean; stale?: boolean }

export default function ActionsBoard() {
  const b = useBrief()
  const { marks, set } = useDayMarks()
  const { tasks, add, move: moveTask, remove, keep } = useTasks()
  const R = useRanked(b.decisions)
  const [toast, setToast] = useState<string | null>(null)
  const [allTodo, setAllTodo] = useState(false)
  const say = (m: string) => { setToast(m); window.setTimeout(() => setToast((t) => (t === m ? null : t)), 3800) }
  const [subj, setSubj] = useState<'all' | Subject>('all')
  const [who, setWho] = useState<'all' | Who>('all')
  const [drag, setDrag] = useState<string | null>(null)
  const [over, setOver] = useState<Col | null>(null)
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState({ t: '', who: 'patron' as Who })

  const now = Date.now()
  const items: Item[] = [
    ...R.sorted.map((d): Item => { const K = KIND[d.kind], e = R.info[d.id]; return { id: d.id, t: d.t, why: d.why, who: d.who, col: marks[d.id] ? COL_OF[marks[d.id]] : 'afaire', subj: K.subj, spot: K.spot, label: K.l, min: MIN[d.kind], amount: d.amount, per: d.per, urg: e.urg, to: d.to, cta: d.cta, custom: false, age: e.age, wait: waitLabel(e), escalated: e.escalated } }),
    ...tasks.filter((x) => x.col !== 'fait' || now - (x.doneAt ?? x.at) < RULES.doneHours * 36e5).map((x): Item => { const age = Math.floor((now - (x.kept ?? x.at)) / DAY), stale = x.col !== 'fait' && age >= RULES.staleDays
      return { id: x.id, t: x.t, who: x.who, col: x.col, subj: 'perso', spot: 'clipboard', label: 'Action perso', custom: true, urg: stale ? 'important' : 'normal', age, wait: age >= 1 && x.col !== 'fait' ? `Attend depuis ${age} j` : '', escalated: stale, stale } }),
  ].sort((a, b) => URG_RANK[a.urg] - URG_RANK[b.urg] || b.age - a.age || (b.amount ?? 0) - (a.amount ?? 0))
  const shown = items.filter((x) => (subj === 'all' || x.subj === subj) && (who === 'all' || x.who === who))
  const moveTo = (id: string, col: Col) => { const it = items.find((x) => x.id === id); if (!it || it.col === col) return
    if (col === 'encours' && items.filter((x) => x.col === 'encours' && x.who === it.who).length >= RULES.wip) return say(`${OWNER[it.who].first} a déjà ${RULES.wip} actions en cours : termine-en une avant d’en commencer une autre.`)
    if (!it.custom && col === 'plustard' && !R.canPostpone(id)) return say(`Déjà repoussée ${RULES.maxPostpone} fois : fais-la, ou confie-la à quelqu’un d’autre.`)
    if (it.custom) moveTask(id, col)
    else { if (col === 'plustard') R.postpone(id); else if (it.col === 'plustard') R.unpostpone(id); set(id, MARK_OF[col]) }
    if (col === 'fait') say('Bien joué ! La carte s’effacera toute seule dans 24 h.') }
  const total = items.length, done = items.filter((x) => x.col === 'fait').length
  const left = items.filter((x) => x.col === 'afaire' || x.col === 'encours').reduce((s, x) => s + (x.min ?? 10), 0)
  const submit = () => { if (!draft.t.trim()) return; add(draft.t.trim(), draft.who); setDraft({ t: '', who: draft.who }); setAdding(false) }

  return (
    <div className="flex flex-col gap-5 pb-10">
      {/* en-tête */}
      <div className="relative grid items-center gap-4 overflow-hidden rounded-3xl bg-surface p-5 shadow-card ring-1 ring-line md:grid-cols-[auto_minmax(0,1fr)_auto]">
        <div className="k-float"><Spot k="board" size={96} /></div>
        <div className="flex flex-col gap-1">
          <b className="text-[24px] leading-tight">Tableau des actions</b>
          <span className="max-w-[640px] text-[13.5px] text-muted">Toutes les décisions de « Ta journée » arrivent ici toutes seules. Glisse une carte d’une colonne à l’autre (ou utilise les flèches), ajoute tes propres actions et vois qui fait quoi dans l’équipe.</span>
        </div>
        <div className="flex gap-2">
          {[['Faites', `${done} / ${total}`], ['Temps restant', left ? `≈ ${fmtMin(left)}` : '—']].map(([l, v]) => <span key={l} className="flex flex-col rounded-2xl bg-surface2 px-4 py-2.5"><span className="text-[11px] font-bold uppercase tracking-[.08em] text-muted">{l}</span><b className="tnum text-[20px] leading-tight">{v}</b></span>)}
        </div>
        <div className="h-2.5 overflow-hidden rounded-full bg-surface2 md:col-span-3"><div className="h-full rounded-full bg-gold transition-[width] duration-700" style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>
      </div>

      {/* filtres */}
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap gap-1.5">
          {([{ id: 'all', t: 'Tous les sujets', spot: 'board' as SpotKind }, ...SUBJECTS] as { id: 'all' | Subject; t: string; spot: SpotKind }[]).map((x) => { const n = items.filter((y) => (x.id === 'all' || y.subj === x.id) && y.col !== 'fait').length
            return <button key={x.id} onClick={() => setSubj(x.id)} className={cx('flex h-10 items-center gap-1.5 rounded-full pl-1 pr-3 text-[12.5px] font-semibold transition', subj === x.id ? 'bg-navy text-white' : 'bg-surface shadow-card ring-1 ring-line hover:bg-surface2')}><span className={cx('rounded-full', subj === x.id && 'bg-white/95')}><Spot k={x.spot} size={32} /></span>{x.t}<span className="tnum text-[11px] opacity-70">{n}</span></button> })}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
          <span className="mr-1 text-muted">Qui :</span>
          <button onClick={() => setWho('all')} className={cx('h-8 rounded-full px-3 font-semibold', who === 'all' ? 'bg-navy text-white' : 'bg-surface2 hover:bg-line')}>Toute l’équipe</button>
          {(Object.keys(OWNER) as Who[]).map((w) => <button key={w} onClick={() => setWho(w)} className={cx('flex h-8 items-center gap-1.5 rounded-full pl-1 pr-3 font-semibold', who === w ? 'bg-navy text-white' : 'bg-surface2 hover:bg-line')}><Avatar who={w} size={24} />{OWNER[w].first}<span className="text-[11px] font-normal opacity-70">{OWNER[w].role}</span></button>)}
        </div>
      </div>

      {/* le tableau */}
      <div className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2 lg:mx-0 lg:grid lg:grid-cols-4 lg:overflow-visible lg:px-0">
        {COLS.map((c) => { const all = shown.filter((x) => x.col === c.id), amt = all.reduce((s, x) => s + (x.amount ?? 0), 0), cut = c.id === 'afaire' && !allTodo && all.length > RULES.showTodo, its = cut ? all.slice(0, RULES.showTodo) : all
          return (
            <div key={c.id} onDragOver={(e) => { e.preventDefault(); setOver(c.id) }} onDragLeave={() => setOver((o) => (o === c.id ? null : o))} onDrop={(e) => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain') || drag; if (id) moveTo(id, c.id); setDrag(null); setOver(null) }}
              className={cx('flex w-[82vw] max-w-[340px] shrink-0 snap-start flex-col gap-2.5 rounded-3xl p-2.5 transition lg:w-auto lg:max-w-none', over === c.id && 'ring-2 ring-gold')} style={{ background: c.tint }}>
              <div className="flex items-center gap-2.5 px-1.5 pt-1">
                <Spot k={c.spot} size={46} />
                <span className="flex min-w-0 flex-1 flex-col"><span className="flex items-center gap-2"><b className="text-[15px]">{c.t}</b><span className="tnum rounded-full bg-surface px-2 text-[11.5px] font-bold">{all.length}</span>{c.id === 'encours' && <span className="text-[10.5px] text-muted">max {RULES.wip} / pers.</span>}</span><span className="truncate text-[11.5px] text-muted">{amt ? `${fcfa(amt)} · ` : ''}{c.hint}</span></span>
                {c.id === 'afaire' && <button onClick={() => setAdding((a) => !a)} aria-label="Ajouter une action" title="Ajouter une action" className="flex h-8 w-8 items-center justify-center rounded-full bg-navy text-white hover:brightness-125">{adding ? <X size={15} /> : <Plus size={16} />}</button>}
              </div>
              {c.id === 'afaire' && adding && (
                <div className="k-pop flex flex-col gap-2 rounded-2xl bg-surface p-3 shadow-card ring-1 ring-line">
                  <input autoFocus value={draft.t} onChange={(e) => setDraft({ ...draft, t: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && submit()} placeholder="Ex. Appeler l’agence de Dakar" className="h-10 rounded-xl bg-surface2 px-3 text-[13.5px] outline-none placeholder:text-muted focus:ring-2 focus:ring-gold" />
                  <span className="flex flex-wrap gap-1">{(Object.keys(OWNER) as Who[]).map((w) => <button key={w} onClick={() => setDraft({ ...draft, who: w })} className={cx('flex h-8 items-center gap-1.5 rounded-full pl-1 pr-2.5 text-[12px] font-semibold', draft.who === w ? 'bg-navy text-white' : 'bg-surface2 hover:bg-line')}><Avatar who={w} size={22} />{OWNER[w].first}</button>)}</span>
                  <button onClick={submit} disabled={!draft.t.trim()} className="h-9 rounded-xl bg-gold text-[13px] font-bold text-goldink disabled:opacity-40">Ajouter</button>
                </div>)}
              {its.map((x) => { const S = SUBJ[x.subj], i = ORDER.indexOf(x.col)
                return (
                  <article key={x.id} draggable onDragStart={(e) => { e.dataTransfer.setData('text/plain', x.id); e.dataTransfer.effectAllowed = 'move'; setDrag(x.id) }} onDragEnd={() => { setDrag(null); setOver(null) }}
                    className={cx('k-pop group flex cursor-grab flex-col gap-2 rounded-2xl bg-surface p-3 shadow-card ring-1 ring-line transition hover:-translate-y-0.5 hover:shadow-lg active:cursor-grabbing', drag === x.id && 'opacity-40', x.col === 'fait' && 'opacity-80')}>
                    <div className="flex items-start gap-2.5">
                      <span className="relative shrink-0 rounded-xl" style={{ background: S.tint }}><Spot k={x.spot} size={46} />{x.col === 'fait' && <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-pos text-white"><Check size={12} strokeWidth={3.5} /></span>}</span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="flex items-center gap-1.5"><span className={cx('text-[10.5px] font-bold uppercase tracking-[.1em]', S.ink)}>{x.label}</span>{x.urg !== 'normal' && x.col !== 'fait' && <span className={cx('rounded-full px-1.5 text-[9.5px] font-bold uppercase', URG[x.urg][1])}>{URG[x.urg][0]}</span>}{x.escalated && x.col !== 'fait' && <span title="Elle attend depuis trop longtemps : elle est remontée"><ArrowUpCircle size={13} className="text-warn" /></span>}</span>
                        <b className={cx('text-[13.5px] leading-snug', x.col === 'fait' && 'text-muted line-through decoration-pos/60')}>{x.t}</b>
                      </span>
                      <GripVertical size={16} className="mt-0.5 shrink-0 text-muted/60" />
                    </div>
                    {x.why && x.col !== 'fait' && <span className="line-clamp-2 text-[12px] leading-relaxed text-muted">{x.why}</span>}
                    {x.wait && x.col !== 'fait' && <span className="flex items-center gap-1 self-start rounded-full bg-warn/10 px-2 py-0.5 text-[11px] font-bold text-warn"><Hourglass size={11} />{x.wait}</span>}
                    {x.stale && <span className="flex flex-wrap items-center gap-1.5 rounded-xl bg-surface2 px-2.5 py-2 text-[11.5px]"><b>Toujours utile ?</b><span className="text-muted">Sinon elle partira toute seule dans {Math.max(1, RULES.dropDays - x.age)} j.</span><button onClick={() => keep(x.id)} className="rounded-md bg-surface px-2 py-0.5 font-semibold ring-1 ring-line hover:bg-line">Garder</button><button onClick={() => remove(x.id)} className="rounded-md px-2 py-0.5 font-semibold text-neg hover:bg-neg/10">Retirer</button></span>}
                    <div className="flex items-center gap-2 text-[11.5px] text-muted">
                      <Avatar who={x.who} size={22} /><span className="truncate font-medium text-ink">{OWNER[x.who].first}</span>
                      {x.min ? <span className="flex shrink-0 items-center gap-1"><Clock size={12} />{x.min} min</span> : null}
                      {x.amount ? <b className="tnum ml-auto shrink-0 rounded-md bg-surface2 px-1.5 py-0.5 text-[12px] text-ink">{fcfa(x.amount)}{x.per === 'mois' ? '/mois' : ''}</b> : null}
                    </div>
                    <div className="flex items-center gap-1 border-t border-dashed border-line pt-2">
                      <button disabled={i === 0} onClick={() => moveTo(x.id, ORDER[i - 1])} aria-label="Colonne précédente" className="flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-surface2 hover:text-ink disabled:opacity-30"><ArrowLeft size={14} /></button>
                      <button disabled={i === ORDER.length - 1} onClick={() => moveTo(x.id, ORDER[i + 1])} aria-label="Colonne suivante" className="flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-surface2 hover:text-ink disabled:opacity-30"><ArrowRight size={14} /></button>
                      {x.col !== 'fait' && <button onClick={() => moveTo(x.id, 'fait')} className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11.5px] font-semibold text-pos hover:bg-pos/10"><Check size={13} strokeWidth={2.6} />Fait</button>}
                      {x.custom ? <button onClick={() => remove(x.id)} aria-label="Supprimer" className="ml-auto flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-neg/10 hover:text-neg"><Trash2 size={13} /></button>
                        : x.to && <Link to={x.to} className="ml-auto inline-flex h-7 min-w-0 items-center gap-1 rounded-lg bg-navy px-2 text-[11.5px] font-semibold text-white hover:brightness-125"><span className="truncate">{x.cta}</span><ArrowRight size={12} className="shrink-0" /></Link>}
                    </div>
                  </article>) })}
              {cut && <button onClick={() => setAllTodo(true)} className="flex items-center justify-center gap-1.5 rounded-2xl bg-surface/70 py-2.5 text-[12.5px] font-semibold hover:bg-surface">Voir les {all.length - its.length} moins urgentes<ChevronDown size={14} /></button>}
              {c.id === 'afaire' && allTodo && all.length > RULES.showTodo && <button onClick={() => setAllTodo(false)} className="rounded-2xl py-2 text-[12px] font-semibold text-muted hover:bg-surface/70">Ne garder que les {RULES.showTodo} plus urgentes</button>}
              {!its.length && <div className="flex flex-col items-center gap-1 rounded-2xl bg-surface/60 px-3 py-6 text-center text-[12px] text-muted [background-image:linear-gradient(90deg,rgb(var(--muted)/.35)_50%,transparent_0),linear-gradient(90deg,rgb(var(--muted)/.35)_50%,transparent_0)] [background-position:top,bottom] [background-repeat:repeat-x] [background-size:10px_1.5px]">{c.empty}</div>}
            </div>) })}
      </div>
      {/* les règles qui évitent l'empilement */}
      <div className="flex flex-col gap-3 rounded-3xl bg-surface2/70 p-5">
        <span className="flex items-center gap-2"><Sparkles size={17} className="text-accent" /><b className="text-[15px]">Les règles qui empêchent les actions de s’empiler</b></span>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
          {[[ArrowUpCircle, 'Ce qui attend remonte', `Une action qui attend ${RULES.escalateDays} jours monte d’un cran d’urgence. À ${RULES.urgentDays} jours, elle devient urgente.`],
            [Hourglass, `${RULES.maxPostpone} reports maximum`, 'Après 2 « Plus tard », il faut la faire ou la confier à quelqu’un.'],
            [UserRound, `${RULES.wip} en cours par personne`, 'On termine avant de commencer autre chose. Les cartes ne restent pas bloquées.'],
            [Check, 'Le fait s’efface', `Une action faite disparaît au bout de ${RULES.doneHours} h. Le tableau reste léger.`],
            [Trash2, 'Les oubliées partent', `Une action perso qui ne bouge pas depuis ${RULES.staleDays} jours te demande « toujours utile ? ». À ${RULES.dropDays} jours, elle est retirée.`]].map(([I, t, d]: any) => (
            <span key={t} className="flex flex-col gap-1.5 rounded-2xl bg-surface p-3.5"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-goldsoft text-accent"><I size={18} /></span><b className="text-[13.5px]">{t}</b><span className="text-[12px] leading-relaxed text-muted">{d}</span></span>))}
        </div>
      </div>
      {toast && <div className="fixed inset-x-0 bottom-6 z-50 flex justify-center px-4"><div role="status" className="k-pop flex max-w-[560px] items-center gap-2 rounded-2xl bg-navy px-4 py-3 text-[13px] font-medium text-white shadow-2xl"><Sparkles size={16} className="shrink-0 text-gold" />{toast}</div></div>}
    </div>)
}
