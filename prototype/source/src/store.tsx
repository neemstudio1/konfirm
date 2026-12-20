import React, { createContext, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { Call, CallChannel, CallResult, LiveCall, RESULT, costOf, fmtDur, genCalls, langFor, transcriptFor } from './data/calls'
import { Cat, applyDelivery, buildWorld, indexCat, nicheOk, syncCounts } from './data/lifecycle'
import { MOTIFS, CARTS, CMAP, COUNTRIES, MIN_MS, Msg, Order, STORES, StatusKey, STATUS, buildEvents, intentFor, money, nextFor, SMAP } from './data/mock'

export type Settings = {
  agent: Record<string, boolean>
  tone: 'chaleureux' | 'pro' | 'direct'
  threshold: number
  steps: { label: string; delay: string; on: boolean; resp: number }[]
  rules: Record<string, boolean>
  marketsOff: Record<string, boolean>
  costs: { productPct: number; shipping: number; cpl: number }
  goals: { conf: number; deliv: number }
  calls: CallSettings
}
export type CallSettings = { on: boolean; strategy: 'wa_then_phone' | 'wa' | 'phone'; afterRelances: number; bigBasket: number; reportees: boolean; window: [number, number]; maxTries: number; concurrency: number; voice: string; phoneProvider: string; langs: Record<string, boolean>; record: boolean }

export type WaSession = {
  id: string; label: string; phone: string; mode: 'qr' | 'cloud'; status: 'connecte' | 'deconnecte' | 'en_attente' | 'pause'
  stores: string[]; markets: string[]; sentToday: number; dailyCap: number; delayMin: number; delayMax: number; warmup: number; health: number; connectedAt: number; device?: string
}
export type Filters = { stores: string[]; markets: string[]; niches: string[]; period: { key: string; label: string; from: number; to: number } }

type State = {
  orders: Order[]
  sessions: WaSession[]
  settings: Settings
  carts: (typeof CARTS[number] & { done?: boolean; converted?: boolean })[]
  storesExtra: { id: string; name: string; domain: string }[]
  blocked: Record<string, boolean>
  notifications: { id: number; at: number; text: string; to?: string; read?: boolean }[]
  calls: Call[]
  live: LiveCall[]
  cat: Cat
  unmatched: { id: string; title: string; store: string; shopifyId: string; at: number; country: string }[]
}

const now0 = Date.now()
const t0 = new Date(now0); t0.setHours(0, 0, 0, 0)
export const DEFAULT_PERIOD = { key: 'last7', label: '7 derniers jours', from: t0.getTime() - 6 * 86_400_000, to: t0.getTime() + 86_400_000 - 1 }
const WORLD0 = buildWorld(now0, 2500)
const ORDERS0 = WORLD0.orders
const initial: State = {
  orders: ORDERS0,
  cat: WORLD0.cat,
  unmatched: [
    { id: 'u1', title: 'Gourde isotherme 1 L (🇨🇮)', store: 'kola', shopifyId: '16012559221119', at: now0 - 40 * 60_000, country: 'CI' },
    { id: 'u2', title: 'Brosse nettoyante visage', store: 'lumio', shopifyId: '16012559934811', at: now0 - 3 * 3_600_000, country: 'CM' },
  ],
  calls: genCalls(ORDERS0),
  live: [],
  sessions: [
    { id: 'w1', label: 'Kola · Afrique de l’Ouest', phone: '+225 07 00 41 22 41', mode: 'qr', status: 'connecte', stores: ['kola'], markets: ['CI', 'SN', 'ML', 'BF', 'NE', 'GN'], sentToday: 214, dailyCap: 400, delayMin: 8, delayMax: 25, warmup: 100, health: 92, connectedAt: now0 - 19 * 86_400_000, device: 'Android · WhatsApp Business' },
    { id: 'w2', label: 'Volt Gadgets', phone: '+221 77 00 12 44 08', mode: 'qr', status: 'connecte', stores: ['volt'], markets: ['SN', 'MA', 'KE', 'ZM', 'TD', 'CI'], sentToday: 167, dailyCap: 300, delayMin: 10, delayMax: 30, warmup: 75, health: 81, connectedAt: now0 - 9 * 86_400_000, device: 'iPhone · WhatsApp Business' },
    { id: 'w3', label: 'Lumio Home · Afrique centrale', phone: '+237 6 00 18 77 52', mode: 'qr', status: 'deconnecte', stores: ['lumio'], markets: ['CM', 'GA', 'CG', 'CD', 'CF'], sentToday: 0, dailyCap: 250, delayMin: 12, delayMax: 35, warmup: 40, health: 64, connectedAt: now0 - 3 * 86_400_000, device: 'Android · WhatsApp' },
  ],
  settings: {
    agent: { auto: true, loc: true, voice: true, reminder: true, ship: true, upsell: false, sms: false },
    tone: 'chaleureux',
    threshold: 80,
    steps: [
      { label: 'Template de confirmation', delay: 'T+0 (moins de 2 min)', on: true, resp: 58 },
      { label: 'Relance 1', delay: 'T+2 h', on: true, resp: 21 },
      { label: 'Relance 2 (si avant 19 h locale)', delay: 'T+6 h', on: true, resp: 9 },
      { label: 'Relance 3', delay: 'J+1 · 10 h', on: true, resp: 6 },
      { label: 'Relance 4 · dernière', delay: 'J+2 · 10 h', on: true, resp: 3 },
      { label: 'Archivage « pas de réponse »', delay: 'J+2 · 20 h', on: true, resp: 0 },
    ],
    rules: { quiet: true, local: true, stop: true, sms: false, weekend: true },
    marketsOff: {},
    costs: { productPct: 30, shipping: 2500, cpl: 2100 },
    goals: { conf: 75, deliv: 65 },
    calls: { on: true, strategy: 'wa_then_phone', afterRelances: 2, bigBasket: 40000, reportees: true, window: [9, 20], maxTries: 2, concurrency: 10, voice: 'Awa · voix féminine, français d’Afrique de l’Ouest', phoneProvider: 'twilio', langs: { fr: true, en: true, ar: true, sw: true, ha: false, wo: true, ln: false, bm: false }, record: true },
  },
  carts: CARTS.map((c) => ({ ...c })),
  storesExtra: [],
  blocked: {},
  notifications: [
    { id: 0, at: now0 - 2 * MIN_MS, text: 'Le numéro Lumio Home (+237) est déconnecté : rescanne le QR code', to: '/whatsapp' },
    { id: 1, at: now0 - 4 * MIN_MS, text: '3 conversations attendent un humain', to: '/a-traiter' },
    { id: 2, at: now0 - 52 * MIN_MS, text: 'Template « livreur_en_route » en revue chez Meta', to: '/agent' },
    { id: 3, at: now0 - 3 * 60 * MIN_MS, text: 'Créa « Promo Gainer −20 % » : 9 annulations pour prix contesté', to: '/analyse' },
  ],
}

type Action =
  | { type: 'call'; call: Call }
  | { type: 'cat'; fn: (c: Cat) => Cat }
  | { type: 'unmatchedResolve'; id: string; productId?: string }
  | { type: 'live'; live: LiveCall }
  | { type: 'liveRemove'; id: string }
  | { type: 'status'; ids: string[]; status: StatusKey; by?: string; motif?: string }
  | { type: 'message'; id: string; msg: Msg; markRead?: boolean }
  | { type: 'read'; id: string }
  | { type: 'takeover'; id: string; on: boolean }
  | { type: 'note'; id: string; text: string }
  | { type: 'assign'; ids: string[]; to?: string }
  | { type: 'add'; order: Order }
  | { type: 'patch'; id: string; patch: Partial<Order> }
  | { type: 'settings'; patch: Partial<Settings> }
  | { type: 'cart'; id: string; patch: any }
  | { type: 'store'; store: { id: string; name: string; domain: string } }
  | { type: 'block'; phone: string; on: boolean }
  | { type: 'notify'; text: string; to?: string }
  | { type: 'readNotifs' }
  | { type: 'session'; id: string; patch: Partial<WaSession> }
  | { type: 'addSession'; session: WaSession }
  | { type: 'removeSession'; id: string }

// Toute modification des commandes recalcule les compteurs : une seule source de vérité
function reducer(s: State, a: Action): State { const n = reducer0(s, a); return n.orders !== s.orders ? { ...n, cat: syncCounts(n.cat, n.orders) } : n }
function reducer0(s: State, a: Action): State {
  const upd = (id: string, f: (o: Order) => Order) => s.orders.map((o) => (o.id === id ? f(o) : o))
  switch (a.type) {
    case 'status': {
      let cat = s.cat
      s.orders.forEach((o) => { if (!a.ids.includes(o.id) || o.status === a.status) return
        if (a.status === 'livree') cat = applyDelivery(cat, o, 1, Date.now())
        else if (o.status === 'livree') cat = applyDelivery(cat, o, -1, Date.now()) })
      return {
        ...s, cat, orders: s.orders.map((o) => {
          if (!a.ids.includes(o.id) || o.status === a.status) return o
          const [intent, conf] = intentFor(a.status)
          return {
            ...o, status: a.status, deliveredAt: a.status === 'livree' ? Date.now() : undefined, motif: a.motif ?? (['annulee', 'injoignable', 'refusee'].includes(a.status) ? o.motif : undefined),
            next: nextFor(a.status), intent: a.by === 'Agent IA' ? intent : o.intent, confidence: a.by === 'Agent IA' ? conf : o.confidence,
            batch: a.status === 'envoyee' ? `L-${1220 + Math.floor((Date.now() / 3.6e6) % 9)}` : o.batch,
            events: [...o.events, { at: Date.now(), text: `Statut → ${STATUS[a.status].label}${a.motif ? ' · ' + (MOTIFS[a.motif] || a.motif) : ''}`, by: a.by || 'Idriss' }],
          }
        }),
      }
    }
    case 'message':
      return { ...s, orders: upd(a.id, (o) => ({ ...o, messages: [...o.messages, a.msg], unread: a.markRead ? false : a.msg.who === 'client' ? true : o.unread })) }
    case 'read':
      return { ...s, orders: upd(a.id, (o) => ({ ...o, unread: false })) }
    case 'takeover':
      return { ...s, orders: upd(a.id, (o) => ({ ...o, takeover: a.on, events: [...o.events, { at: Date.now(), text: a.on ? 'Un humain a repris la conversation' : 'Conversation rendue à l’agent IA', by: 'Idriss' }] })) }
    case 'note':
      return { ...s, orders: upd(a.id, (o) => ({ ...o, notes: [...o.notes, { at: Date.now(), text: a.text, by: 'Idriss' }] })) }
    case 'assign':
      return { ...s, orders: s.orders.map((o) => (a.ids.includes(o.id) ? { ...o, assignee: a.to } : o)) }
    case 'add':
      return { ...s, orders: [a.order, ...s.orders] }
    case 'patch':
      return { ...s, orders: upd(a.id, (o) => ({ ...o, ...a.patch })) }
    case 'settings':
      return { ...s, settings: { ...s.settings, ...a.patch } }
    case 'cart':
      return { ...s, carts: s.carts.map((c) => (c.id === a.id ? { ...c, ...a.patch } : c)) }
    case 'store':
      return { ...s, storesExtra: [...s.storesExtra, a.store] }
    case 'block':
      return { ...s, blocked: { ...s.blocked, [a.phone]: a.on } }
    case 'notify':
      return { ...s, notifications: [{ id: Date.now() + Math.random(), at: Date.now(), text: a.text, to: a.to }, ...s.notifications].slice(0, 30) }
    case 'session':
      return { ...s, sessions: s.sessions.map((x) => (x.id === a.id ? { ...x, ...a.patch } : x)) }
    case 'addSession':
      return { ...s, sessions: [...s.sessions, a.session] }
    case 'removeSession':
      return { ...s, sessions: s.sessions.filter((x) => x.id !== a.id) }
    case 'call':
      return { ...s, calls: [a.call, ...s.calls] }
    case 'live':
      return { ...s, live: s.live.some((l) => l.id === a.live.id) ? s.live.map((l) => (l.id === a.live.id ? a.live : l)) : [...s.live, a.live] }
    case 'liveRemove':
      return { ...s, live: s.live.filter((l) => l.id !== a.id) }
    case 'cat':
      return { ...s, cat: a.fn(s.cat) }
    case 'unmatchedResolve':
      return { ...s, unmatched: s.unmatched.filter((u) => u.id !== a.id) }
    case 'readNotifs':
      return { ...s, notifications: s.notifications.map((n) => ({ ...n, read: true })) }
  }
}

// ---------- Agent : classification simple par règles (simule le LLM) ----------
export type Classification = { intent: string; status: StatusKey; confidence: number; reply: string; motif?: string; escalate: boolean }
export function classify(text: string, o?: Partial<Order>, threshold = 80): Classification {
  const t = text.toLowerCase()
  const price = o ? money(o as any) : 'le montant indiqué'
  const res = (intent: string, status: StatusKey, confidence: number, reply: string, motif?: string): Classification => {
    const escalate = confidence < threshold
    return { intent, status: escalate ? 'a_traiter' : status, confidence, reply: escalate ? 'Je transmets votre demande à un conseiller, il vous répond très vite.' : reply, motif, escalate }
  }
  if (/(pas command|rien command|jamais command|c.?est qui|erreur de num|didn.?t order)/.test(t)) return res('Nie avoir commandé', 'annulee', 96, 'Merci de nous avoir prévenus, la commande est annulée. Belle journée !', 'pas_commande')
  if (/(prix|cher|j.?ai vu|promo|réduction|reduction|moins cher|price)/.test(t)) return res('Contestation du prix', 'discussion', 84, `Je comprends. Le prix est de ${price}, livraison offerte. Souhaitez-vous garder la commande ?`)
  if (/(annul|plus besoin|n.?en veux plus|non merci|cancel|stop)/.test(t)) return res('Annulation', 'annulee', 93, 'C’est noté, la commande est annulée. N’hésitez pas à revenir vers nous !', 'change_avis')
  if (/(demain|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|semaine prochaine|plus tard|report|pas disponible|en voyage|déplacement|deplacement)/.test(t)) return res('Report de livraison', 'reportee', 91, 'C’est noté, nous reprogrammons la livraison à la date indiquée. Je vous enverrai un rappel la veille.')
  if (/(adresse|quartier|autre ville|livrer à|livrer a|je suis à|je suis a|chez mon|chez ma)/.test(t)) return res('Changement d’adresse', 'a_traiter', 63, '')
  if (/^(oui|ok|d.?accord|je confirme|confirm|yes|c.?est bon|vas-y|go|parfait)/.test(t.trim()) || /je confirme/.test(t)) return res('Confirmation', 'confirmee', 98, 'Parfait, votre commande est confirmée. Pour aider le livreur à vous trouver, pouvez-vous partager votre position ?')
  if (/(combien|livraison|quand|payer|paiement|original|garantie|\?)/.test(t)) return res('Question avant confirmation', 'discussion', 88, `La livraison est offerte et vous réglez ${price} au livreur, en espèces ou mobile money. Je confirme votre commande ?`)
  return res('Message non compris', 'a_traiter', 45, '')
}

// ---------- Contexte ----------
type Ctx = {
  state: State; dispatch: React.Dispatch<Action>
  dark: boolean; setDark: (v: boolean) => void
  filters: Filters; setFilters: (p: Partial<Filters>) => void
  toast: (t: string) => void; toasts: { id: number; text: string }[]
  simulate: () => void; simulating: boolean; setAutoSim: (v: boolean) => void; autoSim: boolean
  paletteOpen: boolean; setPaletteOpen: (v: boolean) => void
  assistant: { open: boolean; ask?: string; n: number }; openAssistant: (ask?: string) => void; closeAssistant: () => void
  startCalls: (ids: string[]) => void
}
const C = createContext<Ctx>(null as any)
export const useApp = () => useContext(C)

let simCount = 0
export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initial)
  const [dark, setDark] = useState(() => { try { return localStorage.getItem('konfirm-dark') === '1' } catch { return false } })
  const [filters, setF] = useState<Filters>({ stores: [], markets: [], niches: [], period: DEFAULT_PERIOD })
  const setFilters = (p: Partial<Filters>) => setF((f) => ({ ...f, ...p }))
  const [toasts, setToasts] = useState<{ id: number; text: string }[]>([])
  const [simulating, setSimulating] = useState(false)
  const [autoSim, setAutoSim] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [assistant, setAssistant] = useState<{ open: boolean; ask?: string; n: number }>({ open: false, n: 0 })
  const openAssistant = (ask?: string) => setAssistant((a) => ({ open: true, ask, n: a.n + 1 }))
  const closeAssistant = () => setAssistant((a) => ({ ...a, open: false, ask: undefined }))
  const stateRef = useRef(state); stateRef.current = state

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    try { localStorage.setItem('konfirm-dark', dark ? '1' : '0') } catch { /* ignore */ }
  }, [dark])

  const toast = (text: string) => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, text }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800)
  }

  // Simule une commande Shopify qui arrive puis le parcours de l'agent
  const simulate = () => {
    if (simulating) return
    setSimulating(true)
    simCount++
    // une fiche en vente (boutique × produit × pays) : la commande compte aussitôt dans tous les chiffres
    const sell = state.cat.listings.filter((l) => l.status === 'vente')
    const lst = sell[(simCount * 7) % sell.length]
    const store = STORES.find((x) => x.id === lst.store)!
    const cc = lst.market
    const c = CMAP[cc]
    const product = store.products.find((p) => lst.id === `${store.id}-${p.sku}-${cc}`) ?? store.products[0]
    const name = `${c.first[simCount % c.first.length]} ${c.last[(simCount + 2) % c.last.length]}`
    const id = `#${store.ini}-${9000 + simCount}`
    const t = Date.now()
    const o: Order = {
      id, name, phone: `${c.prefix} ${40 + simCount} 18 ${20 + simCount}`, area: c.cities[simCount % c.cities.length], country: cc, store: store.id, product, qty: 1,
      amountXof: product.price, createdAt: t, status: 'nouvelle', relances: 0, risk: 18, intent: '—', confidence: 0, next: nextFor('nouvelle'), creative: store.creatives[0],
      messages: [{ who: 'sys', text: 'Commande reçue via le webhook Shopify · message de confirmation programmé', at: t }], events: [], notes: [], unread: true,
    }
    o.events = buildEvents(o)
    dispatch({ type: 'add', order: o })
    toast(`Nouvelle commande ${id} · ${name} (${c.n})`)
    const scenario = simCount % 4
    setTimeout(() => {
      const first = name.split(' ')[0]
      dispatch({ type: 'message', id, msg: { who: 'agent', at: Date.now(), tag: 'Template', btns: ['Je confirme', 'Modifier', 'Annuler'], text: `Bonjour ${first}, merci pour votre commande ${id} chez ${store.name}.\n\n${product.name} × 1\nTotal à payer à la livraison : ${money(o)}\nAdresse : ${o.area}\n\nVotre commande est en préparation. Nos livreurs vous appelleront pour fixer l’heure de livraison.` } })
      dispatch({ type: 'status', ids: [id], status: 'contactee', by: 'Agent IA' })
    }, 1800)
    const replies = ['Je confirme', 'Bonjour, la livraison c’est combien ?', 'Je n’ai rien commandé', 'Je suis en voyage, livrez lundi svp']
    setTimeout(() => {
      dispatch({ type: 'message', id, msg: { who: 'client', at: Date.now(), text: replies[scenario] } })
    }, 4800)
    setTimeout(() => {
      const cl = classify(replies[scenario], o, stateRef.current.settings.threshold)
      if (cl.reply) dispatch({ type: 'message', id, msg: { who: 'agent', at: Date.now(), text: cl.reply, btns: cl.status === 'discussion' ? ['Je confirme', 'Annuler'] : undefined } })
      dispatch({ type: 'status', ids: [id], status: cl.status, by: 'Agent IA', motif: cl.motif })
      dispatch({ type: 'patch', id, patch: { intent: cl.intent, confidence: cl.confidence } })
      toast(`Agent IA · ${id} → ${STATUS[cl.status].label}`)
      dispatch({ type: 'notify', text: `${id} : ${cl.intent} → ${STATUS[cl.status].label}`, to: `/commandes/${encodeURIComponent(id)}` })
      setSimulating(false)
    }, 7600)
  }

  useEffect(() => {
    if (!autoSim) return
    const t = setInterval(() => { simulate() }, 12000)
    return () => clearInterval(t)
  }, [autoSim, simulating])

  // Appels IA : simule une vague d'appels avec un nombre limité de lignes simultanées
  const queue = useRef<string[]>([])
  const running = useRef(0)
  const pump = () => {
    const st = stateRef.current
    const cs = st.settings.calls
    while (running.current < cs.concurrency && queue.current.length) {
      const id = queue.current.shift()!
      const o = st.orders.find((x) => x.id === id)
      if (!o) continue
      running.current++
      const r = Math.random()
      const noWa = o.motif === 'sans_whatsapp'
      let channel: CallChannel = cs.strategy === 'phone' || (cs.strategy === 'wa_then_phone' && noWa) ? 'phone' : 'whatsapp'
      const needPerm = channel === 'whatsapp' && Math.random() < 0.6
      const permRefused = needPerm && Math.random() < 0.22
      if (permRefused && cs.strategy === 'wa_then_phone') channel = 'phone'
      let result: CallResult = r < 0.52 ? 'confirmee' : r < 0.68 ? 'pas_reponse' : r < 0.78 ? 'annulee' : r < 0.86 ? 'reportee' : r < 0.94 ? 'rappel' : 'messagerie'
      if (permRefused && cs.strategy === 'wa') result = 'sans_permission'
      const lid = `L-${id}-${Date.now()}`
      const t0 = Date.now()
      const up = (stage: LiveCall['stage'], res?: CallResult) => dispatch({ type: 'live', live: { id: lid, orderId: id, channel, stage, startedAt: t0, result: res } })
      up(needPerm ? 'permission' : 'ring')
      const tPerm = needPerm ? 1600 : 0
      const silent = ['pas_reponse', 'sans_permission'].includes(result)
      if (!silent) setTimeout(() => up('ring'), tPerm)
      const tRing = tPerm + 1400 + Math.random() * 900
      if (!silent && result !== 'messagerie') setTimeout(() => up('talk'), tRing)
      const tEnd = tRing + (silent ? 600 : result === 'messagerie' ? 900 : 2600 + Math.random() * 2400)
      setTimeout(() => {
        up('done', result)
        const h = Math.floor(Math.random() * 1000)
        const dur = silent ? 0 : result === 'messagerie' ? 18 : result === 'confirmee' ? 55 + (h % 60) : 25 + (h % 40)
        const { t, s } = transcriptFor(o, result)
        dispatch({ type: 'call', call: { id: `C-${id}-${Date.now()}`, orderId: id, at: Date.now(), channel, dur, result, cost: costOf(o.country, channel, dur), lang: langFor(o.country, h), transcript: t, summary: s } })
        const map: Partial<Record<CallResult, [StatusKey, string?]>> = { confirmee: ['confirmee'], annulee: ['annulee', 'change_avis'], reportee: ['reportee'], rappel: ['a_traiter'] }
        if (map[result]) dispatch({ type: 'status', ids: [id], status: map[result]![0], by: 'Agent IA (appel)', motif: map[result]![1] })
        dispatch({ type: 'message', id, msg: { who: 'sys', text: `Appel IA ${channel === 'whatsapp' ? 'WhatsApp' : 'téléphone'} · ${fmtDur(dur)} · ${RESULT[result].label}`, at: Date.now() } } as any)
        setTimeout(() => dispatch({ type: 'liveRemove', id: lid }), 2600)
        running.current--
        if (!queue.current.length && running.current === 0) toast('Vague d’appels terminée')
        pump()
      }, tEnd)
    }
  }
  const startCalls = (ids: string[]) => {
    const fresh = ids.filter((i) => !queue.current.includes(i) && !stateRef.current.live.some((l) => l.orderId === i))
    queue.current.push(...fresh)
    toast(`${fresh.length} appel${fresh.length > 1 ? 's' : ''} lancé${fresh.length > 1 ? 's' : ''} · ${stateRef.current.settings.calls.concurrency} lignes en parallèle`)
    pump()
  }

  const value = useMemo(() => ({ state, dispatch, dark, setDark, filters, setFilters, toast, toasts, simulate, simulating, autoSim, setAutoSim, paletteOpen, setPaletteOpen, assistant, openAssistant, closeAssistant, startCalls }),
    [state, dark, filters, toasts, simulating, autoSim, paletteOpen, assistant])
  return <C.Provider value={value}>{children}</C.Provider>
}

// Commandes filtrées par les filtres globaux (période, boutiques, marchés)
export const NOW = now0
export function useCat() {
  const { state, dispatch } = useApp()
  const ix = useMemo(() => indexCat(state.cat, now0), [state.cat])
  const set = (fn: (c: Cat) => Cat) => dispatch({ type: 'cat', fn })
  return { cat: state.cat, ix, set, fee: state.settings.costs.shipping }
}
export function useOrders(opts: { ignorePeriod?: boolean } = {}) {
  const { state, filters } = useApp()
  return useMemo(() => state.orders.filter((o) =>
    (!filters.stores.length || filters.stores.includes(o.store)) &&
    (!filters.markets.length || filters.markets.includes(o.country)) && nicheOk(filters.niches, o.product.name) &&
    (opts.ignorePeriod || (o.createdAt >= filters.period.from && o.createdAt <= filters.period.to))
  ), [state.orders, filters, opts.ignorePeriod])
}

export function usePrevOrders() {
  const { state, filters } = useApp()
  return useMemo(() => {
    const span = filters.period.to - filters.period.from
    const from = filters.period.from - span - 1, to = filters.period.from - 1
    return state.orders.filter((o) => (!filters.stores.length || filters.stores.includes(o.store)) && (!filters.markets.length || filters.markets.includes(o.country)) && nicheOk(filters.niches, o.product.name) && o.createdAt >= from && o.createdAt <= to)
  }, [state.orders, filters])
}

export const allStores = () => STORES
export { COUNTRIES, SMAP }
