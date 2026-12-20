// Ce qui est partagé entre « Ta journée » et le tableau Kanban des actions
import { useEffect, useState } from 'react'
import { TEAM } from '../data/mock'
import { Decision } from '../lib/insights'
import { SpotKind } from './spots'

export type Subject = 'argent' | 'pub' | 'stock' | 'commandes' | 'perso'
export const KIND: Record<Decision['kind'], { l: string; spot: SpotKind; subj: Subject }> = {
  pub: { l: 'Pub', spot: 'megaphone', subj: 'pub' }, crea: { l: 'Créa', spot: 'film', subj: 'pub' }, saisie: { l: 'Saisie', spot: 'clipboard', subj: 'pub' },
  reversement: { l: 'Argent', spot: 'truckCoins', subj: 'argent' }, decouvert: { l: 'Argent', spot: 'wallet', subj: 'argent' },
  stock: { l: 'Stock', spot: 'boxes', subj: 'stock' }, reception: { l: 'Réception', spot: 'boxCheck', subj: 'stock' },
  humain: { l: 'Confirmation', spot: 'chat', subj: 'commandes' }, test: { l: 'Tests', spot: 'flask', subj: 'commandes' },
}
export const SUBJECTS: { id: Subject; t: string; spot: SpotKind; tint: string; ink: string }[] = [
  { id: 'argent', t: 'Argent', spot: 'truckCoins', tint: 'rgb(var(--gold) / .16)', ink: 'text-accent' },
  { id: 'pub', t: 'Pub et créas', spot: 'megaphone', tint: 'rgb(var(--neg) / .09)', ink: 'text-neg' },
  { id: 'stock', t: 'Stock et expéditions', spot: 'boxes', tint: 'rgb(var(--c1) / .10)', ink: 'text-c1' },
  { id: 'commandes', t: 'Commandes et tests', spot: 'chat', tint: 'rgb(var(--c2) / .11)', ink: 'text-c2' },
  { id: 'perso', t: 'Tes actions à toi', spot: 'clipboard', tint: 'rgb(var(--pos) / .10)', ink: 'text-pos' },
]
export const SUBJ = Object.fromEntries(SUBJECTS.map((s) => [s.id, s])) as Record<Subject, (typeof SUBJECTS)[number]>
export const MIN: Record<Decision['kind'], number> = { pub: 5, crea: 30, reversement: 5, stock: 10, humain: 20, saisie: 15, test: 10, reception: 5, decouvert: 5 }
const byRole = (r: string) => TEAM.find((m) => m.role === r) ?? TEAM[0]
export type Who = Decision['who']
export const OWNER: Record<Who, { name: string; first: string; ini: string; role: string; hue: number }> = {
  patron: { name: `${TEAM[0].name} (toi)`, first: TEAM[0].name, ini: TEAM[0].ini, role: 'Argent et tests', hue: 45 },
  pub: { name: byRole('Media buyer').name, first: byRole('Media buyer').name.split(' ')[0], ini: byRole('Media buyer').ini, role: 'Pub et créas', hue: 350 },
  logistique: { name: byRole('Coordinateur 3PL').name, first: byRole('Coordinateur 3PL').name.split(' ')[0], ini: byRole('Coordinateur 3PL').ini, role: 'Stock et agences', hue: 215 },
  confirmation: { name: byRole('Closeuse').name, first: byRole('Closeuse').name.split(' ')[0], ini: byRole('Closeuse').ini, role: 'Confirmation', hue: 160 },
}
export const URG = { urgent: ['Urgent', 'bg-neg text-white'], important: ['Important', 'bg-warn/15 text-warn'], normal: ['À faire', 'bg-surface2 text-muted'] } as const

export function Avatar({ who, size = 26 }: { who: Who; size?: number }) {
  const o = OWNER[who]
  return <span title={o.name} style={{ width: size, height: size, background: `hsl(${o.hue} 80% 55% / .2)`, color: `hsl(${o.hue} 60% 38%)`, fontSize: size * 0.38 }} className="flex shrink-0 items-center justify-center rounded-full font-extrabold dark:brightness-150">{o.ini}</span>
}
export const fmtMin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}` : `${m} min`)

// actions ajoutées à la main (elles restent d'un jour à l'autre)
export type Col = 'afaire' | 'encours' | 'plustard' | 'fait'
export type Task = { id: string; t: string; who: Who; col: Col; at: number; doneAt?: number; kept?: number }
const TK = 'konfirm.tasks'
export function useTasks() {
  const seed = (): Task[] => { const n = Date.now(); return [
    { id: 'perso-demo-1', t: 'Relancer le fournisseur de Yiwu pour les échantillons', who: 'patron', col: 'afaire', at: n - 6 * 864e5 },
    { id: 'perso-demo-2', t: 'Préparer 3 nouveaux hooks pour la Lampe solaire', who: 'pub', col: 'encours', at: n - 864e5 },
    { id: 'perso-demo-3', t: 'Appeler Dakar Livraison pour les colis en retard', who: 'logistique', col: 'fait', at: n - 2 * 864e5, doneAt: n - 3 * 36e5 },
  ] }
  // nettoyage : faites depuis plus de 7 jours ou oubliées depuis 10 jours → retirées
  const clean = (l: Task[]) => { const n = Date.now(); return l.filter((x) => (x.col === 'fait' ? n - (x.doneAt ?? x.at) < 7 * 864e5 : n - (x.kept ?? x.at) < 10 * 864e5)) }
  const read = (): Task[] => { try { const raw = localStorage.getItem(TK); return clean(raw === null ? seed() : JSON.parse(raw)) } catch { return [] } }
  const [tasks, setT] = useState<Task[]>(read)
  useEffect(() => { const h = () => setT(read()); window.addEventListener('konfirm-tasks', h); return () => window.removeEventListener('konfirm-tasks', h) }, [])
  const save = (n: Task[]) => { try { localStorage.setItem(TK, JSON.stringify(n)) } catch { /* */ } setT(n); window.dispatchEvent(new Event('konfirm-tasks')) }
  return {
    tasks,
    add: (t: string, who: Who) => save([...read(), { id: `perso-${Date.now()}`, t, who, col: 'afaire', at: Date.now() }]),
    move: (id: string, col: Col) => save(read().map((x) => (x.id === id ? { ...x, col, doneAt: col === 'fait' ? Date.now() : undefined } : x))),
    remove: (id: string) => save(read().filter((x) => x.id !== id)),
    keep: (id: string) => save(read().map((x) => (x.id === id ? { ...x, kept: Date.now() } : x))),
  }
}

// ---------- règles anti-empilement ----------
// 1. Une action qui attend monte d'un cran d'urgence (3 jours ou 2 reports), et devient urgente à 5 jours.
// 2. On ne peut pas repousser une décision plus de 2 fois.
// 3. 3 actions en cours au maximum par personne.
// 4. Les actions faites s'effacent au bout de 24 h ; les actions perso oubliées sont signalées à 5 jours et retirées à 10 jours.
export const DAY = 864e5
export const RULES = { escalateDays: 3, urgentDays: 5, maxPostpone: 2, wip: 3, staleDays: 5, dropDays: 10, doneHours: 24, showTodo: 5 }
type Meta = Record<string, { first: number; post: number; lastPost?: string }>
const MK = 'konfirm.actions.meta'
const today = () => new Date().toISOString().slice(0, 10)
// démo : une partie des décisions « attend » déjà depuis quelques jours, pour voir les règles jouer
const demoAge = (id: string) => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 7 < 4 ? 0 : (h % 7) - 1 }
export type Eff = { urg: Decision['urg']; age: number; post: number; escalated: boolean }
export const URG_RANK: Record<Decision['urg'], number> = { urgent: 0, important: 1, normal: 2 }
export function useRanked(ds: Decision[]) {
  const read = (): Meta => { try { return JSON.parse(localStorage.getItem(MK) || '{}') } catch { return {} } }
  const [meta, setMeta] = useState<Meta>(read)
  const save = (m: Meta) => { try { localStorage.setItem(MK, JSON.stringify(m)) } catch { /* */ } setMeta(m); window.dispatchEvent(new Event('konfirm-meta')) }
  const key = ds.map((d) => d.id).join('|')
  useEffect(() => { const m = read(); let ch = false; ds.forEach((d) => { if (!m[d.id]) { m[d.id] = { first: Date.now() - demoAge(d.id) * DAY, post: 0 }; ch = true } }); if (ch) save(m) }, [key])
  useEffect(() => { const h = () => setMeta(read()); window.addEventListener('konfirm-meta', h); return () => window.removeEventListener('konfirm-meta', h) }, [])
  const now = Date.now()
  const info: Record<string, Eff> = {}
  ds.forEach((d) => { const m = meta[d.id], age = m ? Math.floor((now - m.first) / DAY) : 0, post = m?.post ?? 0
    let u = d.urg; if (age >= RULES.urgentDays) u = 'urgent'; else if (age >= RULES.escalateDays || post >= RULES.maxPostpone) u = u === 'normal' ? 'important' : 'urgent'
    info[d.id] = { urg: u, age, post, escalated: u !== d.urg } })
  const sorted = [...ds].sort((a, b) => URG_RANK[info[a.id].urg] - URG_RANK[info[b.id].urg] || info[b.id].age - info[a.id].age || b.amount - a.amount)
  const canPostpone = (id: string) => (meta[id]?.post ?? 0) < RULES.maxPostpone || meta[id]?.lastPost === today()
  const postpone = (id: string) => { const m = read(), x = m[id] ?? { first: Date.now(), post: 0 }; if (x.lastPost !== today()) m[id] = { ...x, post: x.post + 1, lastPost: today() }; save(m) }
  const unpostpone = (id: string) => { const m = read(), x = m[id]; if (x?.lastPost === today()) { m[id] = { ...x, post: Math.max(0, x.post - 1), lastPost: undefined }; save(m) } }
  return { sorted, info, postpone, unpostpone, canPostpone }
}
export const waitLabel = (e?: Eff) => (!e ? '' : e.post >= 2 ? `Repoussée ${e.post} fois` : e.age >= 1 ? `Attend depuis ${e.age} j` : '')
