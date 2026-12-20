// Appels IA : un agent vocal (ex. ElevenLabs Agents) appelle le client sur WhatsApp ou sur son numéro.
// Tarifs relevés le 2 décembre 2026 (sources dans la réponse au client) — à revérifier avant lancement.
import { CMAP, Order } from './mock'

export type CallChannel = 'whatsapp' | 'phone'
export type CallResult = 'confirmee' | 'annulee' | 'reportee' | 'pas_reponse' | 'messagerie' | 'rappel' | 'sans_permission'
export type Call = {
  id: string; orderId: string; at: number; channel: CallChannel; dur: number; result: CallResult; cost: number; lang: string
  transcript: { who: 'agent' | 'client'; text: string }[]; summary: string
}
export type LiveCall = { id: string; orderId: string; channel: CallChannel; stage: 'permission' | 'ring' | 'talk' | 'done'; startedAt: number; result?: CallResult }

export const USD_XOF = 570 // taux indicatif, à brancher sur un vrai taux
export const VOICE_AI_USD = 0.08 // ElevenLabs Agents, par minute de conversation (hors LLM)
// Meta, appel WhatsApp sortant, par minute (relevé Twilio) : « Rest of Africa » 0,0103 $, RD Congo (« Other ») 0,0132 $
export const WA_USD: Record<string, number> = { CD: 0.0132 }
export const waRate = (c: string) => WA_USD[c] ?? 0.0103
// Appel classique vers un mobile, par minute (grille publique Twilio). null = pas relevé, à demander au fournisseur.
export const PHONE_USD: Record<string, number | null> = { CI: 0.726, SN: 0.6581, BF: 0.6869, CD: 0.8652, CG: 1.2677, GA: 1.0428, CF: 1.4406 }
export const phoneRate = (c: string) => PHONE_USD[c] ?? null

export const RESULT: Record<CallResult, { label: string; tone: 'pos' | 'neg' | 'warn' | 'info' | 'muted' }> = {
  confirmee: { label: 'Confirmée', tone: 'pos' },
  annulee: { label: 'Annulée', tone: 'neg' },
  reportee: { label: 'Reportée', tone: 'warn' },
  rappel: { label: 'Rappel demandé', tone: 'info' },
  pas_reponse: { label: 'Pas de réponse', tone: 'muted' },
  messagerie: { label: 'Messagerie', tone: 'muted' },
  sans_permission: { label: 'Appel WhatsApp refusé', tone: 'warn' },
}

export const LANGS: { k: string; l: string; s: 'ok' | 'test' | 'partner' }[] = [
  { k: 'fr', l: 'Français', s: 'ok' }, { k: 'en', l: 'Anglais', s: 'ok' }, { k: 'ar', l: 'Arabe · darija', s: 'test' },
  { k: 'sw', l: 'Swahili', s: 'ok' }, { k: 'ha', l: 'Haoussa', s: 'ok' }, { k: 'wo', l: 'Wolof', s: 'test' }, { k: 'ln', l: 'Lingala', s: 'test' },
  { k: 'bm', l: 'Bambara · dioula', s: 'partner' },
]
export const langFor = (c: string, h: number) => (c === 'SN' && h % 3 === 0 ? 'Wolof' : c === 'KE' ? 'Swahili' : c === 'MA' ? 'Darija' : c === 'ZM' ? 'Anglais' : c === 'CD' && h % 4 === 0 ? 'Lingala' : 'Français')

const hash = (s: string) => { let h = 7; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) % 100_003; return h }
export const costOf = (country: string, ch: CallChannel, dur: number) => {
  if (dur <= 0) return 0
  const tel = ch === 'whatsapp' ? waRate(country) : phoneRate(country) ?? 0.75
  return Math.round((dur / 60) * (tel + VOICE_AI_USD) * USD_XOF)
}

export function transcriptFor(o: Order, r: CallResult): { t: Call['transcript']; s: string } {
  const first = o.name.split(' ')[0]
  const city = o.area.split(',')[0]
  const amount = `${Math.round(o.amountXof).toLocaleString('fr-FR')} francs`
  const open = { who: 'agent' as const, text: `Bonjour ${first}, ici Awa de la boutique, je vous appelle pour votre commande de ${o.qty > 1 ? `${o.qty} ` : ''}${o.product.name.toLowerCase()}. Vous avez deux minutes ?` }
  if (r === 'pas_reponse' || r === 'messagerie' || r === 'sans_permission') return { t: [], s: r === 'messagerie' ? 'Messagerie : l’agent a laissé un court message et renvoie un WhatsApp.' : r === 'sans_permission' ? 'Le client n’a pas autorisé les appels WhatsApp : bascule sur appel téléphonique si activé.' : 'Pas de réponse après 30 secondes de sonnerie. Nouvel essai programmé.' }
  if (r === 'confirmee') return { s: `Commande confirmée. Livraison demain à ${city}, ${amount} à payer en espèces. Point de repère noté.`, t: [open,
    { who: 'client', text: 'Oui oui, c’est moi. Je n’avais pas vu le message.' },
    { who: 'agent', text: `Pas de souci. Je confirme : livraison à ${city}, ${amount} à payer à la réception. C’est bon pour vous ?` },
    { who: 'client', text: 'C’est bon. Le livreur peut venir demain matin ?' },
    { who: 'agent', text: 'Oui, demain matin. Vous avez un point de repère pour le livreur ?' },
    { who: 'client', text: 'Derrière la pharmacie, le portail bleu.' },
    { who: 'agent', text: 'Parfait, c’est noté. Le livreur vous appellera avant de passer. Merci et bonne journée !' }] }
  if (r === 'annulee') return { s: 'Annulée : le client dit ne plus en avoir besoin. Motif enregistré, aucune relance.', t: [open,
    { who: 'client', text: 'Ah non, finalement je n’en veux plus. J’ai trouvé ailleurs.' },
    { who: 'agent', text: 'D’accord, je comprends. Je peux vous proposer la livraison gratuite si vous changez d’avis ?' },
    { who: 'client', text: 'Non merci, c’est gentil.' },
    { who: 'agent', text: 'Très bien, j’annule la commande. Bonne journée !' }] }
  if (r === 'reportee') return { s: 'Reportée : le client voyage, livraison à caler à son retour. Relance programmée.', t: [open,
    { who: 'client', text: 'Oui c’est moi, mais je suis en déplacement jusqu’à samedi.' },
    { who: 'agent', text: 'Pas de problème. On peut livrer lundi, ça vous va ?' },
    { who: 'client', text: 'Lundi c’est bien.' },
    { who: 'agent', text: 'C’est noté pour lundi. Je vous envoie un rappel sur WhatsApp la veille.' }] }
  return { s: 'Le client est occupé et demande à être rappelé après 18 h.', t: [open,
    { who: 'client', text: 'Je suis au travail là, rappelez-moi le soir.' },
    { who: 'agent', text: 'Bien sûr, je vous rappelle après 18 h. Bonne journée !' }] }
}

export function genCalls(orders: Order[]): Call[] {
  const out: Call[] = []
  orders.forEach((o) => {
    const h = hash(o.id)
    const age = Date.now() - o.createdAt
    const keep = o.status === 'injoignable' ? h % 100 < 85 : h % 100 < 16
    if (age < 3_600_000 || !keep || ['nouvelle', 'contactee', 'discussion'].includes(o.status)) return
    const channel: CallChannel = o.motif === 'sans_whatsapp' || h % 5 === 0 ? 'phone' : 'whatsapp'
    let result: CallResult =
      o.status === 'injoignable' ? (h % 3 === 0 ? 'messagerie' : 'pas_reponse')
      : o.status === 'annulee' ? 'annulee' : o.status === 'reportee' ? 'reportee' : o.status === 'a_traiter' || h % 9 === 0 ? 'rappel' : 'confirmee'
    if (channel === 'whatsapp' && result === 'messagerie') result = 'pas_reponse' // pas de messagerie sur WhatsApp
    if (channel === 'whatsapp' && result === 'pas_reponse' && h % 3 === 0) result = 'sans_permission'
    const dur = ['pas_reponse', 'sans_permission'].includes(result) ? 0 : result === 'messagerie' ? 18 : result === 'confirmee' ? 55 + (h % 60) : result === 'rappel' ? 20 + (h % 15) : 35 + (h % 40)
    const { t, s } = transcriptFor(o, result)
    const d = new Date(o.createdAt + (2 + (h % 20)) * 900_000)
    if (d.getHours() < 9) d.setHours(9, h % 60)
    if (d.getHours() >= 20) { d.setDate(d.getDate() + 1); d.setHours(9 + (h % 3), h % 60) }
    out.push({ id: `C-${o.id}`, orderId: o.id, at: d.getTime(), channel, dur, result, cost: costOf(o.country, channel, dur), lang: langFor(o.country, h), transcript: t, summary: s })
  })
  return out.filter((c) => c.at <= Date.now()).sort((a, b) => b.at - a.at)
}

export const fmtDur = (s: number) => (s <= 0 ? '—' : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}`)
export const marketName = (c: string) => CMAP[c]?.n || c
