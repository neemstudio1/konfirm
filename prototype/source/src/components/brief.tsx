import { useEffect, useMemo, useState } from 'react'
import { useApp, useCat } from '../store'
import { Brief, Decision, computeBrief } from '../lib/insights'
import { TIERS, tierOf } from '../pages/Forecast'
import { compact } from './viz'

export function useBrief(): Brief {
  const { cat, ix } = useCat()
  const { state, filters } = useApp()
  const goals = state.settings.goals ?? { conf: 75, deliv: 65 }
  return useMemo(() => computeBrief(cat, ix, state.orders, { stores: filters.stores, markets: filters.markets, niches: filters.niches }, goals), [cat, ix, state.orders, filters.stores, filters.markets, filters.niches, goals])
}

// décisions faites ou reportées : gardées pour la journée (dans le navigateur ; en base dans la vraie app)
const dayKey = () => { const d = new Date(); return `konfirm.today.${d.getFullYear()}-${d.getMonth()}-${d.getDate()}` }
export type Mark = 'fait' | 'demain' | 'encours'
export function useDayMarks() {
  const read = () => { try { return JSON.parse(localStorage.getItem(dayKey()) || '{}') as Record<string, Mark> } catch { return {} } }
  const [m, setM] = useState<Record<string, Mark>>(read)
  useEffect(() => { const h = () => setM(read()); window.addEventListener('konfirm-today', h); return () => window.removeEventListener('konfirm-today', h) }, [])
  const set = (id: string, v: Mark | null) => { const n = { ...read() }; if (v) n[id] = v; else delete n[id]; try { localStorage.setItem(dayKey(), JSON.stringify(n)) } catch { /* */ } setM(n); window.dispatchEvent(new Event('konfirm-today')) }
  return { marks: m, set }
}

export const fcfa = (n: number) => `${compact(Math.round(n))} F`
export const amountLabel = (d: { amount: number; per: string }) => !d.amount ? '' : d.per === 'mois' ? `≈ ${fcfa(d.amount)} / mois` : `${fcfa(d.amount)} en jeu`
export const palier = (monthly: number) => { const i = tierOf(monthly), cur = i >= 0 ? TIERS[i] : null, next = TIERS[i + 1] ?? null; return { i, cur, next } }

// ---- message WhatsApp du matin
export type Role = 'patron' | 'pub' | 'logistique' | 'confirmation'
export const ROLE_LABEL: Record<Role, string> = { patron: 'Brief complet', pub: 'Pub et créas', logistique: 'Stock, expéditions, agences', confirmation: 'Confirmation et commandes' }
const KIND_ROLE: Record<Decision['kind'], Role[]> = { pub: ['pub'], crea: ['pub'], saisie: ['pub'], reversement: ['logistique'], stock: ['logistique'], reception: ['logistique'], humain: ['confirmation'], decouvert: [], test: ['pub'] }
const NUM = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣']
const signed = (n: number) => `${n >= 0 ? '+' : '−'}${fcfa(Math.abs(n))}`
export function morningMessage(b: Brief, name: string, role: Role, minAmount: number, max = 3) {
  const d = new Date(b.t0).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
  const list = b.decisions.filter((x) => (role === 'patron' || KIND_ROLE[x.kind].includes(role)) && (x.amount >= minAmount || x.urg === 'urgent' || !x.amount))
  const top = list.slice(0, max), stake = list.reduce((s, x) => s + x.amount, 0)
  const dv = b.dayBefore.profit ? (b.yest.profit - b.dayBefore.profit) / Math.abs(b.dayBefore.profit) : null
  const lines: string[] = [`☀️ *Bonjour ${name}* — ${d}`, '']
  if (role === 'patron') {
    lines.push(`💰 Hier : *${signed(b.yest.profit)}* de bénéfice${dv !== null ? ` (${dv >= 0 ? '▲' : '▼'} ${Math.round(Math.abs(dv) * 100)} %)` : ''}`)
    lines.push(`📅 7 derniers jours : *${signed(b.w7.profit)}*`)
    lines.push('')
  }
  if (role === 'pub') lines.push(`📣 CPA moyen sur 28 jours : *${fcfa(b.cpa)}* (max ${fcfa(b.mU)})`, '')
  if (role === 'confirmation') lines.push(`📞 Confirmation sur 28 jours : *${Math.round(b.conf * 100)} %*`, '')
  if (role === 'logistique') { const s = b.links.find((l) => l.id === 'stock')!, c = b.links.find((l) => l.id === 'cash')!; lines.push(`📦 Stock : ${s.v} de couverture · ${s.target}`, `🏦 ${c.v} chez les agences`, '') }
  if (top.length) {
    lines.push(`*${list.length} décision${list.length > 1 ? 's' : ''} aujourd’hui*${stake ? ` · ${fcfa(stake)} en jeu` : ''}`)
    top.forEach((x, i) => lines.push(`${NUM[i]} ${x.t}${x.amount ? ` — ${amountLabel(x)}` : ''}`))
    if (list.length > top.length) lines.push(`… et ${list.length - top.length} autre${list.length - top.length > 1 ? 's' : ''} dans Konfirm`)
  } else lines.push('✅ Rien d’urgent aujourd’hui. Belle journée !')
  if (role === 'patron') { const w = b.ranked[0]; lines.push('', `🔗 Frein n°1 : *${w.t}* (${w.v}, ${w.target})`) }
  if (top.length) lines.push('', 'Réponds 1, 2 ou 3 pour le détail.')
  return lines.join('\n')
}
export function wednesdayMessage(b: Brief, name: string) {
  const s = b.decisions.find((x) => x.kind === 'saisie')
  return [`📝 *${name}, c’est mercredi : on clôture la semaine*`, '', s ? `• ${s.t}` : '• Pub de la semaine : déjà saisie ✅', '• Frais de la semaine (créas, apps, salaires)', '• Reversements reçus des agences', '', '⏱️ Environ 20 minutes. Ensuite le rapport de la semaine part tout seul.'].join('\n')
}
