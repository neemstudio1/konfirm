// Analyses partagées : fatigue pub, réappro, et le « brief » (décisions du jour, maillons faibles, palier)
import { NOW } from '../store'
import { CMAP, DAY_MS, Order, SMAP } from '../data/mock'
import {
  AGG0, Cat, Index, Listing, NW, PREP_DAYS, aggPeriod, agencyOf, allMoves, balance, countryCosts, courierDue, fwdDays, fwdFor, key,
  nicheOk, productPeriod, productWeeks, sumRows, transitUnit, trendOf, weekWeights, WW,
} from '../data/lifecycle'

export type Ok = (l: { store: string; market: string; status: string; productId: string }) => boolean
export type F = { stores: string[]; markets: string[]; niches?: string[] }
export const okFilters = (f: F): Ok => (l) => l.status !== 'test' && (!f.stores.length || f.stores.includes(l.store)) && (!f.markets.length || f.markets.includes(l.market)) && nicheOk(f.niches, l.productId)

// ---- fatigue pub : une ligne par fiche produit × boutique × pays
export function fatigueRows(cat: Cat, ix: Index, ww: WW[], ok: Ok) {
  return cat.listings.filter((l) => ok(l) && (l.status === 'vente' || l.status === 'pause')).map((l) => {
    const wr = productWeeks(cat, ix, l.productId, { pred: (x) => x.id === l.id }).slice(0, NW - 1)
    const s4 = productPeriod(cat, ix, l.productId, { pred: (x) => x.id === l.id }, ww), s2 = sumRows(wr.slice(-2)), sp3 = sumRows(wr.slice(-5, -2))
    const cpaUp = sp3.cpa && s2.cpa ? (s2.cpa - sp3.cpa) / sp3.cpa : 0
    const tr = trendOf(wr.map((r) => r.delivered).concat([0]))
    const max = s4.breakeven
    const lvl = !s4.delivered || !s4.spend ? 'data' : s4.cpa > max ? 'over' : cpaUp > 0.25 && tr.kind === 'baisse' ? 'fatigue' : cpaUp > 0.15 || s2.cpa > max * 0.85 ? 'watch' : 'ok'
    return { l, p: ix.pmap[l.productId], wr, s4, s2, cpaUp, tr, max, lvl }
  }).filter((r) => r.s4.spend > 0 || r.lvl !== 'data')
}

// ---- réappro : une ligne par produit × pays
export function reorderPairs(cat: Cat, ix: Index, ok: Ok, target: number) {
  const seen = new Set<string>()
  return cat.listings.filter((l) => ok(l) && l.status === 'vente').flatMap((l) => { const k = key(l.productId, l.market); if (seen.has(k)) return []; seen.add(k)
    const p = ix.pmap[l.productId], st = Math.max(0, cat.stock[k] ?? 0), d = ix.delivPM(k), avgO = ix.avg3(k)
    const upo = (() => { const w = ix.W.slice(NW - 4, NW - 1); let u = 0, o = 0; cat.listings.filter((x) => key(x.productId, x.market) === k).forEach((x) => w.forEach((ww) => { const r = ix.wk.get(`${x.id}|${ww}`); if (r) { u += r.units; o += r.delivered } })); return o ? u / o : 1 })()
    const speed = avgO * upo // unités par semaine
    const pend = ix.pending(k), route = pend.reduce((s, x) => s + x.units, 0)
    const f = fwdFor(cat, p.origin, l.market, p.mode), lead = (fwdDays(f, p.mode) + PREP_DAYS) / 7
    const cover = speed > 0 ? st / speed : null
    const ruptAt = cover !== null ? NOW + cover * 7 * DAY_MS : null
    const orderBy = ruptAt !== null ? ruptAt - lead * 7 * DAY_MS : null
    const qty = Math.max(0, Math.ceil(speed * (lead + target) - st - route))
    const unitC = p.cost + transitUnit(cat, p, l.market)
    const urg = route > 0 && (cover ?? 99) < lead ? 'route' : orderBy !== null && orderBy <= NOW ? 'now' : orderBy !== null && orderBy <= NOW + 14 * DAY_MS ? 'soon' : 'ok'
    const tr = trendOf(d)
    return [{ k, p, m: l.market, st, speed, route, lead, cover, ruptAt, orderBy, qty: tr.kind === 'baisse' ? Math.round(qty * 0.6) : qty, unitC, urg, f, tr }]
  }).sort((a, b) => (a.orderBy ?? Infinity) - (b.orderBy ?? Infinity))
}

// ---- le brief
export type DKind = 'pub' | 'crea' | 'reversement' | 'stock' | 'humain' | 'saisie' | 'test' | 'reception' | 'decouvert'
export type Decision = { id: string; kind: DKind; t: string; why: string; amount: number; per: 'mois' | 'une fois'; urg: 'urgent' | 'important' | 'normal'; to: string; cta: string; who: 'patron' | 'pub' | 'logistique' | 'confirmation' }
export type Link = { id: 'pub' | 'conf' | 'deliv' | 'cash' | 'stock'; t: string; v: string; target: string; state: 'bon' | 'moyen' | 'faible'; gain: number; per: 'mois' | 'une fois'; detail: string; to: string; plays: string[] }
const fmtD = (t: number) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }).replace('.', '')
const k = (n: number) => Math.round(n).toLocaleString('fr-FR')
const kc = (n: number) => { const a = Math.abs(n); return a >= 1e6 ? `${(n / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} M F` : a >= 1e3 ? `${Math.round(n / 1e3).toLocaleString('fr-FR')} k F` : `${Math.round(n)} F` }

export function computeBrief(cat: Cat, ix: Index, orders: Order[], f: F, goals: { conf: number; deliv: number }) {
  const ok = okFilters(f)
  const okM = (m: string) => !f.markets.length || f.markets.includes(m)
  const okO = (o: Order) => !o.test && (!f.stores.length || f.stores.includes(o.store)) && okM(o.country) && nicheOk(f.niches, o.product.name)
  const day0 = new Date(NOW); day0.setHours(0, 0, 0, 0)
  const t0 = day0.getTime()
  const ww7 = weekWeights(ix, t0 - 7 * DAY_MS, t0 - 1, NOW), ww28 = weekWeights(ix, t0 - 28 * DAY_MS, t0 - 1, NOW)
  const extra = (a: number, b: number) => f.niches?.length ? 0 : Object.entries(countryCosts(cat, a, b)).filter(([m]) => okM(m)).reduce((s, [, x]) => s + x.pubTest + x.charges, 0)
  const profitOf = (ww: WW[], a: number, b: number) => { const g = aggPeriod(cat, ix, ww, () => 'all', ok).all ?? AGG0; return { g, profit: g.margin - g.spend - extra(a, b) } }

  // chiffres de tête
  const yest = profitOf(weekWeights(ix, t0 - DAY_MS, t0 - 1, NOW), t0 - DAY_MS, t0 - 1)
  const dayBefore = profitOf(weekWeights(ix, t0 - 2 * DAY_MS, t0 - DAY_MS - 1, NOW), t0 - 2 * DAY_MS, t0 - DAY_MS - 1)
  const w7 = profitOf(ww7, t0 - 7 * DAY_MS, t0 - 1), w7p = profitOf(weekWeights(ix, t0 - 14 * DAY_MS, t0 - 7 * DAY_MS - 1, NOW), t0 - 14 * DAY_MS, t0 - 7 * DAY_MS - 1)
  const m28 = profitOf(ww28, t0 - 28 * DAY_MS, t0 - 1)
  const monthly = m28.profit * 30 / 28
  const A = m28.g
  const mU = A.delivered ? A.margin / A.delivered : 0 // marge avant pub par commande livrée
  const cpa = A.delivered ? A.spend / A.delivered : 0

  // ---------- décisions
  const D: Decision[] = []
  const fat = fatigueRows(cat, ix, ww7, ok)
  fat.filter((r) => r.lvl === 'over').forEach((r) => { const loss = Math.max(0, (r.s4.cpa - r.max) * r.s4.delivered) / 7
    if (loss < 500) return
    D.push({ id: `pub-${r.l.id}`, kind: 'pub', who: 'pub', t: `Baisse ou coupe la pub de ${r.p.name} · ${CMAP[r.l.market].n}`, why: `CPA de ${k(r.s4.cpa)} F pour un maximum de ${k(r.max)} F : chaque vente te coûte de l’argent (${SMAP[r.l.store].name}).`, amount: loss * 30, per: 'mois', urg: loss * 30 > 300_000 ? 'urgent' : 'important', to: '/pub', cta: 'Voir la pub' }) })
  fat.filter((r) => r.lvl === 'fatigue').forEach((r) => { const atRisk = Math.max(0, r.s4.profit) * 30 / 7 * 0.4
    D.push({ id: `crea-${r.l.id}`, kind: 'crea', who: 'pub', t: `Lance une nouvelle créa pour ${r.p.name} · ${CMAP[r.l.market].n}`, why: `Le CPA a pris ${Math.round(r.cpaUp * 100)} % et les livraisons baissent : la créa s’essouffle.`, amount: atRisk, per: 'mois', urg: 'important', to: '/pub', cta: 'Voir la fatigue' }) })
  // reversements en retard, par agence
  const due = courierDue(cat, NOW)
  const byAg = new Map<string, { name: string; due: number; weeks: number; ms: string[] }>()
  Object.entries(due).forEach(([m, x]) => { if (!okM(m) || x.due <= 0 || x.weeks < 2) return
    const ag = agencyOf(cat, m), kk = ag?.id ?? m, t = byAg.get(kk) ?? { name: ag?.name ?? `les livreurs (${CMAP[m].n})`, due: 0, weeks: 0, ms: [] }
    t.due += x.due; t.weeks = Math.max(t.weeks, x.weeks); t.ms.push(m); byAg.set(kk, t) })
  byAg.forEach((x, kk) => D.push({ id: `rev-${kk}`, kind: 'reversement', who: 'patron', t: `Réclame ${kc(x.due)} à ${x.name}`, why: `Rien reversé depuis ${x.weeks} semaines (${x.ms.map((m) => CMAP[m].n).join(', ')}). Cet argent ne peut pas repartir en pub ni en stock.`, amount: x.due, per: 'une fois', urg: x.weeks >= 3 ? 'urgent' : 'important', to: '/saisie/reversements', cta: 'Enregistrer' }))
  // ruptures
  const ruptList = reorderPairs(cat, ix, ok, cat.coverTarget ?? 6).filter((x) => x.urg === 'now' || x.urg === 'route')
  const stockD: Decision[] = []
  ruptList.forEach((x) => {
    const s = productPeriod(cat, ix, x.p.id, { market: x.m }, ww28), perDeliv = s.delivered ? (s.margin - s.spend) / s.delivered : 0
    const lostWeeks = x.urg === 'route' ? Math.max(0.5, x.lead - (x.cover ?? 0)) : x.lead
    const amount = Math.max(0, perDeliv * (x.speed || 0) * lostWeeks)
    stockD.push({ id: `stock-${x.k}`, kind: 'stock', who: 'logistique', t: x.urg === 'route' ? `${x.p.name} · ${CMAP[x.m].n} : rupture avant l’arrivée du stock` : `Commande ${k(x.qty)} ${x.p.name} pour ${CMAP[x.m].n}`, why: x.ruptAt ? `Stock épuisé vers le ${fmtD(x.ruptAt)} ; le transitaire met ${Math.round(x.lead * 7)} jours. Ventes perdues si tu attends.` : 'Stock épuisé.', amount, per: 'une fois', urg: 'urgent', to: '/stock/reappro', cta: 'Planifier' }) })
  // les 3 ruptures les plus coûteuses une par une, les autres regroupées
  stockD.sort((a, b) => b.amount - a.amount)
  D.push(...stockD.slice(0, 3))
  if (stockD.length > 3) { const rest = stockD.slice(3); D.push({ id: 'stock-autres', kind: 'stock', who: 'logistique', t: `${rest.length} autres produits à recommander`, why: 'Leur stock sera épuisé avant l’arrivée d’une nouvelle commande si tu attends. Le planificateur te donne les quantités.', amount: rest.reduce((s2, d) => s2 + d.amount, 0), per: 'une fois', urg: 'important', to: '/stock/reappro', cta: 'Voir le planificateur' }) }
  // humain
  const waiting = orders.filter((o) => okO(o) && o.status === 'a_traiter')
  if (waiting.length) { const ca = waiting.reduce((s, o) => s + o.amountXof, 0) * (A.orders ? A.dcoh / A.orders : 0.5)
    D.push({ id: 'humain', kind: 'humain', who: 'confirmation', t: `${waiting.length} commandes attendent une réponse humaine`, why: 'L’agent a passé la main (prix, réclamation, adresse floue). Plus on attend, plus le client annule.', amount: ca, per: 'une fois', urg: waiting.length > 10 ? 'urgent' : 'important', to: '/a-traiter', cta: 'Traiter' }) }
  // pub non saisie (semaine passée)
  const lastW = ix.W[NW - 2], missing = cat.listings.filter((l) => ok(l) && l.status !== 'test' && (ix.wk.get(`${l.id}|${lastW}`)?.orders ?? 0) > 0 && !ix.ad.get(`${l.id}|${lastW}`))
  if (missing.length) D.push({ id: 'saisie', kind: 'saisie', who: 'pub', t: `Saisis la pub de la semaine passée (${missing.length} lignes)`, why: 'Sans elle, le bénéfice affiché est trop beau et les décisions de pub sont faussées.', amount: 0, per: 'une fois', urg: new Date(NOW).getDay() === 3 ? 'urgent' : 'important', to: '/saisie', cta: 'Saisir' })
  // expéditions arrivées non réceptionnées
  cat.shipments.filter((s) => s.status !== 'recue' && s.eta < NOW - DAY_MS && okM(s.market)).slice(0, 3).forEach((s) => { const p = ix.pmap[s.productId]
    D.push({ id: `rec-${s.id}`, kind: 'reception', who: 'logistique', t: `Réceptionne ${k(s.units)} ${p?.name ?? 'unités'} · ${CMAP[s.market].n}`, why: `Arrivée prévue le ${fmtD(s.eta)} : tant qu’elle n’est pas réceptionnée, ce stock n’est pas vendable dans l’outil.`, amount: s.units * s.unitPrice, per: 'une fois', urg: 'important', to: '/expeditions', cta: 'Réceptionner' }) })
  // comptes à découvert
  cat.accounts.filter((a) => !a.closed && okM(a.market)).forEach((a) => { const b = balance(cat, a.id, NOW); if (b < 0) D.push({ id: `dec-${a.id}`, kind: 'decouvert', who: 'patron', t: `Renfloue ${a.name}`, why: `Le compte est à ${k(b)} F : les prochaines dépenses ne passeront pas.`, amount: -b, per: 'une fois', urg: 'urgent', to: '/comptes', cta: 'Voir le compte' }) })
  // tests à conclure
  const toConclude = cat.tests.filter((t) => (t.verdict === 'cours' || t.verdict === 'prolonge') && NOW - t.start >= 2 * DAY_MS && okM(t.market))
  if (toConclude.length) D.push({ id: 'tests', kind: 'test', who: 'patron', t: `Conclus ${toConclude.length} test${toConclude.length > 1 ? 's' : ''} produit${toConclude.length > 1 ? 's' : ''}`, why: 'Ils ont 2 jours ou plus : valide les gagnants pour les passer au catalogue, coupe les autres pour arrêter la pub.', amount: 0, per: 'une fois', urg: 'normal', to: '/tests', cta: 'Conclure' })
  const U = { urgent: 0, important: 1, normal: 2 }
  D.sort((a, b) => U[a.urg] - U[b.urg] || b.amount - a.amount)

  // ---------- maillons de la chaîne (28 derniers jours)
  const conf = A.orders ? A.confirmed / A.orders : 0, deliv = A.confirmed ? A.dcoh / A.confirmed : 0
  const f30 = 30 / 28
  const overspend = fat.filter((r) => r.lvl === 'over').reduce((s, r) => s + Math.max(0, (r.s4.cpa - r.max) * r.s4.delivered), 0) / 7 * 30
  const gConf = Math.max(0, goals.conf / 100 - conf) * A.orders * deliv * mU * f30
  const gDeliv = Math.max(0, goals.deliv / 100 - deliv) * A.confirmed * mU * f30
  const late = [...byAg.values()].reduce((s, x) => s + x.due, 0)
  const allDue = Object.entries(due).filter(([m]) => okM(m)).reduce((s, [, x]) => s + Math.max(0, x.due), 0)
  const pairs = reorderPairs(cat, ix, ok, cat.coverTarget ?? 6)
  const rupt = pairs.filter((x) => x.urg === 'now' || x.urg === 'route')
  const cover = pairs.filter((x) => x.cover !== null).map((x) => x.cover!)
  const medCover = cover.length ? cover.sort((a, b) => a - b)[Math.floor(cover.length / 2)] : 0
  const stockLoss = D.filter((d) => d.kind === 'stock').reduce((s, d) => s + d.amount, 0)
  const st = (v: number, good: number, mid: number): Link['state'] => v >= good ? 'bon' : v >= mid ? 'moyen' : 'faible'
  const links: Link[] = [
    { id: 'pub', t: 'Publicité', v: `${k(cpa)} F`, target: `max ${k(mU)} F`, state: overspend > monthly * 0.08 ? 'faible' : overspend > 0 ? 'moyen' : 'bon', gain: overspend, per: 'mois', detail: 'CPA par commande livrée, face au CPA max moyen', to: '/pub',
      plays: ['Coupe ou baisse les lignes au-dessus du CPA max', 'Remplace les créas en fatigue (1 nouvelle créa par semaine et par produit gagnant)', 'Monte le budget seulement sur les lignes « saines »'] },
    { id: 'conf', t: 'Confirmation', v: `${Math.round(conf * 100)} %`, target: `objectif ${goals.conf} %`, state: st(conf * 100, goals.conf, goals.conf - 8), gain: gConf, per: 'mois', detail: 'confirmées ÷ reçues', to: '/performance',
      plays: ['Traite les commandes en attente d’un humain dans l’heure', 'Relance les injoignables à 3 moments de la journée', 'Appelle ceux qui n’ont pas WhatsApp'] },
    { id: 'deliv', t: 'Livraison', v: `${Math.round(deliv * 100)} %`, target: `objectif ${goals.deliv} %`, state: st(deliv * 100, goals.deliv, goals.deliv - 10), gain: gDeliv, per: 'mois', detail: 'livrées ÷ confirmées', to: '/livraisons',
      plays: ['Exige la position GPS avant d’envoyer le colis', 'Change d’agence dans les pays sous 50 %', 'Bloque les clients qui refusent souvent'] },
    { id: 'cash', t: 'Encaissement', v: kc(allDue), target: 'chez les agences', state: late > allDue * 0.4 ? 'faible' : late > 0 ? 'moyen' : 'bon', gain: late, per: 'une fois', detail: 'argent encaissé par les agences, pas encore reversé', to: '/saisie/reversements',
      plays: ['Fixe un jour de reversement par agence', 'Relance dès 7 jours sans reversement', 'Garde 2 agences dans les gros pays pour pouvoir changer'] },
    { id: 'stock', t: 'Stock', v: `${medCover.toFixed(1).replace('.', ',')} sem.`, target: `${rupt.length} rupture${rupt.length > 1 ? 's' : ''} à venir`, state: rupt.length > 2 ? 'faible' : rupt.length ? 'moyen' : 'bon', gain: stockLoss, per: 'une fois', detail: 'couverture médiane du stock', to: '/stock/reappro',
      plays: ['Commande dès que le planificateur dit « maintenant »', 'Vise 6 semaines de stock pour les gagnants', 'Ne recommande pas un produit qui s’essouffle'] },
  ]
  const monthlyGain = (l: Link) => l.per === 'mois' ? l.gain : l.gain * 0.25 // l’argent bloqué compte moins qu’un gain chaque mois
  const ranked = [...links].sort((a, b) => monthlyGain(b) - monthlyGain(a))

  // ---------- produits gagnants (pour le palier)
  const byP = aggPeriod(cat, ix, ww28, (l) => l.productId, ok)
  const prof = Object.entries(byP).map(([pid, g]) => ({ pid, profit: (g.margin - g.spend) * f30 })).filter((x) => x.profit > 0).sort((a, b) => b.profit - a.profit)
  const avgWinner = prof.length ? prof.reduce((s, x) => s + x.profit, 0) / prof.length : 0
  const topShare = prof.length && monthly > 0 ? prof[0].profit / Math.max(monthly, prof.reduce((s, x) => s + x.profit, 0)) : 0
  const done = cat.tests.filter((t) => t.verdict === 'valide' || t.verdict === 'rejete')
  const winRate = done.length ? done.filter((t) => t.verdict === 'valide').length / done.length : 0.25
  const roiPub = cpa > 0 ? (mU - cpa) / cpa : 0 // bénéfice par franc de pub en plus (à CPA constant)

  const moves = allMoves(cat).length
  return { yest, dayBefore, w7, w7p, monthly, mU, cpa, conf, deliv, decisions: D, links, ranked, winners: prof.length, avgWinner, topShare, winRate, roiPub, A, moves, t0 }
}
export type Brief = ReturnType<typeof computeBrief>
export type { Listing }
