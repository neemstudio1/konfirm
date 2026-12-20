// Calculs d'analyse partagés : tableau de bord, page Performance et assistant IA.
import { CMAP, COUNTRIES, MOTIFS, Order, SMAP, STORES } from '../data/mock'

// Commandes assez anciennes pour que la livraison soit terminée (sinon le taux de livraison paraît en chute)
export const matured = (list: Order[], days = 3) => list.filter((o) => Date.now() - o.createdAt > days * 86_400_000)

export const CONFIRMED = ['confirmee', 'envoyee', 'en_livraison', 'livree', 'refusee']
const DAY = 86_400_000

export type Rates = {
  n: number; conf: number; deliv: number; refused: number; unr: number; cancel: number; todo: number
  confR: number; delivR: number; delivConfR: number; unrR: number; cancelR: number; ca: number; medianReplyMin: number | null
}

export function rates(list: Order[]): Rates {
  list = list.filter((o) => !o.test) // les commandes de test (produit sans stock) ne comptent pas dans les taux
  const n = list.length || 1
  const conf = list.filter((o) => CONFIRMED.includes(o.status)).length
  const deliv = list.filter((o) => o.status === 'livree').length
  const refused = list.filter((o) => o.status === 'refusee').length
  const unr = list.filter((o) => o.status === 'injoignable').length
  const cancel = list.filter((o) => o.status === 'annulee').length
  const todo = list.filter((o) => o.status === 'a_traiter').length
  const replies = list.map((o) => { const m = o.messages.find((x) => x.who === 'client'); return m ? (m.at - o.createdAt) / 60000 : null }).filter((x) => x !== null && x >= 0).sort((a, b) => a! - b!) as number[]
  return {
    n: list.length, conf, deliv, refused, unr, cancel, todo,
    confR: (conf / n) * 100, delivR: (deliv / (conf || 1)) * 100, delivConfR: (deliv / ((deliv + refused) || 1)) * 100,
    unrR: (unr / n) * 100, cancelR: (cancel / n) * 100,
    ca: list.filter((o) => o.status === 'livree').reduce((s, o) => s + o.amountXof, 0),
    medianReplyMin: replies.length ? Math.round(replies[Math.floor(replies.length / 2)]) : null,
  }
}

export function motifs(list: Order[]) {
  const m: Record<string, number> = {}
  list.filter((o) => ['annulee', 'injoignable', 'refusee'].includes(o.status)).forEach((o) => { const k = o.motif || 'autre'; m[k] = (m[k] || 0) + 1 })
  const total = Object.values(m).reduce((a, b) => a + b, 0) || 1
  return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ key: k, label: MOTIFS[k] || 'Autre', n: v, pct: (v / total) * 100 }))
}

export const isoWeek = (t: number) => {
  const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7))
  const w1 = new Date(d.getFullYear(), 0, 4)
  return 1 + Math.round(((d.getTime() - w1.getTime()) / DAY - 3 + ((w1.getDay() + 6) % 7)) / 7)
}
const sod = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime() }
const monday = (t: number) => sod(t) - ((new Date(t).getDay() + 6) % 7) * DAY

export type Bucket = { key: number; label: string; from: number; to: number }
export function buckets(from: number, to: number, gran: 'day' | 'week'): Bucket[] {
  const end = Math.min(to, Date.now())
  const out: Bucket[] = []
  if (gran === 'day') {
    for (let t = sod(from); t <= end; t += DAY) out.push({ key: t, label: new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }), from: t, to: t + DAY - 1 })
  } else {
    for (let t = monday(from); t <= end; t += 7 * DAY) out.push({ key: t, label: `S${isoWeek(t)}`, from: t, to: t + 7 * DAY - 1 })
  }
  return out
}

export function series(list: Order[], bs: Bucket[]) {
  return bs.map((b) => {
    const r = rates(list.filter((o) => o.createdAt >= b.from && o.createdAt <= b.to))
    return { label: b.label, n: r.n, confR: r.n ? +r.confR.toFixed(1) : null, delivR: r.n ? +r.delivR.toFixed(1) : null, unrR: r.n ? +r.unrR.toFixed(1) : null, delivConfR: r.deliv + r.refused ? +r.delivConfR.toFixed(1) : null }
  })
}

export type MarketStat = ReturnType<typeof marketStats>[number]
export function marketStats(cur: Order[], prev: Order[]) {
  return COUNTRIES.map((c) => {
    const l = cur.filter((o) => o.country === c.c)
    const p = prev.filter((o) => o.country === c.c)
    const r = rates(l), rp = rates(p)
    const m = motifs(l)
    return { code: c.c, name: c.n, r, prev: rp, dConf: rp.n >= 5 ? r.confR - rp.confR : null, dDeliv: rp.n >= 5 ? r.delivR - rp.delivR : null, topMotif: m[0] || null, list: l }
  }).filter((x) => x.r.n > 0).sort((a, b) => b.r.n - a.r.n)
}

export const fmtPct = (v: number | null | undefined, d = 1) => (v === null || v === undefined || isNaN(v) ? '—' : `${v.toFixed(d).replace('.', ',')} %`)
export const fmtPts = (v: number | null) => (v === null ? '—' : `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1).replace('.', ',')} pts`)

export function hours(list: Order[]) {
  const h = Array(24).fill(0).map((_, i) => ({ h: i, n: 0, conf: 0 }))
  list.forEach((o) => { const x = h[new Date(o.createdAt).getHours()]; x.n++; if (CONFIRMED.includes(o.status)) x.conf++ })
  return h
}

export function creatives(list: Order[]) {
  const m: Record<string, Order[]> = {}
  list.forEach((o) => ((m[`${o.store}|${o.creative}`] ||= []).push(o)))
  return Object.entries(m).map(([k, l]) => {
    const [store, name] = k.split('|')
    const r = rates(l)
    const prix = l.filter((o) => o.motif === 'prix').length / (l.length || 1) * 100
    const fake = l.filter((o) => ['pas_commande', 'numero_invalide'].includes(o.motif || '')).length / (l.length || 1) * 100
    return { name, store: SMAP[store]?.name || store, n: l.length, confR: r.confR, delivR: r.delivR, prix, fake }
  }).filter((x) => x.n >= 3).sort((a, b) => b.n - a.n)
}

// ------------------------------------------------------------------ contexte pour l'assistant
export function snapshot(cur: Order[], prev: Order[], period: string, filterLabel: string, goals: { conf: number; deliv: number }) {
  const r = rates(cur), rp = rates(prev)
  const ms = marketStats(cur, prev)
  return {
    periode: period, filtres: filterLabel, objectifs: { taux_confirmation: goals.conf, taux_livraison: goals.deliv },
    global: summarize(r), periode_precedente: summarize(rp),
    marches: ms.map((m) => ({ code: m.code, pays: m.name, ...summarize(m.r), variation_confirmation_pts: round(m.dConf), variation_livraison_pts: round(m.dDeliv), motif_principal: m.topMotif?.label || null })),
    motifs_echec: motifs(cur).slice(0, 6).map((m) => ({ motif: m.label, part_pct: round(m.pct), nb: m.n })),
  }
}
const round = (v: number | null) => (v === null ? null : Math.round(v * 10) / 10)
function summarize(r: Rates) {
  return { commandes: r.n, confirmees: r.conf, livrees: r.deliv, refusees_porte: r.refused, injoignables: r.unr, annulees: r.cancel, a_traiter: r.todo,
    taux_confirmation_pct: round(r.confR), taux_livraison_pct: round(r.delivR), taux_livraison_sur_confirmees_pct: round(r.delivConfR), taux_injoignables_pct: round(r.unrR),
    delai_reponse_client_median_min: r.medianReplyMin, ca_livre_fcfa: Math.round(r.ca) }
}

export function marketDetail(code: string, cur: Order[], prev: Order[]) {
  const l = cur.filter((o) => o.country === code)
  const p = prev.filter((o) => o.country === code)
  const hs = hours(l).filter((x) => x.n >= 2).map((x) => ({ heure: x.h, commandes: x.n, taux_confirmation_pct: round((x.conf / x.n) * 100) }))
  return {
    pays: CMAP[code]?.n, code, fuseau: CMAP[code]?.tzL, actuel: summarize(rates(l)), precedent: summarize(rates(p)),
    motifs_echec: motifs(l).map((m) => ({ motif: m.label, nb: m.n, part_pct: round(m.pct) })),
    par_boutique: STORES.filter((s) => s.markets.includes(code)).map((s) => ({ boutique: s.name, ...summarize(rates(l.filter((o) => o.store === s.id))) })).filter((x) => x.commandes),
    heures: hs, creas: creatives(l).slice(0, 6).map((c) => ({ crea: c.name, boutique: c.store, commandes: c.n, taux_confirmation_pct: round(c.confR), prix_conteste_pct: round(c.prix), faux_clients_pct: round(c.fake) })),
  }
}

// ------------------------------------------------------------------ analyse locale (sans IA), utilisée hors ligne
export function localAnswer(question: string, cur: Order[], prev: Order[], goals: { conf: number; deliv: number }): string {
  const q = question.toLowerCase()
  const ms = marketStats(cur, prev)
  const r = rates(cur), rp = rates(prev)
  const found = COUNTRIES.find((c) => q.includes(c.n.toLowerCase()) || q.includes(c.n.toLowerCase().split(' ')[0]) || new RegExp(`\\b${c.c.toLowerCase()}\\b`).test(q))
  if (found) {
    const m = ms.find((x) => x.code === found.c)
    if (!m) return `Aucune commande pour ${found.n} avec les filtres actuels.`
    const ac = m.r.confR >= goals.conf ? 'au-dessus' : 'en dessous'
    const mot = motifs(m.list).slice(0, 3).map((x) => `${x.label} (${fmtPct(x.pct, 0)})`).join(', ')
    const acts: string[] = []
    const top = motifs(m.list)[0]?.key
    if (top === 'pas_reponse') acts.push('Avancer la 1re relance à T+1 h et tester un message plus court avec un seul bouton.')
    if (top === 'sans_whatsapp' || top === 'numero_invalide') acts.push('Activer le repli SMS et vérifier le format du numéro dans le formulaire Shopify (indicatif pré-rempli).')
    if (top === 'prix') acts.push('Aligner le prix de la créa et celui de la page produit, ou afficher le prix total dans le formulaire.')
    if (top === 'pas_commande') acts.push('Ajouter une case « je confirme ma commande » au formulaire et exclure les audiences qui génèrent des faux numéros.')
    if (top === 'refus_porte' || top === 'absent') acts.push('Envoyer le message « livreur en route » le jour J et demander la position GPS.')
    acts.push('Comparer les heures de commande : relancer dans les créneaux où ce marché répond le plus.')
    return `**${found.n}** · ${m.r.n} commandes\n- Confirmation : **${fmtPct(m.r.confR)}** (${fmtPts(m.dConf)} vs période précédente), ${ac} de l’objectif de ${goals.conf} %.\n- Livraison : **${fmtPct(m.r.delivR)}** des commandes, ${fmtPct(m.r.delivConfR)} des colis remis.\n- Injoignables : ${fmtPct(m.r.unrR)}.\n\n**Principaux motifs d’échec** : ${mot || 'aucun'}.\n\n**Pistes**\n${acts.slice(0, 3).map((a) => `- ${a}`).join('\n')}`
  }
  if (/(pire|moins bien|probl|faible|bas)/.test(q)) {
    const worst = [...ms].filter((m) => m.r.n >= 8).sort((a, b) => a.r.confR - b.r.confR).slice(0, 3)
    return `**Marchés les plus faibles** (au moins 8 commandes)\n${worst.map((m) => `- **${m.name}** : ${fmtPct(m.r.confR)} de confirmation, ${fmtPct(m.r.unrR)} d’injoignables, motif n° 1 : ${m.topMotif?.label || '—'}`).join('\n')}\n\nDemande-moi « Que se passe-t-il au ${worst[0]?.name} ? » pour le détail et des pistes.`
  }
  if (/(livraison|livr)/.test(q)) {
    return `**Livraison** : ${fmtPct(r.delivR)} des commandes confirmées (${fmtPts(r.delivR - rp.delivR)}), ${fmtPct(r.delivConfR)} des colis remis au livreur.\n\n**Pistes**\n- Demander la position GPS à chaque confirmation (les adresses floues font échouer la livraison).\n- Message « livreur en route » le jour J.\n- Rappel la veille pour les livraisons reportées.\n- Surveiller les livreurs avec le plus de refus (page Livraisons).`
  }
  const best = [...ms].filter((m) => m.r.n >= 8).sort((a, b) => b.r.confR - a.r.confR)[0]
  const worst = [...ms].filter((m) => m.r.n >= 8).sort((a, b) => a.r.confR - b.r.confR)[0]
  return `**Résumé** · ${r.n} commandes\n- Confirmation : **${fmtPct(r.confR)}** (${fmtPts(rp.n ? r.confR - rp.confR : null)}), objectif ${goals.conf} %.\n- Livraison : **${fmtPct(r.delivR)}** (${fmtPts(rp.n ? r.delivR - rp.delivR : null)}).\n- Injoignables : ${fmtPct(r.unrR)}.\n\nMeilleur marché : **${best?.name}** (${fmtPct(best?.r.confR)}). Le plus en retard : **${worst?.name}** (${fmtPct(worst?.r.confR)}).\nMotif d’échec n° 1 : ${motifs(cur)[0]?.label || '—'}.`
}
