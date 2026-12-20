// Données de démonstration — toutes fictives.
export type StatusKey =
  | 'nouvelle' | 'contactee' | 'discussion' | 'a_traiter' | 'confirmee' | 'reportee'
  | 'injoignable' | 'annulee' | 'envoyee' | 'en_livraison' | 'livree' | 'refusee' | 'liste_attente'

export const STATUS: Record<StatusKey, { label: string; cls: string; dot: string; group: string }> = {
  nouvelle: { label: 'Nouvelle', cls: 'text-slate-600 bg-slate-500/10 dark:text-slate-300', dot: 'bg-slate-400', group: 'confirmation' },
  contactee: { label: 'Contactée', cls: 'text-blue-700 bg-blue-500/10 dark:text-blue-300', dot: 'bg-blue-500', group: 'confirmation' },
  discussion: { label: 'En discussion', cls: 'text-violet-700 bg-violet-500/10 dark:text-violet-300', dot: 'bg-violet-500', group: 'confirmation' },
  a_traiter: { label: 'À traiter', cls: 'text-fuchsia-700 bg-fuchsia-500/10 dark:text-fuchsia-300', dot: 'bg-fuchsia-500', group: 'confirmation' },
  confirmee: { label: 'Confirmée', cls: 'text-emerald-700 bg-emerald-500/10 dark:text-emerald-300', dot: 'bg-emerald-500', group: 'confirmation' },
  reportee: { label: 'Reportée', cls: 'text-amber-700 bg-amber-500/10 dark:text-amber-300', dot: 'bg-amber-500', group: 'confirmation' },
  injoignable: { label: 'Injoignable', cls: 'text-orange-700 bg-orange-500/10 dark:text-orange-300', dot: 'bg-orange-500', group: 'confirmation' },
  annulee: { label: 'Annulée', cls: 'text-red-700 bg-red-500/10 dark:text-red-300', dot: 'bg-red-500', group: 'confirmation' },
  envoyee: { label: 'Envoyée 3PL', cls: 'text-cyan-700 bg-cyan-500/10 dark:text-cyan-300', dot: 'bg-cyan-500', group: 'livraison' },
  en_livraison: { label: 'En livraison', cls: 'text-sky-700 bg-sky-500/10 dark:text-sky-300', dot: 'bg-sky-500', group: 'livraison' },
  livree: { label: 'Livrée', cls: 'text-teal-700 bg-teal-500/10 dark:text-teal-300', dot: 'bg-teal-500', group: 'livraison' },
  refusee: { label: 'Refusée', cls: 'text-rose-700 bg-rose-500/10 dark:text-rose-300', dot: 'bg-rose-500', group: 'livraison' },
  liste_attente: { label: 'Liste d’attente', cls: 'text-yellow-800 bg-yellow-400/20 dark:text-yellow-200', dot: 'bg-yellow-400', group: 'test' },
}
export const STATUS_ORDER: StatusKey[] = ['nouvelle', 'contactee', 'discussion', 'a_traiter', 'confirmee', 'reportee', 'liste_attente', 'injoignable', 'annulee', 'envoyee', 'en_livraison', 'livree', 'refusee']

export const MOTIFS: Record<string, string> = {
  pas_reponse: 'Pas de réponse', sans_whatsapp: 'Numéro sans WhatsApp', numero_invalide: 'Numéro invalide',
  pas_commande: 'N’a pas commandé', prix: 'Prix contesté', change_avis: 'A changé d’avis', doublon: 'Doublon',
  hors_zone: 'Adresse hors zone', absent: 'Absent à la livraison', refus_porte: 'Refus à la porte',
  test_pas_interesse: 'Test : ne veut pas attendre',
}

export type Country = { c: string; n: string; iso: string; cur: string; rate: number; tz: number; tzL: string; lang: string; prefix: string; cities: string[]; first: string[]; last: string[]; weight: number }

export const COUNTRIES: Country[] = [
  { c: 'CI', n: "Côte d'Ivoire", iso: 'XOF', cur: 'FCFA', rate: 1, tz: 0, tzL: 'UTC+0', lang: 'Français', prefix: '+225 07', cities: ['Cocody, Abidjan', 'Yopougon, Abidjan', 'Marcory, Abidjan', 'Bouaké', 'San-Pédro'], first: ['Aya', 'Koffi', 'Adjoua', 'Yao', 'Awa', 'Serge'], last: ['Kouassi', 'Yao', 'Konan', 'Koné', 'Bamba', 'Traoré'], weight: 286 },
  { c: 'SN', n: 'Sénégal', iso: 'XOF', cur: 'FCFA', rate: 1, tz: 0, tzL: 'UTC+0', lang: 'Français · Wolof (vocaux)', prefix: '+221 77', cities: ['Parcelles, Dakar', 'Plateau, Dakar', 'Thiès', 'Saint-Louis', 'Mbour'], first: ['Moussa', 'Fatou', 'Ousmane', 'Aminata', 'Cheikh', 'Awa'], last: ['Diallo', 'Ndiaye', 'Fall', 'Sow', 'Gueye', 'Diop'], weight: 198 },
  { c: 'CM', n: 'Cameroun', iso: 'XAF', cur: 'FCFA', rate: 1, tz: 1, tzL: 'UTC+1', lang: 'Français · Anglais', prefix: '+237 6', cities: ['Bonapriso, Douala', 'Akwa, Douala', 'Bastos, Yaoundé', 'Bafoussam'], first: ['Arnaud', 'Brice', 'Laure', 'Christelle', 'Junior'], last: ['Fotso', 'Mbarga', 'Nkoulou', 'Tchami', 'Ekane'], weight: 154 },
  { c: 'MA', n: 'Maroc', iso: 'MAD', cur: 'MAD', rate: 1 / 61, tz: 1, tzL: 'UTC+1', lang: 'Français · Darija', prefix: '+212 6', cities: ['Maârif, Casablanca', 'Agdal, Rabat', 'Guéliz, Marrakech', 'Tanger'], first: ['Youssef', 'Nadia', 'Salma', 'Mehdi', 'Imane'], last: ['Amrani', 'Benali', 'Idrissi', 'Tazi', 'Alaoui'], weight: 131 },
  { c: 'ML', n: 'Mali', iso: 'XOF', cur: 'FCFA', rate: 1, tz: 0, tzL: 'UTC+0', lang: 'Français · Bambara (vocaux)', prefix: '+223 76', cities: ['ACI 2000, Bamako', 'Hippodrome, Bamako', 'Kati', 'Ségou'], first: ['Ibrahim', 'Mariam', 'Seydou', 'Kadiatou'], last: ['Traoré', 'Keïta', 'Coulibaly', 'Diarra'], weight: 96 },
  { c: 'BF', n: 'Burkina Faso', iso: 'XOF', cur: 'FCFA', rate: 1, tz: 0, tzL: 'UTC+0', lang: 'Français · Mooré (vocaux)', prefix: '+226 70', cities: ['Ouaga 2000, Ouagadougou', 'Gounghin, Ouagadougou', 'Bobo-Dioulasso'], first: ['Aminata', 'Issouf', 'Rasmata', 'Boukary'], last: ['Ouédraogo', 'Sawadogo', 'Kaboré', 'Zongo'], weight: 88 },
  { c: 'KE', n: 'Kenya', iso: 'KES', cur: 'KES', rate: 1 / 4.6, tz: 3, tzL: 'UTC+3', lang: 'Anglais · Swahili', prefix: '+254 7', cities: ['Westlands, Nairobi', 'Kilimani, Nairobi', 'Mombasa', 'Kisumu'], first: ['Brian', 'Peter', 'Faith', 'Kevin', 'Mercy'], last: ['Otieno', 'Kamau', 'Wanjiru', 'Mwangi', 'Achieng'], weight: 84 },
  { c: 'CD', n: 'RD Congo', iso: 'USD', cur: '$', rate: 1 / 600, tz: 1, tzL: 'UTC+1 / +2', lang: 'Français · Lingala', prefix: '+243 81', cities: ['Gombe, Kinshasa', 'Limete, Kinshasa', 'Lubumbashi', 'Goma'], first: ['Grace', 'Patrick', 'Divine', 'Glody'], last: ['Mbuyi', 'Kabila', 'Tshibanda', 'Lukusa'], weight: 72 },
  { c: 'GA', n: 'Gabon', iso: 'XAF', cur: 'FCFA', rate: 1, tz: 1, tzL: 'UTC+1', lang: 'Français', prefix: '+241 77', cities: ['Louis, Libreville', 'Akanda', 'Port-Gentil'], first: ['Chancelle', 'Ulrich', 'Marlène'], last: ['Ndong', 'Mba', 'Obame'], weight: 47 },
  { c: 'CG', n: 'Congo-Brazzaville', iso: 'XAF', cur: 'FCFA', rate: 1, tz: 1, tzL: 'UTC+1', lang: 'Français · Lingala', prefix: '+242 06', cities: ['Poto-Poto, Brazzaville', 'Bacongo, Brazzaville', 'Pointe-Noire'], first: ['Ruth', 'Destin', 'Merveille'], last: ['Malonga', 'Mabiala', 'Nganga'], weight: 41 },
  { c: 'GN', n: 'Guinée', iso: 'GNF', cur: 'GNF', rate: 14.3, tz: 0, tzL: 'UTC+0', lang: 'Français · Soussou (vocaux)', prefix: '+224 62', cities: ['Kaloum, Conakry', 'Ratoma, Conakry', 'Kindia'], first: ['Mamadou', 'Fatoumata', 'Alpha'], last: ['Camara', 'Bah', 'Sylla'], weight: 39 },
  { c: 'NE', n: 'Niger', iso: 'XOF', cur: 'FCFA', rate: 1, tz: 1, tzL: 'UTC+1', lang: 'Français · Haoussa (vocaux)', prefix: '+227 90', cities: ['Plateau, Niamey', 'Zinder', 'Maradi'], first: ['Abdoulaye', 'Hadiza', 'Moussa'], last: ['Issoufou', 'Moussa', 'Abdou'], weight: 21 },
  { c: 'TD', n: 'Tchad', iso: 'XAF', cur: 'FCFA', rate: 1, tz: 1, tzL: 'UTC+1', lang: 'Français · Arabe', prefix: '+235 66', cities: ["Moursal, N'Djamena", "Chagoua, N'Djamena"], first: ['Mahamat', 'Achta', 'Idriss'], last: ['Abakar', 'Saleh', 'Hassane'], weight: 12 },
  { c: 'ZM', n: 'Zambie', iso: 'ZMW', cur: 'ZMW', rate: 1 / 23, tz: 2, tzL: 'UTC+2', lang: 'Anglais', prefix: '+260 97', cities: ['Kabulonga, Lusaka', 'Kitwe', 'Ndola'], first: ['Mwila', 'Chanda', 'Bwalya'], last: ['Banda', 'Phiri', 'Mulenga'], weight: 9 },
  { c: 'CF', n: 'Centrafrique', iso: 'XAF', cur: 'FCFA', rate: 1, tz: 1, tzL: 'UTC+1', lang: 'Français · Sango (vocaux)', prefix: '+236 72', cities: ['Lakouanga, Bangui', 'Boy-Rabe, Bangui'], first: ['Prisca', 'Thierry', 'Nadège'], last: ['Yangba', 'Ngaïkosset', 'Doko'], weight: 6 },
]
export const REGIONS: { title: string; codes: string[] }[] = [
  { title: 'Afrique de l’Ouest', codes: ['CI', 'SN', 'ML', 'BF', 'NE', 'GN'] },
  { title: 'Afrique centrale', codes: ['CM', 'GA', 'CG', 'CD', 'CF', 'TD'] },
  { title: 'Afrique de l’Est et australe', codes: ['KE', 'ZM'] },
  { title: 'Afrique du Nord', codes: ['MA'] },
]
export const CMAP: Record<string, Country> = Object.fromEntries(COUNTRIES.map((c) => [c.c, c]))

export type Product = { sku: string; name: string; price: number; cost: number; test?: string[] }
export type Store = { id: string; name: string; ini: string; domain: string; markets: string[]; products: Product[]; creatives: string[]; wa: string; quality: 'Élevée' | 'Moyenne' | 'Faible'; tier: string; connectedAt: string }

export const STORES: Store[] = [
  {
    id: 'kola', name: 'Kola Nutrition', ini: 'KO', domain: 'kola-nutrition.myshopify.com', markets: ['CI', 'SN', 'ML', 'BF', 'NE', 'GN'], wa: '+225 07 00 41 22 41', quality: 'Élevée', tier: '10 000 / 24 h', connectedAt: '12 oct. 2026',
    products: [
      { sku: 'KO-WHEY2', name: 'Whey Protein 2 kg', price: 32500, cost: 11800 },
      { sku: 'KO-GAIN3', name: 'Gainer 3 kg', price: 29000, cost: 9800 },
      { sku: 'KO-CREA', name: 'Créatine 300 g', price: 18900, cost: 5200 },
      { sku: 'KO-BCAA', name: 'BCAA 400 g', price: 20000, cost: 6400 },
      { sku: 'KO-MULTI', name: 'Multivitamines', price: 11000, cost: 2900 },
      { sku: 'KO-BURN', name: 'Brûleur de graisse', price: 21900, cost: 5600, test: ['SN', 'CI'] },
    ],
    creatives: ['UGC transformation 90 j', 'Promo Gainer « −20 % »', 'Coach témoignage', 'Carrousel certifié UE'],
  },
  {
    id: 'volt', name: 'Volt Gadgets', ini: 'VG', domain: 'voltgadgets.myshopify.com', markets: ['SN', 'MA', 'KE', 'ZM', 'TD', 'CI'], wa: '+221 77 00 12 44 08', quality: 'Élevée', tier: '10 000 / 24 h', connectedAt: '3 sept. 2026',
    products: [
      { sku: 'VG-WATCH', name: 'Montre connectée Sport', price: 24900, cost: 7400 },
      { sku: 'VG-PB20', name: 'Power bank 20 000 mAh', price: 15000, cost: 4300 },
      { sku: 'VG-BUDS', name: 'Écouteurs sans fil Pro', price: 21000, cost: 5600 },
      { sku: 'VG-TOND', name: 'Tondeuse pro', price: 21000, cost: 6100 },
      { sku: 'VG-SOLAR', name: 'Lampe solaire LED', price: 19500, cost: 5100 },
      { sku: 'VG-PROJ', name: 'Mini projecteur HD', price: 39900, cost: 12900, test: ['MA', 'KE'] },
    ],
    creatives: ['Démo montre en salle', 'Unboxing écouteurs', 'Test chute power bank', 'Avant / après barbe'],
  },
  {
    id: 'lumio', name: 'Lumio Home', ini: 'LH', domain: 'lumio-home.myshopify.com', markets: ['CM', 'GA', 'CG', 'CD', 'CF', 'CI'], wa: '+237 6 00 18 77 52', quality: 'Moyenne', tier: '1 000 / 24 h', connectedAt: '28 oct. 2026',
    products: [
      { sku: 'LH-SOLAR', name: 'Lampe solaire LED', price: 19500, cost: 5100 },
      { sku: 'LH-PURIF', name: "Purificateur d'air", price: 45000, cost: 16200 },
      { sku: 'LH-DIFF', name: "Diffuseur d'arômes", price: 27500, cost: 8300 },
      { sku: 'LH-FAN', name: 'Ventilateur rechargeable', price: 24000, cost: 7600 },
      { sku: 'LH-HARN', name: 'Harnais siège auto enfant', price: 27900, cost: 6900, test: ['CI', 'CM'] },
    ],
    creatives: ['Coupure de courant — lampe', 'Maison qui sent bon', 'Chaleur à Douala', 'Avis clients vidéo'],
  },
]
export const SMAP: Record<string, Store> = Object.fromEntries(STORES.map((s) => [s.id, s]))

export const TEAM = [
  { id: 'u1', name: 'Idriss', role: 'Propriétaire', email: 'idriss@neem.media', ini: 'ID', scope: 'Tout', active: true },
  { id: 'u2', name: 'Mariama S.', role: 'Closeuse', email: 'mariama@neem.media', ini: 'MS', scope: 'SN · ML · GN', active: true },
  { id: 'u3', name: 'Christelle N.', role: 'Closeuse', email: 'christelle@neem.media', ini: 'CN', scope: 'CM · GA · CG · CF', active: true },
  { id: 'u4', name: 'Hamza B.', role: 'Media buyer', email: 'hamza@neem.media', ini: 'HB', scope: 'Lecture analyse et finances', active: true },
  { id: 'u5', name: 'Patrick L.', role: 'Coordinateur 3PL', email: 'patrick@neem.media', ini: 'PL', scope: 'Livraisons', active: false },
]

export const COURIERS = ['Express Abidjan', 'Dakar Livraison', 'Douala Rapid', 'Kin Express', 'Casa Delivery', 'Nairobi Riders', 'Bamako Coursiers', 'Ouaga Delivery']

export type Msg = { who: 'agent' | 'client' | 'sys' | 'human'; text: string; at: number; btns?: string[]; voice?: string; loc?: boolean; tag?: string }
export type Event = { at: number; text: string; by?: string }
export type Order = {
  id: string; name: string; phone: string; area: string; country: string; store: string; product: Product; qty: number
  amountXof: number; createdAt: number; deliveredAt?: number; status: StatusKey; motif?: string; relances: number; risk: number; intent: string; confidence: number
  next: string; creative: string; reportDate?: string; courier?: string; batch?: string; assignee?: string; messages: Msg[]; events: Event[]; notes: { at: number; text: string; by: string }[]
  takeover?: boolean; gps?: boolean; unread?: boolean; test?: boolean
}

// --- Générateur pseudo-aléatoire déterministe
let seed = 42
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 }
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]
const weighted = <T,>(items: [T, number][]) => { const t = items.reduce((s, i) => s + i[1], 0); let r = rnd() * t; for (const [v, w] of items) { if ((r -= w) <= 0) return v } return items[0][0] }

export const QUALITY: Record<string, number> = { MA: 1.25, CI: 1.2, SN: 1.12, GA: 1.1, KE: 1.02, CM: 0.95, BF: 0.95, ML: 0.9, NE: 0.85, CG: 0.85, ZM: 0.85, GN: 0.8, TD: 0.72, CD: 0.7, CF: 0.62 }

const HOUR_W = [2, 1, 0.5, 0.3, 0.3, 0.6, 1.5, 3, 5, 6, 6.5, 7, 8, 8.5, 7, 6.5, 6.5, 7, 8.5, 10, 11, 10.5, 8, 4]

export function money(o: { amountXof: number; country: string }) {
  const c = CMAP[o.country]
  const v = o.amountXof * c.rate
  if (c.iso === 'USD') return `${Math.round(v)} $`
  return `${Math.round(v).toLocaleString('fr-FR')} ${c.cur}`
}
export const fcfa = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} F`

function phoneFor(c: Country) {
  const d = () => String(Math.floor(rnd() * 90) + 10)
  return `${c.prefix} ${d()} ${d()} ${d()}`
}

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR

export function buildConversation(o: Order): Msg[] {
  const f = o.name.split(' ')[0]
  const t0 = o.createdAt + 48_000
  const m: Msg[] = []
  if (o.status === 'nouvelle') return [{ who: 'sys', text: 'Commande reçue via le webhook Shopify · message de confirmation programmé', at: o.createdAt }]
  if (o.motif === 'sans_whatsapp' || o.motif === 'numero_invalide') {
    return [{ who: 'sys', text: o.motif === 'sans_whatsapp' ? 'Échec de délivrance : ce numéro n’a pas de compte WhatsApp' : 'Numéro invalide pour ce pays (format incorrect)', at: t0 }, { who: 'sys', text: 'Classée « Injoignable » et ajoutée à la file d’appels', at: t0 + MIN }]
  }
  if (o.test) return testConversation(o, f, t0)
  if (o.motif === 'doublon') return [{ who: 'sys', text: 'Même numéro et même produit qu’une commande passée quelques minutes plus tôt · fusionnée', at: o.createdAt }]
  m.push({ who: 'agent', at: t0, btns: ['Je confirme', 'Modifier', 'Annuler'], tag: 'Template', text: `Bonjour ${f}, merci pour votre commande ${o.id} chez ${SMAP[o.store].name}.\n\n${o.product.name} × ${o.qty}\nTotal à payer à la livraison : ${money(o)}\nAdresse : ${o.area}\n\nVotre commande est en préparation. Nos livreurs vous appelleront pour fixer l’heure de livraison.` })
  const confirmFlow = () => {
    m.push({ who: 'client', at: t0 + 3 * MIN, text: 'Je confirme' })
    m.push({ who: 'agent', at: t0 + 3 * MIN + 5000, text: 'Parfait, votre commande est confirmée. Pour aider le livreur à vous trouver, pouvez-vous partager votre position ?', btns: ['Partager ma position'] })
    if (o.gps) m.push({ who: 'client', at: t0 + 7 * MIN, loc: true, text: o.area })
  }
  switch (o.status) {
    case 'contactee':
      m.push({ who: 'sys', at: t0 + 4 * MIN, text: `Message lu · pas encore de réponse · ${o.relances ? o.relances + ' relance(s) envoyée(s)' : 'relance 1 programmée'}` }); break
    case 'discussion':
      m.push({ who: 'client', at: t0 + 4 * MIN, text: pick(['Bonjour, la livraison c’est combien ?', 'Vous livrez quand exactement ?', 'Je peux payer par mobile money ?', 'C’est le produit original ?']) })
      m.push({ who: 'agent', at: t0 + 4 * MIN + 6000, text: `La livraison est offerte et vous réglez ${money(o)} au livreur, en espèces ou par mobile money. Je confirme votre commande ?`, btns: ['Je confirme', 'Annuler'] }); break
    case 'a_traiter':
      m.push({ who: 'client', at: t0 + 6 * MIN, voice: '0:23', text: '« Bonsoir, en fait je ne suis plus en ville cette semaine. Est-ce que vous pouvez livrer chez mon frère dans un autre quartier, et je paie à son arrivée ? »' })
      m.push({ who: 'sys', at: t0 + 6 * MIN + 4000, text: 'Confiance 61 % · changement d’adresse et de destinataire · transmis à un humain' }); break
    case 'confirmee': confirmFlow(); break
    case 'envoyee': case 'en_livraison': case 'livree': case 'refusee':
      confirmFlow()
      m.push({ who: 'sys', at: t0 + 3 * HOUR, text: `Commande transmise à la 3PL · lot ${o.batch}` })
      if (o.status !== 'envoyee') m.push({ who: 'agent', at: t0 + 20 * HOUR, text: `Bonne nouvelle : votre colis part en livraison aujourd’hui avec ${o.courier}. Le livreur vous appellera avant de passer.` })
      if (o.status === 'livree') m.push({ who: 'sys', at: t0 + 26 * HOUR, text: 'Livrée et encaissée · statut remonté par la 3PL' })
      if (o.status === 'refusee') m.push({ who: 'sys', at: t0 + 26 * HOUR, text: `Refusée à la livraison · motif 3PL : ${MOTIFS[o.motif || 'refus_porte']}` })
      break
    case 'reportee':
      m.push({ who: 'client', at: t0 + 30 * MIN, text: `Je suis en déplacement, vous pouvez livrer ${o.reportDate} ?` })
      m.push({ who: 'agent', at: t0 + 30 * MIN + 6000, text: `C’est noté : livraison reprogrammée ${o.reportDate}. Je vous enverrai un rappel la veille.` }); break
    case 'injoignable':
      m.push({ who: 'agent', at: t0 + 2 * HOUR, tag: 'Relance 1', text: `Bonjour ${f}, votre commande ${o.id} est prête. Un simple clic suffit pour la confirmer.`, btns: ['Je confirme', 'Annuler'] })
      m.push({ who: 'agent', at: t0 + 6 * HOUR, tag: 'Relance 2', text: `Petit rappel : votre ${o.product.name.toLowerCase()} vous attend. Souhaitez-vous toujours être livré(e) ?`, btns: ['Oui', 'Non'] })
      m.push({ who: 'agent', at: t0 + 25 * HOUR, tag: 'Relance 3', text: 'Dernier message de notre part : sans réponse, votre commande sera annulée ce soir.', btns: ['Je confirme'] })
      m.push({ who: 'sys', at: t0 + 34 * HOUR, text: 'Sans réponse après les relances · classée « Injoignable · pas de réponse »' }); break
    case 'annulee':
      if (o.motif === 'prix') {
        m.push({ who: 'client', at: t0 + 5 * MIN, text: 'Sur la pub j’ai vu un prix plus bas, pas celui-là.' })
        m.push({ who: 'agent', at: t0 + 5 * MIN + 6000, text: `Je comprends. Le prix de ${o.product.name} est de ${money(o)}. Le prix plus bas de la publicité correspondait à une offre limitée, aujourd’hui terminée. Souhaitez-vous garder la commande ?`, btns: ['Oui', 'Non, annuler'] })
        m.push({ who: 'client', at: t0 + 8 * MIN, text: 'Non, annuler' })
        m.push({ who: 'sys', at: t0 + 8 * MIN + 2000, text: `Annulée · prix contesté · créa ${o.creative} signalée au media buyer` })
      } else if (o.motif === 'pas_commande') {
        m.push({ who: 'client', at: t0 + 40 * MIN, text: 'Je n’ai rien commandé.' })
        m.push({ who: 'agent', at: t0 + 40 * MIN + 5000, text: 'Merci de nous avoir prévenus, la commande est annulée. Belle journée !' })
        m.push({ who: 'sys', at: t0 + 40 * MIN + 6000, text: 'Annulée · n’a pas commandé · numéro mis sous surveillance' })
      } else {
        m.push({ who: 'client', at: t0 + 20 * MIN, text: 'Finalement je n’en ai plus besoin, merci.' })
        m.push({ who: 'agent', at: t0 + 20 * MIN + 5000, text: 'C’est noté, la commande est annulée. N’hésitez pas à revenir vers nous !' })
      }
      break
  }
  return m
}

export const testMessage = (first: string, product: string, store: string) =>
  `Bonjour ${first}, merci pour votre commande chez ${store} !\n\nBonne nouvelle : ${product} a énormément de succès, et le stock est momentanément épuisé.\n\nVoulez-vous le réserver ? On vous prévient ici dès son retour, et vous ne payez qu’à la livraison.`
function testConversation(o: Order, f: string, t0: number): Msg[] {
  const m: Msg[] = [{ who: 'agent', at: t0, tag: 'Mode test', btns: ['Oui, je le réserve', 'Non merci'], text: testMessage(f, o.product.name, SMAP[o.store].name) }]
  if (o.status === 'liste_attente') {
    m.push({ who: 'client', at: t0 + 4 * MIN, text: 'Oui, je le réserve' })
    m.push({ who: 'agent', at: t0 + 4 * MIN + 5000, text: `C’est noté, vous êtes sur la liste d’attente pour ${o.product.name}. On vous écrit ici dès que le stock arrive. Merci pour votre patience !` })
  } else if (o.status === 'annulee') {
    m.push({ who: 'client', at: t0 + 9 * MIN, text: 'Non merci, j’en avais besoin rapidement' })
    m.push({ who: 'agent', at: t0 + 9 * MIN + 5000, text: 'Je comprends tout à fait. Merci pour votre intérêt, et à bientôt sur la boutique !' })
  } else if (o.status === 'injoignable') {
    m.push({ who: 'agent', at: t0 + 2 * HOUR, tag: 'Relance 1', text: `Petit rappel : voulez-vous réserver votre ${o.product.name.toLowerCase()} ?`, btns: ['Oui', 'Non'] })
    m.push({ who: 'sys', at: t0 + 26 * HOUR, text: 'Aucune réponse après 2 relances · classé injoignable' })
  }
  return m
}

export function buildEvents(o: Order): Event[] {
  const e: Event[] = [{ at: o.createdAt, text: `Commande reçue · webhook Shopify (${SMAP[o.store].name})`, by: 'Système' }]
  if (o.status === 'nouvelle') return e
  e.push({ at: o.createdAt + 48_000, text: o.test ? 'Produit en test · message « rupture momentanée, voulez-vous réserver ? » envoyé' : 'Template « confirmation_commande » envoyé', by: 'Agent IA' })
  if (o.relances) e.push({ at: o.createdAt + 2 * HOUR, text: `${o.relances} relance(s) envoyée(s)`, by: 'Agent IA' })
  if (o.gps) e.push({ at: o.createdAt + 8 * MIN, text: 'Position GPS reçue', by: 'Client' })
  const st = STATUS[o.status].label + (o.motif ? ` · ${MOTIFS[o.motif]}` : '')
  e.push({ at: o.messages.length ? o.messages[o.messages.length - 1].at : o.createdAt + MIN, text: `Statut → ${st}`, by: o.status === 'a_traiter' ? 'Agent IA (escalade)' : 'Agent IA' })
  return e
}

const NEXT: Record<StatusKey, string> = {
  nouvelle: 'Envoi du template de confirmation', contactee: 'Relance selon la cadence du marché', discussion: 'Attendre la réponse du client',
  a_traiter: 'Un humain doit décider', confirmee: 'Envoyer à la 3PL', reportee: 'Rappel la veille de la date', injoignable: 'File d’appels ou archivage',
  annulee: 'Aucune', envoyee: 'Attente de prise en charge 3PL', en_livraison: 'Le livreur appelle le client', livree: 'Terminée', refusee: 'Retour en stock', liste_attente: 'Prévenir dès le retour du stock',
}
const INTENT: Record<StatusKey, [string, number]> = {
  nouvelle: ['—', 0], contactee: ['Message lu, pas de réponse', 0], discussion: ['Question avant confirmation', 89], a_traiter: ['Changement d’adresse / destinataire', 61],
  confirmee: ['Confirmation explicite (bouton)', 99], reportee: ['Report de livraison', 94], injoignable: ['Aucune réponse', 0], annulee: ['Refus du client', 95],
  envoyee: ['Confirmée', 99], en_livraison: ['Confirmée', 99], livree: ['Confirmée', 99], refusee: ['Confirmée puis refus à la porte', 99], liste_attente: ['Réserve le produit en attendant le stock', 96],
}

export function nextFor(s: StatusKey) { return NEXT[s] }
export function intentFor(s: StatusKey) { return INTENT[s] }

// Aucun message ne doit être daté dans le futur : on tasse la fin de la conversation avant « maintenant »
function clampTimes<T extends { at: number }>(list: T[], now: number): T[] {
  const n = list.length
  return list.map((m, i) => (m.at > now - (n - i) * 40_000 ? { ...m, at: Math.max(list[0].at, now - (n - i) * 40_000) } : m))
}

export const TEST_DAYS = 12
const TEST_APPEAL: Record<string, number> = { 'LH-HARN': 1.5, 'KO-BURN': 0.45, 'VG-PROJ': 0.95 }
const hashN = (str: string) => { let h = 0; for (const ch of str) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h }
export const shopifyId = (str: string) => String(16000000000000 + (hashN(str) % 999999999) * 7)
export type ListingStatus = 'test' | 'actif' | 'pause' | 'arrete'
export type Listing = { id: string; productId: string; store: string; market: string; shopifyIds: string[]; url: string; price: number; status: ListingStatus; stock: number | null; testStart?: number; budget?: number; incoming?: number; eta?: string }
export type CatalogProduct = { id: string; name: string; cost: number; supplier: string; desc: string; createdAt: number }
export function buildCatalog(orders: Order[], now: number): { products: CatalogProduct[]; listings: Listing[] } {
  const products: Record<string, CatalogProduct> = {}
  const listings: Record<string, Listing> = {}
  const slug = (n: string) => n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
  STORES.forEach((st) => st.products.forEach((p) => {
    const pid = slug(p.name)
    products[pid] ??= { id: pid, name: p.name, cost: p.cost, supplier: p.test ? 'Fournisseur Shenzhen (fictif)' : 'Fournisseur habituel (fictif)', desc: p.name, createdAt: now - (p.test ? 20 : 90 + (hashN(pid) % 60)) * DAY }
    const markets = p.test ? p.test : st.markets.filter((m) => orders.some((o) => o.store === st.id && o.country === m && o.product.sku === p.sku))
    markets.forEach((m) => {
      const id = `${st.id}-${p.sku}-${m}`
      const h = hashN(id)
      listings[id] = { id, productId: pid, store: st.id, market: m, shopifyIds: [shopifyId(id)], url: `https://${st.domain}/products/${slug(p.name)}-${m.toLowerCase()}`, price: p.price, status: p.test ? 'test' : h % 11 === 0 ? 'pause' : 'actif',
        stock: p.test ? null : 20 + (h % 260), testStart: p.test ? now - ({ 'LH-HARN-CI': 8, 'VG-PROJ-KE': 5 }[`${p.sku}-${m}`] ?? TEST_DAYS) * DAY : undefined, budget: p.test ? 90000 + (h % 5) * 30000 : undefined }
    })
  }))
  return { products: Object.values(products), listings: Object.values(listings) }
}

// Commande à générer : une fiche boutique × produit × pays, une fenêtre de dates, et les taux de la semaine
// (part confirmée, part livrée parmi les confirmées). Le statut dépend aussi de l'âge de la commande.
export type OrderSpec = { store: string; sku: string; country: string; from: number; to: number; conf: number; deliv: number; test?: boolean }
export const EXTRA_UNIT_PRICE = 0.7 // 2e unité vendue à 70 % du prix (offre « 2 pour »)
export const amountOf = (price: number, qty: number) => Math.round(price * (1 + EXTRA_UNIT_PRICE * (qty - 1)))
function pickTime(now: number, cc: string, from: number, to: number) {
  const c = CMAP[cc]
  const end = Math.min(to, now - 60_000)
  if (end <= from) return Math.max(from, now - Math.floor(rnd() * 50 + 1) * MIN)
  const days = Math.max(1, Math.ceil((end - from) / DAY))
  for (let k = 0; k < 6; k++) {
    const d = new Date(from + Math.floor(rnd() * days) * DAY)
    d.setHours(weighted(HOUR_W.map((w, h) => [h, w] as [number, number])) - c.tz + 1, Math.floor(rnd() * 60), 0, 0)
    const t = d.getTime(); if (t >= from && t < end) return t
  }
  return from + Math.floor(rnd() * (end - from))
}
export function makeOrders(now: number, specs: OrderSpec[]): Order[] {
  seed = 42
  const out: Order[] = []
  const counters: Record<string, number> = { kola: 1000, volt: 1000, lumio: 1000 }
  const plan = specs.map((sp) => ({ sp, at: pickTime(now, sp.country, sp.from, sp.to), r: rnd() })).sort((a, b) => a.at - b.at)
  plan.forEach(({ sp, at: createdAt }) => {
    const cc = sp.country, c = CMAP[cc]
    const store = STORES.find((x) => x.id === sp.store)!
    const product = store.products.find((x) => x.sku === sp.sku)!
    const qty = rnd() < 0.18 ? 2 : 1
    const age = now - createdAt, daysAgo = Math.floor(age / DAY)
    const isTest = !!sp.test
    const appeal = TEST_APPEAL[product.sku] ?? 1
    const q = QUALITY[cc] ?? 1
    let status: StatusKey
    let motif: string | undefined
    let deliveredAt: number | undefined
    const willConf = rnd() < sp.conf, willDeliv = rnd() < sp.deliv, lag = (1 + rnd() * 3) * DAY
    if (age < 3 * MIN) status = 'nouvelle'
    else if (isTest) status = weighted([['liste_attente', 4.5 * q * appeal], ['annulee', 2.2 / appeal], ['injoignable', 1.6 / q], ['contactee', age < DAY ? 1.2 : 0.01]])
    else if (age < 3 * HOUR) status = willConf ? weighted([['confirmee', 4], ['discussion', 1.5], ['contactee', 1]]) : weighted([['contactee', 3 / q], ['discussion', 3], ['a_traiter', 1], ['annulee', 0.6 / q]])
    else if (willConf) {
      if (willDeliv && age > lag) { status = 'livree'; deliveredAt = Math.min(now - HOUR, createdAt + lag) }
      else if (!willDeliv && age > 5 * DAY) status = 'refusee'
      else status = age < DAY ? 'confirmee' : age < 2 * DAY ? weighted([['envoyee', 3], ['confirmee', 1]]) : weighted([['en_livraison', 3], ['envoyee', 1]])
    } else {
      status = age < 2 * DAY ? weighted([['reportee', 0.8], ['injoignable', 1.2 / q], ['annulee', 1 / q], ['a_traiter', 0.6], ['contactee', 0.8 / q]])
        : age < 7 * DAY ? weighted([['injoignable', 1.5 / q], ['annulee', 1.3 / q], ['reportee', 0.4]])
        : weighted([['injoignable', 1.4 / q], ['annulee', 1.3 / q]])
    }
    if (isTest && status === 'annulee') motif = 'test_pas_interesse'
    else if (status === 'annulee') motif = weighted([['pas_commande', 3 / q], ['prix', cc === 'CM' && daysAgo < 9 ? 6 : 2], ['change_avis', 1.5], ['doublon', 0.7]])
    if (status === 'injoignable') motif = weighted([['pas_reponse', 5], ['sans_whatsapp', cc === 'GN' || cc === 'CD' ? 3.5 : 1.8], ['numero_invalide', 0.8 / q]])
    if (status === 'refusee') motif = weighted([['refus_porte', 2], ['absent', 1.4]])
    const creative = status === 'annulee' && motif === 'prix' && store.id === 'kola' ? 'Promo Gainer « −20 % »' : status === 'annulee' && motif === 'prix' && store.id === 'lumio' ? 'Chaleur à Douala' : pick(store.creatives)
    counters[store.id]++
    const id = `#${store.ini}-${counters[store.id]}`
    const name = `${pick(c.first)} ${pick(c.last)}`
    const area = pick(c.cities)
    const shipped = ['envoyee', 'en_livraison', 'livree', 'refusee'].includes(status)
    let risk = Math.floor(rnd() * 30) + 5
    if (motif === 'pas_commande' || motif === 'numero_invalide') risk += 45
    if (motif === 'sans_whatsapp' || motif === 'pas_reponse') risk += 25
    if (product.price * qty > 40000) risk += 10
    const o: Order = {
      id, name, phone: phoneFor(c), area, country: cc, store: store.id, product, qty, amountXof: amountOf(product.price, qty), createdAt, status, motif, deliveredAt,
      relances: status === 'injoignable' ? 3 : status === 'contactee' ? Math.floor(rnd() * 2) : rnd() < 0.25 ? 1 : 0,
      risk: Math.min(risk, 96), intent: INTENT[status][0], confidence: INTENT[status][1], next: NEXT[status], creative,
      reportDate: status === 'reportee' ? pick(['mardi 8 déc.', 'mercredi 9 déc.', 'jeudi 10 déc.']) : undefined,
      courier: shipped ? COURIERS[Math.floor(rnd() * COURIERS.length)] : undefined,
      batch: shipped ? `L-${String(1200 + Math.floor(daysAgo * 3 + rnd() * 3)).padStart(4, '0')}` : undefined,
      assignee: status === 'a_traiter' ? pick(['u2', 'u3', undefined]) : undefined,
      test: isTest || undefined, messages: [], events: [], notes: [], gps: shipped || (status === 'confirmee' && rnd() < 0.7), unread: ['discussion', 'a_traiter'].includes(status) && rnd() < 0.6,
    }
    if (status === 'annulee' && motif === 'doublon') o.risk = 40
    o.messages = clampTimes(buildConversation(o), now)
    o.events = clampTimes(buildEvents(o), now)
    out.push(o)
  })
  out.sort((a, b) => b.createdAt - a.createdAt)
  return out
}
// Commandes des produits en test (dans leurs marchés de test, depuis le début du test)
export function testSpecs(now: number): OrderSpec[] {
  const out: OrderSpec[] = []
  STORES.forEach((st) => st.products.forEach((p) => (p.test ?? []).forEach((m) => {
    const n = Math.round(TEST_DAYS * 3 * (TEST_APPEAL[p.sku] ?? 1))
    for (let i = 0; i < n; i++) out.push({ store: st.id, sku: p.sku, country: m, from: now - TEST_DAYS * DAY, to: now, conf: 0, deliv: 0, test: true })
  })))
  return out
}

export const CARTS = [
  { id: 'c1', name: 'Awa S.', phone: '+221 78 41 22 31', product: 'Gainer 3 kg', country: 'SN', store: 'kola', ago: 12, step: 'Numéro saisi', value: 29000 },
  { id: 'c2', name: 'Jean-Marc E.', phone: '+237 6 99 15 40 18', product: "Purificateur d'air", country: 'CM', store: 'lumio', ago: 26, step: 'Adresse saisie', value: 45000 },
  { id: 'c3', name: 'Salma R.', phone: '+212 6 41 33 20 07', product: 'Écouteurs sans fil Pro', country: 'MA', store: 'volt', ago: 41, step: 'Numéro saisi', value: 21000 },
  { id: 'c4', name: 'Kevin M.', phone: '+254 7 22 61 18 90', product: 'Power bank 20 000 mAh', country: 'KE', store: 'volt', ago: 64, step: 'Nom + numéro', value: 15000 },
  { id: 'c5', name: 'Mariam K.', phone: '+223 76 52 14 44', product: 'Whey Protein 2 kg', country: 'ML', store: 'kola', ago: 118, step: 'Adresse saisie', value: 32500 },
  { id: 'c6', name: 'Olivier T.', phone: '+225 01 77 31 63', product: 'Lampe solaire LED', country: 'CI', store: 'lumio', ago: 175, step: 'Numéro saisi', value: 19500 },
  { id: 'c7', name: 'Ruth K.', phone: '+243 81 400 2219', product: 'Ventilateur rechargeable', country: 'CD', store: 'lumio', ago: 260, step: 'Nom + numéro', value: 24000 },
  { id: 'c8', name: 'Seydou D.', phone: '+226 70 18 90 33', product: 'Créatine 300 g', country: 'BF', store: 'kola', ago: 410, step: 'Numéro saisi', value: 18900 },
]

export const TEMPLATES = [
  { name: 'confirmation_commande', cat: 'Utilitaire', status: 'Approuvé', lang: 'fr', desc: 'Récapitulatif + photo produit + 3 boutons', body: 'Bonjour {{1}}, merci pour votre commande {{2}} chez {{3}}.\n\n{{4}} × {{5}}\nTotal à payer à la livraison : {{6}}\nAdresse : {{7}}\n\nVotre commande est en préparation.', btns: ['Je confirme', 'Modifier', 'Annuler'] },
  { name: 'relance_confirmation', cat: 'Utilitaire', status: 'Approuvé', lang: 'fr', desc: 'Relance courte avec bouton', body: 'Bonjour {{1}}, votre commande {{2}} est prête. Un simple clic suffit pour la confirmer.', btns: ['Je confirme', 'Annuler'] },
  { name: 'rappel_report', cat: 'Utilitaire', status: 'Approuvé', lang: 'fr', desc: 'Rappel la veille d’une livraison reportée', body: 'Bonjour {{1}}, comme convenu nous vous livrons demain ({{2}}). Toujours disponible ?', btns: ['Oui', 'Reporter encore'] },
  { name: 'livreur_en_route', cat: 'Utilitaire', status: 'En revue Meta', lang: 'fr', desc: 'Le colis part en livraison aujourd’hui', body: 'Bonne nouvelle {{1}} : votre colis part en livraison aujourd’hui avec {{2}}. Le livreur vous appellera.', btns: [] },
  { name: 'order_confirmation_en', cat: 'Utilitaire', status: 'Approuvé', lang: 'en', desc: 'Version anglaise (Kenya, Zambie)', body: 'Hi {{1}}, thanks for your order {{2}}. Total to pay on delivery: {{3}}.', btns: ['Confirm', 'Edit', 'Cancel'] },
  { name: 'relance_formulaire', cat: 'Marketing', status: 'Approuvé', lang: 'fr', desc: 'Formulaire non validé · proposer de finaliser', body: 'Bonjour {{1}}, vous n’avez pas terminé votre commande de {{2}}. On la valide pour vous ?', btns: ['Oui, commander', 'Non merci'] },
]

export const DAY_MS = DAY
export const HOUR_MS = HOUR
export const MIN_MS = MIN
