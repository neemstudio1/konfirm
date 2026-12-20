// Cycle de vie produit : test → catalogue → expédition → réception → vente → suivi hebdo
import { CMAP, DAY_MS, Order, OrderSpec, QUALITY, STORES, SMAP, makeOrders, shopifyId, testSpecs } from './mock'

export const WEEK = 7 * DAY_MS
export const NW = 12
export const WEEK_START = 3 // mercredi : les semaines vont du mercredi au mardi, comme dans le suivi de l'équipe
export function weekStart(ts: number) { const d = new Date(ts); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() - WEEK_START + 7) % 7)); return d.getTime() }
export function weekList(now: number) { const w = weekStart(now); return Array.from({ length: NW }, (_, i) => { const d = new Date(w); d.setDate(d.getDate() - 7 * (NW - 1 - i)); return d.getTime() }) }
export function isoWeek(ts: number) { const d = new Date(ts); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7)); const y = d.getFullYear(); const j4 = new Date(y, 0, 4, 12); return { w: 1 + Math.round(((d.getTime() - j4.getTime()) / DAY_MS - 3 + ((j4.getDay() + 6) % 7)) / 7), y } }
// Numéro de semaine = semaine ISO du mardi qui la termine (W49-26 = du mer. 2 au mar. 8 déc. 2026)
const wNo = (w: number) => isoWeek(weekStart(w) + 6 * DAY_MS)
export const wLabel = (w: number) => `W${wNo(w).w}`
export const wFull = (w: number) => { const x = wNo(w); return `W${x.w}-${String(x.y).slice(2)}` }
const dd = (t: number) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }).replace('.', '')
export const wDate = (w: number) => { const s0 = weekStart(w); return `mer ${dd(s0)} → mar ${dd(s0 + 6 * DAY_MS)}` }

// Les 27 niches validées (KASUWA : testing tracker et catalogue)
export const NICHES = ['Auto et Moto', 'Santé et Bien-être', 'Beauté et Soins personnels', 'Mode et Accessoires', 'Technologie et Gadgets', 'Maison et Décoration', 'Cuisine et Alimentation', 'Entretien et Nettoyage', 'Salle de bain et Hygiène', 'Bébés et Petite enfance', 'Maternité et Grossesse', 'Parents et Famille', 'Sport et Fitness', 'Sommeil et Confort', 'Seniors et Mobilité', 'Voyage et Mobilité', 'Sécurité et Protection', 'Bricolage et Outillage', 'Création de Contenu', 'Jeux et Divertissement', 'Bureau et Business', 'Agriculture, Jardin et Élevage', 'Anti-nuisibles', 'Couple et Intimité', 'Animaux de compagnie', 'Éducation et Apprentissage', 'Énergie et Autonomie'] as const
export type Niche = (typeof NICHES)[number] | string
export const ORIGINS = ['Chine', 'Dubaï', 'Turquie', 'France', 'États-Unis', 'Inde']
export type Forwarder = { id: string; name: string; origin: string; contact: string; markets: string[]; air: { kg: number; days: number } | null; sea: { cbm: number; days: number } | null; note?: string }
export const PREP_DAYS = 3 // préparation chez le fournisseur avant le départ
export const FORWARDERS0: Forwarder[] = [
  { id: 'sino', name: 'Sino-Afrique Logistique', origin: 'Chine', contact: '+86 135 0000 1122 · WeChat', markets: ['CI', 'SN', 'ML', 'BF', 'NE', 'GN'], air: { kg: 7500, days: 12 }, sea: { cbm: 330000, days: 45 } },
  { id: 'afrikargo', name: 'Afrikargo', origin: 'Chine', contact: '+237 6 99 00 11 22', markets: ['CM', 'GA', 'CG', 'CD', 'CF', 'TD', 'CI'], air: { kg: 8200, days: 10 }, sea: { cbm: 360000, days: 42 } },
  { id: 'eastlink', name: 'EastLink Freight', origin: 'Chine', contact: '+254 7 00 11 22 33', markets: ['KE', 'ZM', 'MA'], air: { kg: 6800, days: 11 }, sea: { cbm: 300000, days: 40 } },
  { id: 'dxb', name: 'DXB Cargo', origin: 'Dubaï', contact: '+971 50 000 2233', markets: ['CI', 'SN', 'CM', 'KE', 'MA', 'ML', 'BF', 'GN', 'NE'], air: { kg: 5500, days: 8 }, sea: { cbm: 280000, days: 30 } },
  { id: 'eurofret', name: 'Euro Fret Afrique', origin: 'France', contact: 'contact@eurofret.example', markets: ['CI', 'SN', 'MA', 'CM', 'ML', 'BF'], air: { kg: 6500, days: 6 }, sea: null },
  { id: 'anatolia', name: 'Anatolia Kargo', origin: 'Turquie', contact: '+90 532 000 44 55', markets: ['CI', 'SN', 'CM', 'MA', 'ML', 'BF', 'NE', 'GN'], air: { kg: 6200, days: 7 }, sea: null },
]
export const fwdFor = (cat: { forwarders: Forwarder[] }, origin: string, m: string, mode: 'avion' | 'bateau') => {
  const k = mode === 'avion' ? 'air' : 'sea'
  return cat.forwarders.find((f) => f.origin === origin && f.markets.includes(m) && f[k]) ?? cat.forwarders.find((f) => f.markets.includes(m) && f[k]) ?? cat.forwarders.find((f) => f[k]) ?? null
}
export const fwdDays = (f: Forwarder | null | undefined, mode: 'avion' | 'bateau') => (mode === 'avion' ? f?.air?.days : f?.sea?.days) ?? (mode === 'avion' ? 12 : 45)
// Retard : jours après l'arrivée prévue (positif = en retard)
export const lateDays = (s: Shipment, now: number) => Math.floor(((s.rec ? s.rec.at : now) - s.eta) / DAY_MS)

export type MarketCost = { deliv: number; ret: number; cod: number }
const MC: Record<string, [number, number, number, number, number]> = { CI: [1500, 1000, 0, 7500, 320000], SN: [2000, 1000, 0, 7500, 330000], CM: [2500, 1500, 0, 8000, 360000], MA: [1800, 900, 2, 6000, 300000], ML: [2500, 1500, 0, 9000, 420000], BF: [2500, 1500, 0, 9000, 420000], KE: [2000, 1000, 2, 7000, 340000], CD: [3500, 2000, 3, 9500, 450000], GA: [3000, 1500, 0, 8500, 400000], CG: [3000, 1500, 0, 8500, 400000], GN: [2500, 1500, 0, 9000, 420000], NE: [3000, 1500, 0, 9500, 450000], TD: [3500, 2000, 0, 10000, 480000], ZM: [2500, 1200, 2, 8500, 420000], CF: [3500, 2000, 0, 10000, 480000] }
export const MARKET_COSTS: Record<string, MarketCost> = Object.fromEntries(Object.entries(MC).map(([m, [deliv, ret, cod]]) => [m, { deliv, ret, cod }]))
export type Ticket = 'low' | 'middle' | 'high'
export const TICKET: Record<Ticket, { label: string; cls: string }> = { low: { label: 'Low ticket', cls: 'bg-surface2 text-muted' }, middle: { label: 'Middle ticket', cls: 'bg-c2/10 text-ink' }, high: { label: 'High ticket', cls: 'bg-c1/10 text-ink' } }
export type Phase = 'test' | 'catalogue' | 'rejete'
export type Prod = { id: string; name: string; niche: Niche; img?: string; hue: number; cost: number; shipEst: number; price: number; supplier: string; createdAt: number; phase: Phase; kg: number; cbm: number; mode: 'avion' | 'bateau'; origin: string }
export type Verdict = 'cours' | 'prolonge' | 'valide' | 'rejete'
export type Test = { id: string; productId: string; listingId: string; store: string; market: string; start: number; budget: number; spent?: number; leadsFb?: number; note?: string; verdict: Verdict; decidedAt?: number; pushedAt?: number; hist?: { orders: number; res: number }; manual?: { orders: number; res: number; no: number }; updatedAt?: number }
export type LStatus = 'test' | 'valide' | 'vente' | 'pause' | 'arrete'
export type Listing = { id: string; productId: string; store: string; market: string; shopifyIds: string[]; url: string; price: number; status: LStatus; since: number }
export type ShipStatus = 'commandee' | 'transit' | 'recue'
export type Shipment = { id: string; productId: string; market: string; origin: string; mode: 'avion' | 'bateau'; forwarder: string; units: number; unitPrice: number; estWeight: number; estCost: number; createdAt: number; eta: number; status: ShipStatus; rec?: { at: number; units: number; defective: number; weight: number; shipCost: number; purchase: number; account: string } }
export type Account = { id: string; market: string; kind: 'mobile' | 'banque'; name: string; opening: number; def?: { pay?: boolean; cod?: boolean }; closed?: boolean }
export type MoveKind = 'cod' | 'achat' | 'expedition' | 'livraison' | 'pub' | 'pub_test' | 'autre' | 'virement' | 'apport'
export type Move = { id: string; account: string; at: number; amount: number; kind: MoveKind; label: string; ref?: string; cat?: string; manual?: boolean; productId?: string }
export const OUT_CATS = ['Pub evergreen', 'Pub testing', 'Coût de livraison', 'Créas evergreen', 'Créas testing', 'Shopify, apps et thème', 'Coût d’achat stock', 'Coût de transit', 'Coût divers']
export const IN_CATS = ['Reversement livreurs', 'Apport', 'Remboursement', 'Autre entrée']
const KCAT: Record<MoveKind, string> = { cod: 'Reversement livreurs', apport: 'Apport', achat: 'Coût d’achat stock', expedition: 'Coût de transit', livraison: 'Coût de livraison', pub: 'Pub evergreen', pub_test: 'Pub testing', virement: 'Virement interne', autre: 'Coût divers' }
export const catOf = (m: Move) => m.cat ?? KCAT[m.kind]
export const PRODUCT_CATS = ['Pub evergreen', 'Pub testing', 'Créas evergreen', 'Créas testing', 'Coût d’achat stock', 'Coût de transit']
export type AdSpend = { id: string; listingId: string; week: number; amount: number; leadsFb?: number; account: string }
// Compteurs d'une fiche : commandes et confirmées comptées au jour de la commande ; livrées, unités et CA au jour de la livraison ;
// dcoh = commandes de ce jour-là déjà livrées (pour le taux de livraison = livrées ÷ confirmées des mêmes commandes)
export type Weekly = { listingId: string; week: number; orders: number; confirmed: number; delivered: number; units: number; dcoh?: number; ref?: number }
export type Daily = { listingId: string; day: number; orders: number; confirmed: number; delivered: number; units: number; dcoh: number; ref: number }
// Historique des commandes reçues avant Konfirm (importé de Shopify à la connexion) : jour × fiche, commandes reçues seulement
export type Hist = { l: string; d: number; n: number }
export const HIST_WEEKS = 40
// Saisonnalité d'Afrique francophone par niche (multiplicateur du rythme normal)
export function seasonOf(niche: string, t: number) {
  const d = new Date(t), m = d.getMonth(), md = m * 100 + d.getDate()
  const inR = (a: number, b: number) => (a <= b ? md >= a && md <= b : md >= a || md <= b)
  let f = 1
  const tech = niche === 'Technologie et Gadgets', beau = niche === 'Beauté et Soins personnels', bebe = niche === 'Bébés et Petite enfance', sport = niche === 'Sport et Fitness', sante = niche === 'Santé et Bien-être', chaud = niche === 'Maison et Décoration' || niche === 'Énergie et Autonomie', som = niche === 'Sommeil et Confort'
  if (inR(1215, 105)) f *= tech ? 1.5 : beau || bebe || som ? 1.35 : 1.15
  if (inR(106, 131)) f *= sport ? 1.35 : 0.8
  if (inR(218, 319)) f *= sport ? 0.75 : sante ? 1.25 : 1.05
  if (inR(310, 319)) f *= beau ? 1.5 : 1.1
  if (inR(301, 531) && chaud) f *= 1.6
  if (inR(512, 526)) f *= beau ? 1.5 : chaud || tech ? 1.2 : 1.05
  if (inR(701, 915)) f *= chaud ? 0.85 : 0.95
  if (inR(825, 930)) f *= tech ? 1.3 : bebe ? 1.4 : 1
  return f
}
export const SEASONS = [
  { l: 'Fêtes', from: '12-15', to: '01-05' }, { l: 'Ramadan', from: '02-18', to: '03-19' }, { l: 'Korité', from: '03-10', to: '03-20' },
  { l: 'Saison chaude', from: '03-01', to: '05-31' }, { l: 'Tabaski', from: '05-12', to: '05-27' }, { l: 'Rentrée', from: '08-25', to: '09-30' }, { l: 'Black Friday', from: '11-20', to: '11-30' },
]
export const dayStart = (ts: number) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime() }
const CONF_ST = ['confirmee', 'envoyee', 'en_livraison', 'livree', 'refusee']
export const lidOf = (o: Order) => `${o.store}-${o.product.sku}-${o.country}`
// Tous les compteurs viennent des commandes : une seule source pour le tableau de bord, les finances, les produits et les pays
export function countsFrom(orders: Order[]): { weekly: Weekly[]; daily: Daily[] } {
  const wk = new Map<string, Weekly>(), dy = new Map<string, Daily>()
  const W = (lid: string, w: number) => { const k = `${lid}|${w}`; let r = wk.get(k); if (!r) { r = { listingId: lid, week: w, orders: 0, confirmed: 0, delivered: 0, units: 0, dcoh: 0, ref: 0 }; wk.set(k, r) } return r }
  const D = (lid: string, d: number) => { const k = `${lid}|${d}`; let r = dy.get(k); if (!r) { r = { listingId: lid, day: d, orders: 0, confirmed: 0, delivered: 0, units: 0, dcoh: 0, ref: 0 }; dy.set(k, r) } return r }
  for (const o of orders) {
    if (o.test) continue
    const lid = lidOf(o), conf = CONF_ST.includes(o.status) ? 1 : 0, dc = o.status === 'livree' ? 1 : 0
    const a = W(lid, weekStart(o.createdAt)), b = D(lid, dayStart(o.createdAt))
    a.orders++; b.orders++; a.confirmed += conf; b.confirmed += conf; a.dcoh! += dc; b.dcoh += dc; if (o.status === 'refusee') { a.ref!++; b.ref++ }
    if (o.status === 'livree' && o.deliveredAt) { const u = Math.max(1, o.qty || 1), c = W(lid, weekStart(o.deliveredAt)), e = D(lid, dayStart(o.deliveredAt)); c.delivered++; e.delivered++; c.units += u; e.units += u }
  }
  return { weekly: [...wk.values()], daily: [...dy.values()] }
}
export const syncCounts = (cat: Cat, orders: Order[]): Cat => ({ ...cat, ...countsFrom(orders) })
export type Cat = { products: Prod[]; tests: Test[]; listings: Listing[]; stock: Record<string, number>; shipments: Shipment[]; accounts: Account[]; moves: Move[]; ads: AdSpend[]; weekly: Weekly[]; daily: Daily[]; hist?: Hist[]; reorderWeeks: number; markets: Record<string, MarketCost>; tickets: [number, number]; forwarders: Forwarder[]; agencies?: Agency[]; goals?: { profit: number; ca: Record<string, number> }; coverTarget?: number }
export type Agency = { id: string; name: string; kind: 'agence' | 'equipe'; contact: string; rates: Record<string, MarketCost>; storage: number; extras: { label: string; amount: number; per: 'commande' | 'mois' }[]; payoutDays: number; off?: boolean }
export const agencyOf = (cat: Cat, m: string) => cat.agencies?.find((a) => !a.off && a.rates[m])
// Coûts de livraison d'un pays : ceux de l'agence de livraison du pays si elle existe, sinon les réglages du marché
export const mc = (cat: Cat, m: string): MarketCost => { const a = agencyOf(cat, m); if (a) { const r = a.rates[m]; return { ...r, deliv: r.deliv + a.extras.filter((x) => x.per === 'commande').reduce((s, x) => s + x.amount, 0) } } return cat.markets?.[m] ?? { deliv: 2500, ret: 1500, cod: 0 } }
export const rateOf = (f: Forwarder | null, mode: 'avion' | 'bateau') => (mode === 'avion' ? f?.air?.kg : f?.sea?.cbm) ?? (mode === 'avion' ? 8500 : 420000)
export const transitUnit = (cat: Cat, p: Prod, m: string, mode = p.mode) => { const f = fwdFor(cat, p.origin, m, mode); return Math.round(mode === 'avion' ? p.kg * rateOf(f, 'avion') : p.cbm * rateOf(f, 'bateau')) }
export const ticketOf = (cat: Cat, price: number): Ticket => price < cat.tickets[0] ? 'low' : price <= cat.tickets[1] ? 'middle' : 'high'
export const EXTRA_UNIT = 0.7 // 2e unité d'une commande vendue à 70 % du prix (offre « 2 pour »)

export const key = (pid: string, m: string) => `${pid}|${m}`
export const slug = (n: string) => n.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
// Niche de chaque produit (filtre « niches » partout)
let NMAP: Map<string, string> | null = null
export const nicheOf = (pidOrName: string): string => { if (!NMAP) { NMAP = new Map(); Object.entries(DEFS).forEach(([n, d]) => { NMAP!.set(n, d.niche); NMAP!.set(slug(n), d.niche) }) } return NMAP.get(pidOrName) ?? 'Autre' }
export const nicheOk = (niches: string[] | undefined, pidOrName: string) => !niches?.length || niches.includes(nicheOf(pidOrName))
const h32 = (s: string) => { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) } return h >>> 0 }
function rng(s: string) { let a = (h32(s) % 2147483646) + 1; return () => { a = (a * 16807) % 2147483647; return (a - 1) / 2147483646 } }
const r100 = (n: number) => Math.round(n / 100) * 100

type Story = 'plateau' | 'croissance' | 'essouffle' | 'chute' | 'recent'
const DEFS: Record<string, { niche: Niche; story: Story; base: number; origin: string; mode: 'avion' | 'bateau'; kg: number; start?: number }> = {
  'Whey Protein 2 kg': { niche: 'Sport et Fitness', story: 'plateau', base: 16, origin: 'Dubaï', mode: 'bateau', kg: 2.3 },
  'Gainer 3 kg': { niche: 'Sport et Fitness', story: 'essouffle', base: 15, origin: 'Dubaï', mode: 'bateau', kg: 3.2 },
  'Créatine 300 g': { niche: 'Sport et Fitness', story: 'croissance', base: 11, origin: 'France', mode: 'avion', kg: 0.4 },
  'BCAA 400 g': { niche: 'Sport et Fitness', story: 'plateau', base: 7, origin: 'France', mode: 'avion', kg: 0.5 },
  'Multivitamines': { niche: 'Santé et Bien-être', story: 'plateau', base: 9, origin: 'Turquie', mode: 'avion', kg: 0.2 },
  'Montre connectée Sport': { niche: 'Technologie et Gadgets', story: 'chute', base: 15, origin: 'Chine', mode: 'avion', kg: 0.25 },
  'Power bank 20 000 mAh': { niche: 'Technologie et Gadgets', story: 'plateau', base: 11, origin: 'Chine', mode: 'avion', kg: 0.45 },
  'Écouteurs sans fil Pro': { niche: 'Technologie et Gadgets', story: 'croissance', base: 12, origin: 'Chine', mode: 'avion', kg: 0.15 },
  'Tondeuse pro': { niche: 'Beauté et Soins personnels', story: 'plateau', base: 9, origin: 'Chine', mode: 'avion', kg: 0.5 },
  'Lampe solaire LED': { niche: 'Énergie et Autonomie', story: 'croissance', base: 13, origin: 'Chine', mode: 'bateau', kg: 0.9 },
  "Purificateur d'air": { niche: 'Maison et Décoration', story: 'recent', base: 8, origin: 'Chine', mode: 'bateau', kg: 3.5, start: 6 },
  "Diffuseur d'arômes": { niche: 'Sommeil et Confort', story: 'essouffle', base: 10, origin: 'Chine', mode: 'avion', kg: 0.6 },
  'Ventilateur rechargeable': { niche: 'Maison et Décoration', story: 'croissance', base: 12, origin: 'Chine', mode: 'bateau', kg: 1.6 },
  'Brûleur de graisse': { niche: 'Santé et Bien-être', story: 'plateau', base: 0, origin: 'Turquie', mode: 'avion', kg: 0.2 },
  'Mini projecteur HD': { niche: 'Technologie et Gadgets', story: 'plateau', base: 0, origin: 'Chine', mode: 'avion', kg: 0.9 },
  'Harnais siège auto enfant': { niche: 'Bébés et Petite enfance', story: 'plateau', base: 0, origin: 'Chine', mode: 'bateau', kg: 0.7 },
}
const cbmOf = (kg: number) => Math.round(kg * 0.0042 * 10000) / 10000
// Couverture de stock voulue en fin d'historique (en semaines de ventes) ; 0 = rupture
const COVER: Record<string, number> = { 'lampe-solaire-led|CM': 0, 'gainer-3-kg|SN': 1.4, 'ecouteurs-sans-fil-pro|SN': 0, 'creatine-300-g|CI': 2, 'ventilateur-rechargeable|CD': 1.2, 'montre-connectee-sport|MA': 9, 'whey-protein-2-kg|ML': 2.4 }
const STATUS_OVR: Record<string, [LStatus, number]> = { 'volt-VG-WATCH-ZM': ['arrete', 8], 'lumio-LH-DIFF-CF': ['pause', 9], 'kola-KO-BCAA-NE': ['pause', 7], 'volt-VG-TOND-TD': ['arrete', 5] }
const ACC: Record<string, [string, 'mobile' | 'banque'][]> = {
  CI: [['Wave CI', 'mobile'], ['SGCI · compte courant', 'banque']], SN: [['Wave Sénégal', 'mobile'], ['CBAO · compte courant', 'banque']], CM: [['MTN MoMo Cameroun', 'mobile'], ['Afriland First Bank', 'banque']],
  MA: [['CIH Bank', 'banque']], KE: [['M-Pesa Business', 'mobile']], ML: [['Orange Money Mali', 'mobile']], BF: [['Orange Money Burkina', 'mobile']], NE: [['Airtel Money Niger', 'mobile']], GN: [['Orange Money Guinée', 'mobile']],
  CD: [['M-Pesa RDC', 'mobile']], GA: [['Airtel Money Gabon', 'mobile']], CG: [['MTN MoMo Congo', 'mobile']], TD: [['Airtel Money Tchad', 'mobile']], ZM: [['MTN MoMo Zambie', 'mobile']], CF: [['Orange Money Centrafrique', 'mobile']],
}
export const accFor = (cat: Cat, m: string, purpose: 'cod' | 'pay') => { const a = cat.accounts.filter((x) => x.market === m && !x.closed); return a.find((x) => x.def?.[purpose]) ?? (purpose === 'pay' ? a.find((x) => x.kind === 'banque') : undefined) ?? a[0] ?? cat.accounts[0] }

const shape = (s: Story, w: number, start = 0) => s === 'plateau' ? 1 : s === 'croissance' ? 0.55 + 0.075 * w : s === 'essouffle' ? (w < 4 ? 0.8 + 0.07 * w : 1.08 - 0.085 * (w - 4)) : s === 'chute' ? 1.25 - 0.085 * w : w < start ? 0 : 0.4 + 0.2 * (w - start)
const fatigue = (s: Story, w: number) => s === 'essouffle' ? 1 + 0.12 * Math.max(0, w - 4) : s === 'chute' ? 1 + 0.42 * w : s === 'croissance' ? 1 - 0.02 * w : 1
export const confR = (m: string) => 0.55 + 0.2 * (QUALITY[m] ?? 1)
export const delivR = (m: string) => 0.25 + 0.4 * (QUALITY[m] ?? 1)
const cplBase = (m: string) => 1500 + 2000 * (1.25 - (QUALITY[m] ?? 1))

export function buildWorld(now: number, fee: number): { cat: Cat; orders: Order[] } {
  void fee
  const W = weekList(now)
  const frac = Math.min(1, (now - W[NW - 1]) / WEEK)
  const products: Record<string, Prod> = {}
  const listings: Listing[] = []
  const tests: Test[] = []
  const weekly: Weekly[] = []
  const ads: AdSpend[] = []
  const shipments: Shipment[] = []
  const stock: Record<string, number> = {}
  const accounts: Account[] = []
  const moves: Move[] = []
  const used = new Set<string>()

  STORES.forEach((st) => st.products.forEach((p) => {
    const d = DEFS[p.name]
    const pid = slug(p.name)
    const hue = h32(pid) % 360
    products[pid] ??= { id: pid, name: p.name, niche: d.niche, hue, cost: r100(p.cost * 0.55), shipEst: r100(p.cost * 0.45), price: p.price, supplier: d.origin === 'Chine' ? 'Fournisseur Yiwu (fictif)' : `Fournisseur ${d.origin} (fictif)`, createdAt: W[0] - 30 * DAY_MS, phase: p.test ? 'test' : 'catalogue', kg: d.kg, cbm: cbmOf(d.kg), mode: d.mode, origin: d.origin }
    if (d.start) products[pid].createdAt = W[d.start] - 14 * DAY_MS
    const markets = p.test ?? st.markets.filter((m) => h32(st.id + p.sku + m) % 4 !== 0)
    markets.forEach((m) => {
      const id = `${st.id}-${p.sku}-${m}`
      const ovr = STATUS_OVR[id]
      listings.push({ id, productId: pid, store: st.id, market: m, shopifyIds: [shopifyId(id)], url: `https://${st.domain}/products/${slug(p.name)}`, price: p.price, status: p.test ? 'test' : ovr ? ovr[0] : 'vente', since: ovr ? W[ovr[1]] : p.test ? now : W[d.start ?? 0] })
      used.add(m)
      if (p.test) return
      const R = rng(id)
      const mw = Math.pow(CMAP[m].weight / 100, 0.6)
      for (let w = 0; w < NW; w++) {
        if (ovr && w >= ovr[1]) { weekly.push({ listingId: id, week: W[w], orders: 0, confirmed: 0, delivered: 0, units: 0 }); continue }
        const f = shape(d.story, w, d.start)
        if (f <= 0) continue
        const part = w === NW - 1 ? frac : 1
        const orders_ = Math.max(0, Math.round(d.base * mw * f * (0.82 + R() * 0.36) * part))
        const confirmed = Math.round(orders_ * confR(m) * (0.92 + R() * 0.16))
        const delivered = Math.min(confirmed, Math.round(confirmed * delivR(m) * (0.9 + R() * 0.2)))
        const units = delivered + Math.round(delivered * (0.06 + (h32(id) % 14) / 100))
        weekly.push({ listingId: id, week: W[w], orders: orders_, confirmed, delivered, units })
        if (w < NW - 1 && orders_ > 0 && (w < NW - 2 || h32(id) % 10 < 9)) {
          const amount = r100(orders_ * cplBase(m) * fatigue(d.story, w) * (0.85 + R() * 0.3))
          ads.push({ id: `ad-${id}-${w}`, listingId: id, week: W[w], amount, leadsFb: Math.round(orders_ * (1.05 + R() * 0.25)), account: '' })
        }
      }
    })
  }))

  // Les commandes : générées à partir du rythme de chaque fiche, puis tous les compteurs sont recalculés depuis elles
  const specs: OrderSpec[] = []
  weekly.forEach((x) => { if (!x.orders) return
    for (let i = 0; i < x.orders; i++) specs.push({ store: x.listingId.split('-')[0], sku: x.listingId.slice(x.listingId.indexOf('-') + 1, x.listingId.lastIndexOf('-')), country: x.listingId.slice(x.listingId.lastIndexOf('-') + 1), from: x.week, to: Math.min(x.week + WEEK, now), conf: x.confirmed / x.orders, deliv: x.confirmed ? x.delivered / x.confirmed : 0 }) })
  const orders = makeOrders(now, [...specs, ...testSpecs(now)])
  const cnt = countsFrom(orders)
  // historique Shopify : 40 semaines avant les commandes détaillées, au rythme des 2 premières semaines, avec une montée progressive et la saison
  const hist: Hist[] = []
  { let sd = 7; const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647 }
    const W0 = Math.min(...cnt.weekly.map((x) => x.week)), W1 = weekStart(W0 + WEEK + 12 * 3_600_000), h0 = weekStart(W0 - HIST_WEEKS * WEEK + 12 * 3_600_000), DW = [1, 1, 1.05, 1.05, 1.1, 1.1, 0.85]
    const first = new Map<string, number>(); cnt.weekly.forEach((x) => { if (x.week === W0 || x.week === W1) first.set(x.listingId, (first.get(x.listingId) ?? 0) + x.orders / 2) })
    listings.forEach((l) => { const base = (first.get(l.id) ?? 0) / 7; if (!base || l.status === 'test') return
      const niche = nicheOf(l.productId)
      for (let t = h0; t < W0; t += DAY_MS) { const day = dayStart(t + 3 * 3_600_000)
        const lam = base * (0.42 + 0.58 * (t - h0) / (W0 - h0)) * seasonOf(niche, day) * DW[(new Date(day).getDay() + 6) % 7]
        let n = Math.floor(lam); if (r() < lam - n) n++
        if (n) hist.push({ l: l.id, d: day, n }) } }) }
  weekly.length = 0; weekly.push(...cnt.weekly)

  // Comptes par pays
  ;[...used].forEach((m) => (ACC[m] ?? [[`Mobile Money ${CMAP[m].n}`, 'mobile']]).forEach(([name, kind], i) => accounts.push({ id: `${m}-${i}`, market: m, kind, name, opening: 0 })))
  const forwarders = FORWARDERS0.map((f) => ({ ...f }))
  const cat0 = { accounts, forwarders, markets: MARKET_COSTS } as unknown as Cat
  ads.forEach((a) => { const l = listings.find((x) => x.id === a.listingId)!; a.account = accFor(cat0, l.market, 'pay').id })

  // Expéditions reçues (stock) + en cours
  const pm = new Map<string, Listing[]>()
  listings.filter((l) => l.status !== 'test').forEach((l) => { const k = key(l.productId, l.market); pm.set(k, [...(pm.get(k) ?? []), l]) })
  let sn = 1
  pm.forEach((ls, k) => {
    const [pid, m] = k.split('|')
    const p = products[pid]; const d = DEFS[p.name]
    const R = rng('ship' + k)
    const wk = W.map((w) => ls.reduce((s, l) => s + (weekly.find((x) => x.listingId === l.id && x.week === w)?.units ?? 0), 0))
    const D = wk.reduce((s, v) => s + v, 0)
    const avg3 = (wk[NW - 2] + wk[NW - 3] + wk[NW - 4]) / 3
    const allStopped = ls.every((l) => l.status === 'arrete' || l.status === 'pause')
    const cover = COVER[k] ?? (allStopped ? 0.6 : 3.5 + (h32(k) % 60) / 10)
    const S = Math.round(allStopped ? 4 + (h32(k) % 12) : cover * avg3)
    stock[k] = S
    const total = D + S
    if (total <= 0) return
    const startW = d.start ?? 0
    const chunks = total > 40 && startW < 5 ? [Math.ceil(total * 0.52), total - Math.ceil(total * 0.52)] : [total]
    chunks.forEach((good, i) => {
      const recAt = i === 0 ? W[startW] - (2 + (h32(k) % 12)) * DAY_MS : W[3 + (h32(k + 'b') % 6)] + (h32(k) % 6) * DAY_MS
      const fw = fwdFor(cat0, d.origin, m, d.mode)
      const days = fwdDays(fw, d.mode) + PREP_DAYS
      const delay = Math.round(fw?.id === 'dxb' || fw?.id === 'eurofret' ? -2 + R() * 4 : fw?.id === 'afrikargo' ? -1 + R() * 12 : -2 + R() * 9)
      const created = recAt - (days + delay) * DAY_MS
      const defective = Math.round(good * (0.005 + R() * 0.035))
      const units = good + defective
      const estCost = r100(units * transitUnit(cat0, p, m) * (0.95 + R() * 0.1))
      const estWeight = Math.round(units * d.kg * 10) / 10
      shipments.push({ id: `EXP-${String(100 + sn++)}`, productId: pid, market: m, origin: d.origin, mode: d.mode, forwarder: fw?.id ?? '', units, unitPrice: p.cost, estWeight, estCost, createdAt: created, eta: created + days * DAY_MS, status: 'recue',
        rec: { at: recAt, units, defective, weight: Math.round(estWeight * (0.96 + R() * 0.14) * 10) / 10, shipCost: r100(estCost * (0.92 + R() * 0.26)), purchase: units * p.cost, account: accFor(cat0, m, 'pay').id } })
    })
  })

  // Tests en cours (commandes réelles du générateur)
  const LIVE: Record<string, [number, Verdict, number?]> = { 'kola-KO-BURN-SN': [12, 'cours'], 'kola-KO-BURN-CI': [12, 'cours'], 'volt-VG-PROJ-MA': [12, 'cours'], 'volt-VG-PROJ-KE': [5, 'cours'], 'lumio-LH-HARN-CI': [8, 'cours'], 'lumio-LH-HARN-CM': [12, 'valide', 1] }
  listings.filter((l) => l.status === 'test').forEach((l) => {
    const [days, verdict, decided] = LIVE[l.id] ?? [3, 'cours']
    const start = now - days * DAY_MS
    l.since = start
    tests.push({ id: `T-${l.id}`, productId: l.productId, listingId: l.id, store: l.store, market: l.market, start, budget: 90000 + (h32(l.id) % 5) * 30000, verdict, decidedAt: decided ? now - decided * DAY_MS : undefined, spent: decided ? 210000 : undefined, updatedAt: decided ? now - decided * DAY_MS : undefined })
    products[l.productId].createdAt = Math.min(products[l.productId].createdAt, start - DAY_MS)
  })
  // Historique : tests validés des produits du catalogue
  Object.values(products).filter((p) => p.phase === 'catalogue').forEach((p) => {
    const ls = listings.filter((l) => l.productId === p.id)
    ls.slice(0, h32(p.id) % 2 ? 2 : 1).forEach((l, i) => {
      const start = (DEFS[p.name].start ? W[DEFS[p.name].start! - 2] : W[0] - 21 * DAY_MS) + i * 3 * DAY_MS
      const orders_ = 14 + (h32(l.id) % 26), res = Math.round(orders_ * (0.55 + (h32(l.id + 'r') % 25) / 100))
      tests.push({ id: `T-${l.id}`, productId: p.id, listingId: l.id, store: l.store, market: l.market, start, budget: 150000, spent: 120000 + (h32(l.id) % 6) * 15000, verdict: 'valide', decidedAt: start + 10 * DAY_MS, pushedAt: start + 10 * DAY_MS, hist: { orders: orders_, res } })
    })
  })
  // Produits testés hors du générateur (validés en attente de stock, ou rejetés)
  const EXTRA: [string, Niche, string, string, number, number, Verdict, number, number, number][] = [
    // nom, niche, boutique, marché, prix, coût achat, verdict, jours depuis début, commandes, réservations
    ['Correcteur de posture', 'Seniors et Mobilité', 'volt', 'SN', 16900, 2400, 'valide', 24, 31, 21],
    ['Veilleuse projecteur bébé', 'Bébés et Petite enfance', 'lumio', 'CM', 18500, 2900, 'valide', 15, 26, 17],
    ['Sérum vitamine C', 'Beauté et Soins personnels', 'lumio', 'CI', 14500, 1800, 'rejete', 40, 22, 6],
    ['Tapis de yoga', 'Sport et Fitness', 'kola', 'ML', 15900, 3500, 'rejete', 55, 9, 3],
    ['Aspirateur voiture sans fil', 'Auto et Moto', 'volt', 'KE', 23900, 5200, 'rejete', 33, 14, 5],
    ['Aspirateur voiture sans fil', 'Auto et Moto', 'volt', 'SN', 23900, 5200, 'rejete', 33, 18, 6],
    ['Masque LED visage', 'Beauté et Soins personnels', 'volt', 'MA', 45900, 11800, 'rejete', 47, 12, 4],
    ['Brosse soufflante 3-en-1', 'Beauté et Soins personnels', 'lumio', 'GA', 24900, 4600, 'valide', 70, 28, 19],
    ['Raquette anti-moustiques', 'Anti-nuisibles', 'volt', 'SN', 9900, 1600, 'valide', 18, 34, 24],
    ['Coussin de grossesse', 'Maternité et Grossesse', 'lumio', 'CI', 21900, 4100, 'valide', 21, 27, 18],
    ['Caméra Wi-Fi intérieure', 'Sécurité et Protection', 'volt', 'MA', 26900, 6200, 'rejete', 38, 11, 4],
    ['Ring light 26 cm', 'Création de Contenu', 'lumio', 'CM', 15900, 2700, 'rejete', 44, 13, 5],
    ['Manette sans fil', 'Jeux et Divertissement', 'kola', 'ML', 17900, 3900, 'rejete', 29, 10, 3],
  ]
  EXTRA.forEach(([name, niche, store, m, price, cost, verdict, days, n, res]) => {
    const pid = slug(name)
    const valid = verdict === 'valide'
    products[pid] ??= { id: pid, name, niche, hue: h32(pid) % 360, cost, shipEst: r100(cost * 0.7), price, supplier: 'Fournisseur Yiwu (fictif)', createdAt: now - (days + 2) * DAY_MS, phase: valid ? 'catalogue' : 'rejete', kg: 0.4 + (h32(pid) % 8) / 10, cbm: cbmOf(0.4 + (h32(pid) % 8) / 10), mode: 'avion', origin: 'Chine' }
    if (valid) products[pid].phase = 'catalogue'
    const id = `${store}-${pid}-${m}`
    const start = now - days * DAY_MS
    const pushed = valid ? start + 11 * DAY_MS : undefined
    listings.push({ id, productId: pid, store, market: m, shopifyIds: [shopifyId(id)], url: `https://${SMAP[store].domain}/products/${pid}`, price, status: valid ? 'valide' : 'arrete', since: pushed ?? start + 12 * DAY_MS })
    used.add(m)
    tests.push({ id: `T-${id}`, productId: pid, listingId: id, store, market: m, start, budget: 150000, spent: 105000 + (h32(id) % 5) * 15000, verdict, decidedAt: start + 11 * DAY_MS, pushedAt: pushed, hist: { orders: n, res } })
  })
  // Brosse soufflante GA : déjà au catalogue mais jamais commandée → « À commander » ; correcteur : en transit ; gainer SN : commandé ; lampe CM : en transit
  const pend: [string, string, ShipStatus, number, number, number][] = [
    ['correcteur-de-posture', 'SN', 'transit', 9, 5, 150], ['lampe-solaire-led', 'CM', 'transit', 50, 0, 220], ['gainer-3-kg', 'SN', 'commandee', 2, 34, 120], ['diffuseur-d-aromes', 'CI', 'transit', 21, 0, 90],
  ]
  pend.forEach(([pid, m, status, ago_, _etaIn, units]) => {
    const p = products[pid]; const d = DEFS[p.name]
    const origin = d?.origin ?? 'Chine', mode = d?.mode ?? 'avion'
    const fw = fwdFor(cat0, origin, m, mode)
    const created = now - ago_ * DAY_MS
    shipments.push({ id: `EXP-${String(100 + sn++)}`, productId: pid, market: m, origin, mode, forwarder: fw?.id ?? '', units, unitPrice: p.cost, estWeight: Math.round(units * p.kg * 10) / 10, estCost: r100(units * transitUnit(cat0, p, m, mode)), createdAt: created, eta: created + (fwdDays(fw, mode) + PREP_DAYS) * DAY_MS, status })
  })
  // Trésorerie : reversements COD hebdo + achats et transport des expéditions reçues
  const lmap = Object.fromEntries(listings.map((l) => [l.id, l]))
  const byMW = new Map<string, { rev: number; cost: number }>()
  weekly.forEach((x) => { const l = lmap[x.listingId]; const c = MARKET_COSTS[l.market]; const k = `${l.market}|${x.week}`; const t = byMW.get(k) ?? { rev: 0, cost: 0 }
    const rev = x.delivered * l.price + (x.units - x.delivered) * l.price * EXTRA_UNIT
    t.rev += rev; t.cost += x.delivered * c.deliv + (x.ref ?? 0) * c.ret + rev * c.cod / 100; byMW.set(k, t) })
  let mn = 1
  byMW.forEach((t, k) => {
    const [m, w] = k.split('|'); const at = +w + 10 * DAY_MS
    if (at > now || t.rev <= 0) return
    moves.push({ id: `M${mn++}`, account: accFor(cat0, m, 'cod').id, at, amount: Math.round(t.rev), kind: 'cod', label: `Encaissé par les livreurs · ${wFull(+w)}` })
    moves.push({ id: `M${mn++}`, account: accFor(cat0, m, 'cod').id, at, amount: -Math.round(t.cost), kind: 'livraison', label: `Livraisons, retours et commission · ${wFull(+w)}` })
  })
  shipments.filter((s) => s.rec).forEach((s) => {
    moves.push({ id: `M${mn++}`, account: s.rec!.account, at: s.createdAt, amount: -s.rec!.purchase, kind: 'achat', label: `Achat stock · ${products[s.productId].name} · ${s.units} u.`, ref: s.id, productId: s.productId })
    moves.push({ id: `M${mn++}`, account: s.rec!.account, at: s.rec!.at, amount: -s.rec!.shipCost, kind: 'expedition', label: `Transit ${s.origin} → ${CMAP[s.market].n}`, ref: s.id, productId: s.productId })
  })
  shipments.filter((s) => !s.rec && s.createdAt <= now).forEach((s) => moves.push({ id: `M${mn++}`, account: accFor(cat0, s.market, 'pay').id, at: s.createdAt, amount: -s.units * s.unitPrice, kind: 'achat', label: `Achat stock · ${products[s.productId].name} · ${s.units} u.`, ref: s.id, productId: s.productId }))
  // Pub des tests (saisie à la mise à jour du test)
  tests.filter((t) => t.spent && t.start > W[0] - 21 * DAY_MS).forEach((t) => moves.push({ id: `pt-${t.id}`, account: accFor(cat0, t.market, 'pay').id, at: Math.min(now, t.decidedAt ?? t.start + 3 * DAY_MS), amount: -t.spent!, kind: 'pub_test', label: `Pub testing · ${products[t.productId].name} · ${t.market}`, ref: t.id, productId: t.productId }))
  tests.filter((t) => t.start > W[0]).forEach((t) => moves.push({ id: `ct-${t.id}`, account: accFor(cat0, t.market, 'pay').id, at: t.start, amount: -45000, kind: 'autre', cat: 'Créas testing', label: `2 créas de test · ${products[t.productId].name}`, manual: true, productId: t.productId }))
  // Frais saisis à la main (catégories du suivi de l'équipe)
  const ci = accFor(cat0, 'CI', 'pay').id, snA = accFor(cat0, 'SN', 'pay').id
  W.forEach((w, i) => {
    if (new Date(w).getDate() <= 7) moves.push({ id: `F${mn++}`, account: ci, at: w + 2 * DAY_MS, amount: -186000, kind: 'autre', cat: 'Shopify, apps et thème', label: 'Shopify, apps COD, thème, Konfirm', manual: true })
    if (i % 2 === 0) moves.push({ id: `F${mn++}`, account: snA, at: w + 3 * DAY_MS, amount: -120000, kind: 'autre', cat: 'Créas evergreen', label: 'Tournage UGC (2 vidéos) · produits en vente', manual: true })
    moves.push({ id: `F${mn++}`, account: ci, at: w + 5 * DAY_MS, amount: -(18000 + (h32(String(w)) % 9) * 1000), kind: 'autre', cat: 'Coût divers', label: 'Frais de retrait Mobile Money', manual: true })
  })
  // Virements internes : le mobile money remonte vers la banque quand elle existe
  accounts.filter((a) => a.kind === 'banque').forEach((b) => { const mo = accounts.find((a) => a.market === b.market && a.kind === 'mobile'); if (!mo) return
    W.slice(1, NW - 1).forEach((w, i) => { if (i % 3 !== 1) return; const amt = r100(400000 + (h32(b.id + w) % 900000)); moves.push({ id: `M${mn++}`, account: mo.id, at: w + 4 * DAY_MS, amount: -amt, kind: 'virement', label: `Virement vers ${b.name}` }); moves.push({ id: `M${mn++}`, account: b.id, at: w + 4 * DAY_MS, amount: amt, kind: 'virement', label: `Virement depuis ${mo.name}` }) }) })
  // Solde d'ouverture : jamais négatif sur l'historique
  const AG: [string, string, string[], number, number][] = [['AG1', 'Rapido Express', ['CI', 'SN', 'ML', 'BF', 'GN', 'NE'], 150, 7], ['AG2', 'Kola Logistique', ['CM', 'GA', 'CG', 'CF', 'TD', 'CD'], 200, 10], ['AG3', 'Atlas Livraison', ['MA'], 100, 5], ['AG4', 'Simba Delivery', ['KE', 'ZM'], 120, 7]]
  const agencies: Agency[] = AG.map(([id, name, ms, storage, payoutDays]) => ({ id, name, kind: 'agence', contact: '', rates: Object.fromEntries(ms.map((m) => [m, { ...MARKET_COSTS[m] }])), storage, extras: [], payoutDays }))
  const cat = { products: Object.values(products), tests, listings, stock, shipments, accounts, moves, ads, weekly, daily: cnt.daily, hist, reorderWeeks: 3, markets: { ...MARKET_COSTS }, tickets: [15000, 29900], forwarders, agencies } as Cat
  accounts.forEach((a) => {
    const fl = allMoves(cat).filter((x) => x.account === a.id).sort((x, y) => x.at - y.at)
    let run = 0, min = 0; fl.forEach((x) => { run += x.amount; min = Math.min(min, run) })
    a.opening = Math.round((-min + (a.kind === 'banque' ? 2500000 : 300000) + (h32(a.id) % 1500000)) / 1000) * 1000
  })
  return { cat, orders }
}

// Mouvements dérivés des dépenses pub (une ligne par compte et par semaine)
export function allMoves(cat: Cat): Move[] {
  const g = new Map<string, { amt: number; n: number }>()
  cat.ads.forEach((a) => { const k = `${a.account}|${a.week}`; const x = g.get(k) ?? { amt: 0, n: 0 }; x.amt += a.amount; x.n++; g.set(k, x) })
  const ad: Move[] = [...g].map(([k, x]) => { const [acc, w] = k.split('|'); return { id: `pub-${k}`, account: acc, at: +w + 7 * DAY_MS - 3_600_000, amount: -x.amt, kind: 'pub', label: `Pub Meta · ${wFull(+w)} · ${x.n} produit${x.n > 1 ? 's' : ''}` } })
  return [...cat.moves, ...ad]
}
export const balance = (cat: Cat, accId: string, until = Infinity) => (cat.accounts.find((a) => a.id === accId)?.opening ?? 0) + allMoves(cat).filter((m) => m.account === accId && m.at <= until).reduce((s, m) => s + m.amount, 0)

// ---------- Analyse ----------
export type DState = 'test' | 'a_commander' | 'transit' | 'vente' | 'recommander' | 'rupture' | 'pause' | 'arrete'
export const DS: Record<DState, { label: string; cls: string; dot: string; hint: string }> = {
  vente: { label: 'En vente', cls: 'bg-pos/10 text-pos', dot: 'bg-pos', hint: 'Stock disponible, le produit tourne.' },
  recommander: { label: 'À recommander', cls: 'bg-warn/15 text-warn', dot: 'bg-warn', hint: 'Le stock couvre moins de semaines que le délai d’un réapprovisionnement.' },
  rupture: { label: 'En rupture', cls: 'bg-neg/10 text-neg', dot: 'bg-neg', hint: 'Stock à zéro alors que le produit est en vente.' },
  transit: { label: 'En transit', cls: 'bg-info/10 text-info', dot: 'bg-info', hint: 'Une expédition est en route vers ce marché.' },
  a_commander: { label: 'À commander', cls: 'bg-gold/25 text-goldink dark:text-gold', dot: 'bg-gold', hint: 'Test validé et poussé au catalogue : il faut créer une expédition.' },
  pause: { label: 'En pause', cls: 'bg-muted/15 text-muted', dot: 'bg-muted', hint: 'Mis en pause à la main (pub coupée), stock conservé.' },
  arrete: { label: 'Arrêté', cls: 'bg-surface2 text-muted line-through decoration-1', dot: 'bg-ink/40', hint: 'On a arrêté de le vendre sur ce marché.' },
  test: { label: 'En test', cls: 'bg-gold/10 text-goldink ring-1 ring-inset ring-gold/50 dark:text-gold', dot: 'bg-gold/60', hint: 'Test en cours, sans stock.' },
}
export const DS_ORDER: DState[] = ['vente', 'recommander', 'rupture', 'transit', 'a_commander', 'pause', 'arrete']

export type Index = ReturnType<typeof indexCat>
export function indexCat(cat: Cat, now: number) {
  const W = weekList(now)
  const pmap = Object.fromEntries(cat.products.map((p) => [p.id, p]))
  const lmap = Object.fromEntries(cat.listings.map((l) => [l.id, l]))
  const wk = new Map<string, Weekly>(); cat.weekly.forEach((x) => wk.set(`${x.listingId}|${x.week}`, x))
  const dk = new Map<string, Daily>(); (cat.daily ?? []).forEach((x) => dk.set(`${x.listingId}|${x.day}`, x))
  const ad = new Map<string, AdSpend>(); cat.ads.forEach((x) => { const k = `${x.listingId}|${x.week}`; const o = ad.get(k); ad.set(k, o ? { ...o, amount: o.amount + x.amount, leadsFb: (o.leadsFb ?? 0) + (x.leadsFb ?? 0) || undefined } : x) })
  const pm = new Map<string, Listing[]>(); cat.listings.forEach((l) => { const k = key(l.productId, l.market); pm.set(k, [...(pm.get(k) ?? []), l]) })
  const delivPM = (k: string) => W.map((w) => (pm.get(k) ?? []).reduce((s, l) => s + (wk.get(`${l.id}|${w}`)?.delivered ?? 0), 0))
  const avg3 = (k: string) => { const d = delivPM(k); return (d[NW - 2] + d[NW - 3] + d[NW - 4]) / 3 }
  const pending = (k: string) => cat.shipments.filter((s) => s.status !== 'recue' && key(s.productId, s.market) === k)
  const unit = (pid: string, m: string) => {
    const rec = cat.shipments.filter((s) => s.rec && s.productId === pid && s.market === m)
    const good = rec.reduce((s, x) => s + x.rec!.units - x.rec!.defective, 0)
    const p = pmap[pid]
    if (!good) return { purchase: p.cost, ship: transitUnit(cat, p, m), real: false }
    return { purchase: rec.reduce((s, x) => s + x.rec!.purchase, 0) / good, ship: rec.reduce((s, x) => s + x.rec!.shipCost, 0) / good, real: true }
  }
  const state = (pid: string, m: string): DState => {
    const ls = pm.get(key(pid, m)) ?? []
    if (!ls.length) return 'arrete'
    if (ls.some((l) => l.status === 'vente')) {
      const st = cat.stock[key(pid, m)] ?? 0
      if (st <= 0) return 'rupture'
      const a = avg3(key(pid, m))
      return a > 0 && st / a < cat.reorderWeeks ? 'recommander' : 'vente'
    }
    if (ls.some((l) => l.status === 'valide')) return pending(key(pid, m)).length ? 'transit' : 'a_commander'
    if (ls.some((l) => l.status === 'test')) return 'test'
    if (ls.some((l) => l.status === 'pause')) return 'pause'
    return 'arrete'
  }
  const marketsOf = (pid: string) => [...new Set(cat.listings.filter((l) => l.productId === pid && l.status !== 'test').map((l) => l.market))]
  return { W, pmap, lmap, wk, dk, ad, pm, delivPM, avg3, pending, unit, state, marketsOf }
}

// Économie d'une fiche boutique × marché sur une semaine : vue à l'unité (achat et transit répartis sur les unités vendues)
export type Econ = { orders: number; confirmed: number; delivered: number; dcoh: number; ref: number; units: number; revenue: number; purchase: number; ship: number; delivery: number; returns: number; cod: number; spend: number; complete: boolean; active: boolean }
type Cnt = { orders: number; confirmed: number; delivered: number; units: number; dcoh?: number; ref?: number }
function econ(cat: Cat, ix: Index, l: Listing, x: Cnt, w: number, f = 1): Econ {
  const u = ix.unit(l.productId, l.market), c = mc(cat, l.market), a = ix.ad.get(`${l.id}|${w}`)
  const revenue = x.delivered * l.price + (x.units - x.delivered) * l.price * EXTRA_UNIT
  const wk = ix.wk.get(`${l.id}|${w}`)
  return { orders: x.orders, confirmed: x.confirmed, delivered: x.delivered, dcoh: x.dcoh ?? 0, ref: x.ref ?? 0, units: x.units, revenue, purchase: x.units * u.purchase, ship: x.units * u.ship, delivery: x.delivered * c.deliv,
    returns: (x.ref ?? 0) * c.ret, cod: revenue * c.cod / 100, spend: (a?.amount ?? 0) * f, complete: !wk?.orders || !!a, active: (wk?.orders ?? 0) > 0 }
}
export function listingWeek(cat: Cat, ix: Index, l: Listing, w: number): Econ | null {
  const x = ix.wk.get(`${l.id}|${w}`); if (!x) return null
  return econ(cat, ix, l, x, w)
}
// Une partie de semaine (période choisie) : compteurs exacts au jour près ; la pub, saisie à la semaine, au prorata des jours
export function listingSpan(cat: Cat, ix: Index, l: Listing, x: WW): Econ | null {
  if (x.f >= 0.999) return listingWeek(cat, ix, l, x.w)
  const t: Cnt = { orders: 0, confirmed: 0, delivered: 0, units: 0, dcoh: 0, ref: 0 }
  let any = false
  for (let d = dayStart(x.from); d <= x.to; d = dayStart(d + 36 * 3_600_000)) { const r = ix.dk.get(`${l.id}|${d}`); if (!r) continue; any = true
    t.orders += r.orders; t.confirmed += r.confirmed; t.delivered += r.delivered; t.units += r.units; t.dcoh! += r.dcoh; t.ref! += r.ref }
  if (!any && !ix.ad.get(`${l.id}|${x.w}`)) return null
  return econ(cat, ix, l, t, x.w, x.f)
}
export const marginOf = (e: { revenue: number; purchase: number; ship: number; delivery: number; returns: number; cod: number }) => e.revenue - e.purchase - e.ship - e.delivery - e.returns - e.cod
export type WeekRow = { week: number; label: string; partial: boolean; orders: number; confirmed: number; dcoh: number; delivered: number; units: number; spend: number | null; missing: number; leadsFb: number; revenue: number; purchase: number; ship: number; delivery: number; returns: number; cod: number; margin: number; profit: number | null; cpl: number | null; cpa: number | null; breakeven: number | null }
type PF = { market?: string; store?: string; pred?: (l: Listing) => boolean }
const lsOf = (cat: Cat, pid: string, f: PF) => cat.listings.filter((l) => l.productId === pid && (!f.market || l.market === f.market) && (!f.store || l.store === f.store) && (!f.pred || f.pred(l)))
function rowOf(ix: Index, ls: Listing[], w: number, i: number, get: (l: Listing) => Econ | null): WeekRow {
  const t = { orders: 0, confirmed: 0, dcoh: 0, delivered: 0, units: 0, revenue: 0, purchase: 0, ship: 0, delivery: 0, returns: 0, cod: 0, spend: 0, leadsFb: 0, missing: 0, active: 0 }
  ls.forEach((l) => { const e = get(l); if (!e) return
    ;(['orders', 'confirmed', 'dcoh', 'delivered', 'units', 'revenue', 'purchase', 'ship', 'delivery', 'returns', 'cod', 'spend'] as const).forEach((k) => { t[k] += e[k] as number })
    if (e.active) { t.active++; if (!e.complete) t.missing++; t.leadsFb += ix.ad.get(`${l.id}|${w}`)?.leadsFb ?? 0 } })
  const partial = i === NW - 1
  const hasSpend = t.active > 0 && t.missing === 0
  const margin = marginOf(t)
  return { week: w, label: wLabel(w), partial, orders: t.orders, confirmed: t.confirmed, dcoh: t.dcoh, delivered: t.delivered, units: t.units, spend: hasSpend ? t.spend : null, missing: t.missing, leadsFb: t.leadsFb, revenue: t.revenue, purchase: t.purchase, ship: t.ship, delivery: t.delivery, returns: t.returns, cod: t.cod, margin,
    profit: hasSpend && !partial ? margin - t.spend : null, cpl: hasSpend && t.orders ? t.spend / t.orders : null, cpa: hasSpend && t.delivered && !partial ? t.spend / t.delivered : null, breakeven: t.delivered ? margin / t.delivered : null }
}
export function productWeeks(cat: Cat, ix: Index, pid: string, f: PF, _fee?: number): WeekRow[] {
  const ls = lsOf(cat, pid, f)
  return ix.W.map((w, i) => rowOf(ix, ls, w, i, (l) => listingWeek(cat, ix, l, w)))
}
// Somme d'un produit sur la période choisie : semaines entières, et parties de semaine comptées au jour près
export function productPeriod(cat: Cat, ix: Index, pid: string, f: PF, ww: WW[]) {
  const ls = lsOf(cat, pid, f)
  const rows = ww.map((x) => rowOf(ix, ls, x.w, x.i, (l) => listingSpan(cat, ix, l, x)))
  return sumRowsP(rows, ww.map((x) => ({ ...x, f: 1 })))
}
export const sumRows = (rows0: WeekRow[]) => {
  const rows = rows0.filter((r) => r.profit !== null)
  const t = rows.reduce((s, r) => ({ orders: s.orders + r.orders, delivered: s.delivered + r.delivered, units: s.units + r.units, spend: s.spend + (r.spend ?? 0), revenue: s.revenue + r.revenue, purchase: s.purchase + r.purchase, ship: s.ship + r.ship, delivery: s.delivery + r.delivery, returns: s.returns + r.returns, cod: s.cod + r.cod, margin: s.margin + r.margin }), { orders: 0, delivered: 0, units: 0, spend: 0, revenue: 0, purchase: 0, ship: 0, delivery: 0, returns: 0, cod: 0, margin: 0 })
  return { ...t, profit: t.margin - t.spend, cpa: t.delivered ? t.spend / t.delivered : 0, breakeven: t.delivered ? t.margin / t.delivered : 0, price: t.delivered ? t.revenue / t.delivered : 0 }
}
// Fiche de rentabilité estimée d'un produit dans un marché (avant le test)
export function unitSheet(cat: Cat, p: Prod, m: string, mode = p.mode) {
  const c = mc(cat, m), transit = transitUnit(cat, p, m, mode), dr = delivR(m), cr = confR(m)
  const ret = c.ret * (1 - dr) / dr, cod = p.price * c.cod / 100
  const cost = p.cost + transit + c.deliv + ret + cod
  const margin = p.price - cost
  return { purchase: p.cost, transit, deliv: c.deliv, ret, cod, cost, margin, cpaFb: margin * cr * dr, cr, dr }
}
export function trendOf(vals: number[]) {
  // 3 dernières semaines complètes contre les 3 précédentes
  const a = vals.slice(-4, -1), b = vals.slice(-7, -4)
  const sa = a.reduce((s, v) => s + v, 0), sb = b.reduce((s, v) => s + v, 0)
  if (sb < 4) return { kind: sa > 0 ? 'nouveau' : 'aucun', delta: null as number | null }
  const d = (sa - sb) / sb
  return { kind: d > 0.1 ? 'hausse' : d < -0.1 ? 'baisse' : 'stable', delta: d * 100 }
}

// Statistiques d'un test (commandes réelles pour les tests en cours, chiffres saisis pour l'historique)
export function testStats(cat: Cat, t: Test, p: Prod, orders: Order[], now: number) {
  const man = t.manual
  const os = t.hist || man ? [] : orders.filter((o) => o.store === t.store && o.country === t.market && o.product.name === p.name && o.createdAt >= t.start)
  const n = man ? man.orders : t.hist ? t.hist.orders : os.length
  const res = man ? man.res : t.hist ? t.hist.res : os.filter((o) => o.status === 'liste_attente').length
  const no = man ? man.no : os.filter((o) => o.status === 'annulee').length, unr = man ? Math.max(0, man.orders - man.res - man.no) : os.filter((o) => o.status === 'injoignable').length
  const decided = man ? man.orders : t.hist ? n : res + no + unr
  const end = t.decidedAt && t.verdict !== 'cours' && t.verdict !== 'prolonge' ? t.decidedAt : now
  const days = Math.max(0, Math.floor((end - t.start) / DAY_MS))
  const spend = t.spent ?? Math.round(t.budget * Math.min(1, days / 12) / 100) * 100
  const cpa = res ? spend / res : 0
  const max = Math.max(0, unitSheet(cat, p, t.market).margin * delivR(t.market))
  const resR = decided ? (res / decided) * 100 : 0
  const nd = Math.min(Math.max(days, 1), 14)
  const daily: number[] = Array.from({ length: nd }, (_, i) => { const d0 = now - (nd - i) * DAY_MS; return os.filter((o) => o.createdAt >= d0 && o.createdAt < d0 + DAY_MS).length })
  return { os, n, res, no, unr, resR, days, spend, cpa, max, daily }
}

// Où est l'argent à un instant donné
export function moneyMap(cat: Cat, ix: Index, now: number, fee: number) {
  const cash = cat.accounts.reduce((s, a) => s + balance(cat, a.id, now), 0)
  let stock = 0, stockUnits = 0
  Object.entries(cat.stock).forEach(([k, u]) => { if (u <= 0) return; const [pid, m] = k.split('|'); const c = ix.unit(pid, m); stock += u * (c.purchase + c.ship); stockUnits += u })
  const pend = cat.shipments.filter((s) => s.status !== 'recue')
  const transit = pend.reduce((s, x) => s + x.units * x.unitPrice, 0), transportDue = pend.reduce((s, x) => s + x.estCost, 0)
  const couriers = Object.values(courierDue(cat, now)).reduce((s, v) => s + Math.max(0, v.due), 0); void fee
  return { cash, stock, stockUnits, transit, transportDue, couriers, total: cash + stock + transit + couriers }
}

// Une commande passe « livrée » (ou n'est plus livrée) : la semaine de livraison, le CA et le stock suivent
export function applyDelivery(cat: Cat, o: Order, sign: 1 | -1, now: number): Cat {
  if (o.test) return cat
  const pid = slug(o.product.name), lid = `${o.store}-${o.product.sku}-${o.country}`, w = weekStart(now)
  const units = Math.max(1, o.qty || 1)
  void lid; void w // les compteurs (CA, livrées) sont recalculés depuis les commandes ; ici seul le stock bouge
  const k = key(pid, o.country)
  const stock = k in cat.stock ? { ...cat.stock, [k]: Math.max(0, cat.stock[k] - sign * units) } : cat.stock
  return { ...cat, stock }
}

// Argent chez les livreurs, par pays : ce que les livreurs ont encaissé (colis livrés, moins leurs frais : livraison, retours, commission)
// moins ce qu'ils ont déjà reversé (entrées « Reversement livreurs » et sorties « Coût de livraison » sur les comptes du pays).
export function courierDue(cat: Cat, now: number, only?: string) {
  const lmap = Object.fromEntries(cat.listings.map((l) => [l.id, l]))
  const curW = weekStart(now)
  const per: Record<string, { gross: number; fees: number; paid: number; due: number; last: number; lastAt: number; weeks: number }> = {}
  const get = (m: string) => (per[m] ??= { gross: 0, fees: 0, paid: 0, due: 0, last: 0, lastAt: 0, weeks: 0 })
  cat.weekly.forEach((x) => { const l = lmap[x.listingId]; if (!l || (only && l.market !== only) || x.week > now) return
    const c = mc(cat, l.market), t = get(l.market)
    const rev = x.delivered * l.price + (x.units - x.delivered) * l.price * EXTRA_UNIT
    t.gross += rev; t.fees += x.delivered * c.deliv + (x.ref ?? 0) * c.ret + rev * c.cod / 100 })
  const accM = Object.fromEntries(cat.accounts.map((a) => [a.id, a.market]))
  cat.moves.forEach((mv) => { if ((mv.kind !== 'cod' && mv.kind !== 'livraison') || mv.at > now) return; const m = accM[mv.account]; if (!m || (only && m !== only)) return
    const t = get(m); t.paid += mv.amount; if (mv.kind === 'cod' && mv.at > t.lastAt) { t.lastAt = mv.at; t.last = mv.amount } })
  Object.entries(per).forEach(([m, t]) => { t.due = Math.round(t.gross - t.fees - t.paid); t.weeks = t.lastAt ? Math.floor((now - t.lastAt) / WEEK) : 99; void m })
  return per
}
// Ajoute une dépense pub à une fiche produit × boutique × pays pour une semaine (s'additionne à ce qui est déjà saisi)
export function addAd(cat: Cat, listingId: string, week: number, amount: number, account: string): Cat {
  return { ...cat, ads: [...cat.ads, { id: `ad-${listingId}-${week}-${Date.now()}`, listingId, week, amount, account }] }
}
export const accMarket = (cat: Cat, accId: string) => cat.accounts.find((a) => a.id === accId)?.market ?? ''
// Économie d'une semaine regroupée (par pays, produit, boutique…) — vue à l'unité, semaines dont la pub est saisie seulement si complete
export type Agg = { orders: number; confirmed: number; delivered: number; dcoh: number; ref: number; units: number; revenue: number; margin: number; marginC: number; spend: number; missing: number }
const addE = (g: Record<string, Agg>, k: string, e: Econ) => { const t = (g[k] ??= { ...AGG0 })
  t.orders += e.orders; t.confirmed += e.confirmed; t.delivered += e.delivered; t.dcoh += e.dcoh; t.ref += e.ref; t.units += e.units; t.revenue += e.revenue; t.margin += marginOf(e); t.marginC += marginOf(e); t.spend += e.spend; if (e.active && !e.complete) t.missing++ }
export function aggWeek(cat: Cat, ix: Index, w: number, by: (l: Listing) => string, pred: (l: Listing) => boolean = () => true) {
  const g: Record<string, Agg> = {}
  cat.listings.forEach((l) => { if (l.status === 'test' || !pred(l)) return; const e = listingWeek(cat, ix, l, w); if (e) addE(g, by(l), e) })
  return g
}
export const addAgg = (a: Agg, b: Agg): Agg => ({ orders: a.orders + b.orders, confirmed: a.confirmed + b.confirmed, delivered: a.delivered + b.delivered, dcoh: a.dcoh + b.dcoh, ref: a.ref + b.ref, units: a.units + b.units, revenue: a.revenue + b.revenue, margin: a.margin + b.margin, marginC: a.marginC + b.marginC, spend: a.spend + b.spend, missing: a.missing + b.missing })
// Pub des tests et charges d'une période, par pays (le pays du compte débité) : pour un bénéfice par pays qui s'additionne au total
export function countryCosts(cat: Cat, from: number, to: number) {
  const accM = Object.fromEntries(cat.accounts.map((a) => [a.id, a.market]))
  const out: Record<string, { pubTest: number; charges: number }> = {}
  allMoves(cat).forEach((m) => { if (m.at < from || m.at > to) return
    const k = m.kind === 'pub_test' ? 'pubTest' : m.kind === 'autre' && m.amount < 0 ? 'charges' : null; if (!k) return
    const t = (out[accM[m.account]] ??= { pubTest: 0, charges: 0 }); t[k] += -m.amount })
  return out
}
export const AGG0: Agg = { orders: 0, confirmed: 0, delivered: 0, dcoh: 0, ref: 0, units: 0, revenue: 0, margin: 0, marginC: 0, spend: 0, missing: 0 }
export function aggWeeks(cat: Cat, ix: Index, ws: number[], by: (l: Listing) => string, pred?: (l: Listing) => boolean) {
  const out: Record<string, Agg> = {}
  ws.forEach((w) => Object.entries(aggWeek(cat, ix, w, by, pred)).forEach(([k, v]) => { out[k] = addAgg(out[k] ?? AGG0, v) }))
  return out
}

// ---------------------------------------------------------------- Période choisie dans les filtres
// Les chiffres de la vue à l'unité sont tenus par semaine (mercredi → mardi). Pour une période quelconque, chaque semaine
// compte au prorata des jours couverts (semaine en cours : jours écoulés). Les mouvements d'argent, eux, sont datés au jour près.
export type WW = { w: number; i: number; f: number; from: number; to: number }
export function weekWeights(ix: Index, from: number, to: number, now: number): WW[] {
  return ix.W.map((w, i) => { const e = Math.min(i < NW - 1 ? ix.W[i + 1] : w + WEEK, now); const len = Math.max(1, e - w)
    const a = Math.max(from, w), b = Math.min(to + 1, e), ov = Math.max(0, b - a); return { w, i, f: Math.min(1, ov / len), from: a, to: b - 1 } }).filter((x) => x.f > 0.001)
}
export const prevRange = (from: number, to: number) => ({ from: from - (to - from) - 1, to: from - 1 })
export function aggPeriod(cat: Cat, ix: Index, ww: WW[], by: (l: Listing) => string, pred: (l: Listing) => boolean = () => true) {
  const g: Record<string, Agg> = {}
  ww.forEach((x) => cat.listings.forEach((l) => { if (l.status === 'test' || !pred(l)) return; const e = listingSpan(cat, ix, l, x); if (e) addE(g, by(l), e) }))
  return g
}
export function sumRowsP(rows: WeekRow[], ww: WW[]) {
  const fm = new Map(ww.map((x) => [x.w, x.f]))
  const inP = rows.filter((r) => fm.has(r.week))
  const sel = inP // toutes les lignes comptent, comme dans Santé financière ; la pub non saisie est signalée à part
  const t = sel.reduce((s, r) => { const f = fm.get(r.week)!; return { orders: s.orders + r.orders * f, confirmed: s.confirmed + r.confirmed * f, dcoh: s.dcoh + r.dcoh * f, delivered: s.delivered + r.delivered * f, units: s.units + r.units * f, spend: s.spend + (r.spend ?? 0) * f, revenue: s.revenue + r.revenue * f, purchase: s.purchase + r.purchase * f, ship: s.ship + r.ship * f, delivery: s.delivery + r.delivery * f, returns: s.returns + r.returns * f, cod: s.cod + r.cod * f, margin: s.margin + r.margin * f } },
    { orders: 0, confirmed: 0, dcoh: 0, delivered: 0, units: 0, spend: 0, revenue: 0, purchase: 0, ship: 0, delivery: 0, returns: 0, cod: 0, margin: 0 })
  return { ...t, profit: t.margin - t.spend, cpa: t.delivered ? t.spend / t.delivered : 0, breakeven: t.delivered ? t.margin / t.delivered : 0, price: t.delivered ? t.revenue / t.delivered : 0, missingWeeks: inP.length - sel.length }
}
