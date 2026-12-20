import { useEffect, useMemo, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, ShoppingCart, TriangleAlert, MessageCircle, RefreshCcw, FileX2, Truck, Users, Wallet, ChartColumn,
  Store, Globe, Sparkles, UsersRound, Settings, Search, Bell, Moon, Sun, Zap, Menu, Check, CornerDownLeft, QrCode, ChevronsUpDown, Activity,
  PhoneCall, Package, FlaskConical, Ship, HeartPulse, TrendingUp, ClipboardPen, Target, FileText, Grid3x3, Boxes, Megaphone, Plane, Flame, LifeBuoy, Sunrise, Landmark, Plug, ChevronDown,
} from 'lucide-react'
import { CoachPanel, PageHelpButton } from '../pages/Help'
import { useApp, useOrders } from '../store'
import { ago, cx, StatusBadge } from './ui'
import { ActiveFilters, MarketFilter, PeriodPicker, StoreFilter, NicheFilter } from './Filters'
import { AssistantPanel, KolisLauncher } from './Assistant'

const NAV = [
  { group: 'Pilotage', items: [
    { to: '/journee', l: 'Ta journée', i: Sunrise, match: /^\/journee/ },
    { to: '/', l: 'Tableau de bord', i: LayoutDashboard, match: /^\/($|observatoire|rapports|statistiques)/ },
    { to: '/sante', l: 'Santé du business', i: HeartPulse },
    { to: '/finances', l: 'Finances', i: Wallet, match: /^\/(finances|comptes)/ },
    { to: '/pub', l: 'Publicité et fatigue', i: Flame },
    { to: '/previsions', l: 'Prévisions et objectifs', i: TrendingUp, match: /^\/(previsions|objectifs)/ },
    { to: '#assistant', l: 'Kolis, ton assistant', i: Sparkles, action: true },
  ] },
  { group: 'Ventes', items: [
    { to: '/commandes', l: 'Commandes', i: ShoppingCart, count: 'todo', match: /^\/(commandes|a-traiter|performance|analyse)/ },
    { to: '/conversations', l: 'Conversations', i: MessageCircle, count: 'unread' },
    { to: '/relances', l: 'Relances et appels', i: RefreshCcw, count: 'calls', match: /^\/(relances|appels|formulaires)/ },
    { to: '/livraisons', l: 'Livraisons', i: Truck },
    { to: '/clients', l: 'Clients', i: Users },
  ] },
  { group: 'Produits', items: [
    { to: '/tests', l: 'Tests produits', i: FlaskConical, match: /^\/tests/ },
    { to: '/produits', l: 'Catalogue', i: Package, match: /^\/(produits|matrice)/ },
    { to: '/stock', l: 'Stock et expéditions', i: Ship, match: /^\/(stock|expeditions)/ },
  ] },
  { group: 'Configuration', items: [
    { to: '/boutiques', l: 'Boutiques et marchés', i: Store, match: /^\/(boutiques|marches|agences|transitaires)/ },
    { to: '/whatsapp', l: 'WhatsApp', i: MessageCircle, count: 'wa' },
    { to: '/agent', l: 'Agent IA', i: Sparkles },
    { to: '/equipe', l: 'Équipe et paramètres', i: UsersRound, match: /^\/(equipe|parametres|integrations)/ },
  ] },
  { group: 'Aide', items: [
    { to: '/aide', l: 'Aide et tutoriel', i: LifeBuoy, match: /^\/aide/ },
  ] },
]
const QUICK = [
  { to: '/', l: 'Tableau de bord', i: LayoutDashboard },
  { to: '/a-traiter', l: 'Commandes à traiter', i: ShoppingCart },
  { to: '/tests', l: 'Tests produits', i: FlaskConical },
  { to: '/sante', l: 'Santé du business', i: HeartPulse },
]
// Sous-onglets : plusieurs pages proches derrière une seule entrée du menu
export const TABS: { match: RegExp; tabs: [string, string, string?][] }[] = [
  { match: /^\/journee/, tabs: [['/journee', 'Ta journée'], ['/journee/tableau', 'Tableau des actions']] },
  { match: /^\/whatsapp/, tabs: [['/whatsapp', 'Numéros'], ['/whatsapp/copilote', 'Copilote du matin']] },
  { match: /^\/aide/, tabs: [['/aide', 'Bien démarrer'], ['/aide/ecrans', 'Guide des écrans'], ['/aide/lexique', 'Les mots de Konfirm']] },
  { match: /^\/($|observatoire|rapports|statistiques)$/, tabs: [['/', 'Vue d’ensemble'], ['/statistiques', 'Statistiques des commandes'], ['/observatoire', 'Par pays'], ['/rapports', 'Rapport de la semaine']] },
  { match: /^\/saisie/, tabs: [['/saisie', 'Pub par produit'], ['/saisie/frais', 'Frais de la semaine'], ['/saisie/reversements', 'Reversements des agences']] },
  { match: /^\/(finances|comptes)/, tabs: [['/finances', 'Vue d’ensemble'], ['/finances/rentabilite', 'Rentabilité par produit'], ['/finances/mouvements', 'Entrées et sorties'], ['/comptes', 'Comptes'], ['/finances/regles', 'Comment l’argent bouge']] },
  { match: /^\/tests/, tabs: [['/tests', 'Tests'], ['/tests/winrate', 'Win rate et analyses']] },
  { match: /^\/(previsions|objectifs)/, tabs: [['/previsions', 'Prévisions'], ['/objectifs', 'Objectifs et paliers']] },
  { match: /^\/(commandes|a-traiter|performance|analyse)$/, tabs: [['/commandes', 'Toutes les commandes'], ['/a-traiter', 'À traiter', 'todo'], ['/performance', 'Performance par marché'], ['/analyse', 'Créas et produits']] },
  { match: /^\/(relances|appels|formulaires)/, tabs: [['/relances', 'Relances WhatsApp'], ['/appels', 'Appels IA', 'calls'], ['/formulaires', 'Formulaires abandonnés']] },
  { match: /^\/(produits|matrice)$/, tabs: [['/produits', 'Cartes produits'], ['/matrice', 'Matrice produit × pays']] },
  { match: /^\/(stock|expeditions)/, tabs: [['/stock', 'Stock'], ['/expeditions', 'Achats et expéditions'], ['/stock/reappro', 'Planificateur de réappro']] },
  { match: /^\/(boutiques|marches|agences|transitaires)/, tabs: [['/boutiques', 'Boutiques'], ['/marches', 'Marchés et coûts'], ['/agences', 'Agences de livraison'], ['/transitaires', 'Transitaires']] },
  { match: /^\/(equipe|parametres|integrations)/, tabs: [['/equipe', 'Équipe'], ['/parametres', 'Paramètres'], ['/integrations', 'Intégrations']] },
]
import { StatusImportHost } from './StatusImport'
function SubTabs() {
  const { pathname } = useLocation()
  const { state } = useApp()
  const g = TABS.find((t) => t.match.test(pathname))
  if (!g) return null
  const todo = state.orders.filter((o) => o.status === 'a_traiter').length, wa = state.sessions.filter((x) => x.status !== 'connecte').length
  const badge = (k?: string) => k === 'todo' && todo ? todo : k === 'wa' && wa ? wa : k === 'calls' && state.live.length ? state.live.length : 0
  return (
    <nav aria-label="Sous-onglets" className="-mb-1 flex flex-wrap gap-1 border-b border-line">
      {g.tabs.map(([to, l, k]) => { const on = pathname === to
        return <NavLink key={to} to={to} end className={cx('-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-[13.5px] transition', on ? 'border-gold font-semibold text-ink' : 'border-transparent text-muted hover:text-ink')}>{l}{badge(k) > 0 && <span className="rounded-full bg-gold px-1.5 text-[11px] font-bold text-goldink">{badge(k)}</span>}</NavLink> })}
    </nav>
  )
}

function Sidebar({ onNav }: { onNav?: () => void }) {
  const { state, toast, openAssistant } = useApp()
  const inPeriod = useOrders()
  const orders = useOrders({ ignorePeriod: true })
  const [orgOpen, setOrgOpen] = useState(false)
  const { pathname } = useLocation()
  const [org, setOrg] = useState('NEEM Média')
  const [closed, setClosed] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('konfirm.navClosed') || '[]') } catch { return [] } })
  const toggle = (g: string) => { const n = closed.includes(g) ? closed.filter((x) => x !== g) : [...closed, g]; setClosed(n); try { localStorage.setItem('konfirm.navClosed', JSON.stringify(n)) } catch { /* rien */ } }
  const waDown = state.sessions.filter((s) => s.status !== 'connecte').length
  const counts: Record<string, number> = {
    all: inPeriod.length,
    todo: orders.filter((o) => o.status === 'a_traiter').length,
    unread: orders.filter((o) => o.unread).length,
  }
  const msgs = orders.reduce((s, o) => s + o.messages.filter((m) => m.who === 'agent').length, 0)
  return (
    <aside className="flex h-full w-[248px] flex-col gap-5 overflow-y-auto bg-side px-3.5 py-5 text-white/80">
      <div className="relative">
        <button onClick={() => setOrgOpen(!orgOpen)} className="flex w-full items-center gap-2.5 rounded-xl px-1.5 py-1 text-left hover:bg-white/[.07]">
          <div className="flex h-[34px] w-[34px] items-center justify-center rounded-[10px] bg-gold text-goldink"><Check size={18} strokeWidth={3} /></div>
          <div className="flex flex-1 flex-col"><span className="text-base font-bold tracking-tight text-white">Konfirm</span><span className="text-[11.5px] text-white/55">{org}</span></div>
          <ChevronsUpDown size={15} className="text-white/55" />
        </button>
        {orgOpen && <>
          <div className="fixed inset-0 z-30" onClick={() => setOrgOpen(false)} />
          <div className="absolute left-0 right-0 z-40 mt-2 overflow-hidden rounded-xl border border-white/10 bg-white/[.06] py-1.5 shadow-2xl">
            <div className="px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-[.06em] text-white/55">Organisations</div>
            {['NEEM Média', 'Client démo · Maison Awa (fictive)'].map((o) => (
              <button key={o} onClick={() => { setOrg(o); setOrgOpen(false); toast(`Espace : ${o}`) }} className="flex w-full items-center justify-between px-3 py-2 text-left text-[13px] text-white hover:bg-white/[.07]">{o}{org === o && <Check size={14} className="text-[#F29A52]" />}</button>
            ))}
            <div className="mt-1 border-t border-white/10 px-3 pt-2 text-[12px] text-white/55">Une organisation = un client de l’agence, avec ses boutiques et ses numéros.</div>
          </div>
        </>}
      </div>
      <div className="grid grid-cols-2 gap-1.5" aria-label="Raccourcis">
        {QUICK.map((q) => <NavLink key={q.to} to={q.to} end={q.to === '/'} onClick={onNav} className={({ isActive }) => cx('flex flex-col gap-1.5 rounded-xl border px-2.5 py-2 text-[12px] font-semibold leading-tight transition', isActive ? 'border-gold/60 bg-white/[.09] text-white' : 'border-white/10 text-white/80 hover:bg-white/[.07] hover:text-white')}><q.i size={15} className="text-gold" />{q.l}</NavLink>)}
      </div>
      <NavLink to="/saisie" onClick={onNav} className={({ isActive }) => cx('flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13.5px] font-semibold transition', isActive ? 'bg-gold text-goldink' : 'bg-gold/15 text-gold hover:bg-gold/25')}>
        <ClipboardPen size={17} /><span className="flex flex-1 flex-col leading-tight">Saisie de la semaine<span className="text-[11px] font-normal opacity-80">pub, frais, reversements</span></span>
      </NavLink>
      <nav className="flex flex-col gap-3" aria-label="Navigation principale">
        {NAV.map((g) => { const isClosed = closed.includes(g.group) && !g.items.some((it: any) => it.match ? it.match.test(pathname) : it.to === pathname)
          return (
          <div key={g.group} className="flex flex-col gap-0.5">
            <button onClick={() => toggle(g.group)} aria-expanded={!isClosed} className="flex items-center px-2.5 pb-1 text-left text-[11px] font-semibold uppercase tracking-[.06em] text-white/55 hover:text-white/80"><span className="flex-1">{g.group}</span><ChevronDown size={13} className={cx('transition', isClosed && '-rotate-90')} /></button>
            {!isClosed && g.items.map((it: any) => it.action ? (
              <button key={it.to} onClick={() => { openAssistant(); onNav?.() }} className="flex h-10 items-center gap-2.5 rounded-[9px] px-2.5 text-left text-[13.5px] text-white/75 transition hover:bg-white/[.07] hover:text-white">
                <it.i size={17} strokeWidth={1.8} /><span className="flex-1">{it.l}</span><span className="rounded-full bg-gold/15 px-2 py-0.5 text-[10.5px] font-bold text-gold">IA</span>
              </button>
            ) : (
              <NavLink key={it.to} to={it.to} end={it.to === '/'} onClick={onNav}
                className={({ isActive: a0 }) => { const isActive = it.match ? it.match.test(pathname) : a0; return cx('flex h-10 items-center gap-2.5 rounded-[9px] px-2.5 text-[13.5px] transition', isActive ? 'bg-white/[.09] font-semibold text-white [&>svg:first-child]:text-gold' : 'text-white/75 hover:bg-white/[.07] hover:text-white') }}>
                <it.i size={17} strokeWidth={1.8} />
                <span className="flex-1">{it.l}</span>
                {it.count === 'all' && <span className="text-[11.5px] text-white/55">{counts.all}</span>}
                {it.count === 'todo' && counts.todo > 0 && <span className="rounded-full bg-gold px-2 py-0.5 text-[11px] font-bold text-goldink">{counts.todo}</span>}
                {it.count === 'wa' && waDown > 0 && <span className="rounded-full bg-gold px-2 py-0.5 text-[11px] font-bold text-goldink">{waDown}</span>}
                {it.count === 'calls' && (state.live.length > 0 ? <span className="flex items-center gap-1 rounded-full bg-gold px-2 py-0.5 text-[11px] font-bold text-goldink"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-goldink" />{state.live.length}</span> : null)}
                {it.count === 'unread' && counts.unread > 0 && <span className="rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-bold text-goldink">{counts.unread}</span>}
              </NavLink>
            ))}
          </div>
        ) })}
      </nav>
      <div className="mt-auto flex flex-col gap-3">
        <div className="flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[.06] p-3.5">
          <div className="flex justify-between text-xs"><span className="text-white/55">Messages WhatsApp · déc.</span><span className="font-semibold text-white">{msgs.toLocaleString('fr-FR')}</span></div>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-gold" style={{ width: `${Math.min(100, (msgs / 2000) * 100)}%` }} /></div>
          <span className="text-[11.5px] text-white/55">Forfait Pro · 2 000 messages inclus</span>
        </div>
        <div className="flex items-center gap-2.5 px-1.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gold text-xs font-bold text-goldink">ID</div>
          <div className="flex flex-col"><span className="text-[13px] font-semibold text-white">Idriss</span><span className="text-[11.5px] text-white/55">Propriétaire</span></div>
        </div>
      </div>
    </aside>
  )
}

const PAGES = [...NAV.flatMap((g) => g.items.filter((i: any) => !i.action && !i.match).map((i) => ({ to: i.to, l: i.l }))), ...NAV.flatMap((g) => g.items.filter((i: any) => i.match).map((i) => ({ to: i.to, l: i.l }))), ...TABS.flatMap((t) => t.tabs.map(([to, l]) => ({ to, l })))].filter((p, i, a) => a.findIndex((q) => q.to === p.to) === i)

function Palette() {
  const { paletteOpen, setPaletteOpen, state } = useApp()
  const [q, setQ] = useState('')
  const nav = useNavigate()
  useEffect(() => { if (paletteOpen) setQ('') }, [paletteOpen])
  const res = useMemo(() => {
    const t = q.toLowerCase().trim()
    const pages = PAGES.filter((p) => !t || p.l.toLowerCase().includes(t)).slice(0, 5)
    const orders = t ? state.orders.filter((o) => `${o.id} ${o.name} ${o.phone} ${o.area}`.toLowerCase().includes(t)).slice(0, 8) : []
    return { pages, orders }
  }, [q, state.orders])
  if (!paletteOpen) return null
  const go = (to: string) => { nav(to); setPaletteOpen(false) }
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-[12vh]" onMouseDown={() => setPaletteOpen(false)}>
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-line px-4"><Search size={17} className="text-muted" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher une commande, un client, un numéro, une page…" className="h-14 flex-1 bg-transparent text-[14px] outline-none placeholder:text-muted"
            onKeyDown={(e) => { if (e.key === 'Escape') setPaletteOpen(false); if (e.key === 'Enter') { if (res.orders[0]) go(`/commandes/${encodeURIComponent(res.orders[0].id)}`); else if (res.pages[0]) go(res.pages[0].to) } }} />
          <kbd className="rounded border border-line px-1.5 text-[11px] text-muted">Échap</kbd>
        </div>
        <div className="max-h-[420px] overflow-y-auto p-2">
          {res.orders.length > 0 && <div className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase text-muted">Commandes</div>}
          {res.orders.map((o) => (
            <button key={o.id} onClick={() => go(`/commandes/${encodeURIComponent(o.id)}`)} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-surface2">
              <span className="w-24 text-[13px] font-semibold">{o.id}</span><span className="flex-1 text-[13px]">{o.name} <span className="text-muted">· {o.phone}</span></span><StatusBadge s={o.status} />
            </button>
          ))}
          <div className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase text-muted">Pages</div>
          {res.pages.map((p) => (
            <button key={p.to} onClick={() => go(p.to)} className="flex w-full items-center justify-between rounded-lg px-2 py-2 text-left text-[13px] hover:bg-surface2">{p.l}<CornerDownLeft size={14} className="text-muted" /></button>
          ))}
        </div>
      </div>
    </div>
  )
}

function Notifications() {
  const { state, dispatch } = useApp()
  const [open, setOpen] = useState(false)
  const nav = useNavigate()
  const unread = state.notifications.filter((n) => !n.read).length
  return (
    <div className="relative">
      <button aria-label="Notifications" onClick={() => { setOpen(!open); if (!open) setTimeout(() => dispatch({ type: 'readNotifs' }), 1500) }} className="relative flex h-10 w-10 items-center justify-center rounded-[10px] border border-line bg-surface hover:bg-surface2">
        <Bell size={17} />{unread > 0 && <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[10.5px] font-bold text-white">{unread}</span>}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-40 mt-2 w-[340px] overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
            <div className="border-b border-line px-4 py-3 text-sm font-semibold">Notifications</div>
            <div className="max-h-[360px] overflow-y-auto">
              {state.notifications.map((n) => (
                <button key={n.id} onClick={() => { if (n.to) nav(n.to); setOpen(false) }} className="flex w-full gap-3 border-b border-line px-4 py-3 text-left hover:bg-surface2">
                  <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.read ? 'bg-line' : 'bg-brand')} />
                  <span className="flex flex-col gap-0.5"><span className="text-[13px]">{n.text}</span><span className="text-[11.5px] text-muted">{ago(n.at)}</span></span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

export default function Layout() {
  const loc = useLocation()
  const { dark, setDark, toasts, simulate, simulating, autoSim, setAutoSim, setPaletteOpen, openAssistant, assistant } = useApp()
  const scoped = useOrders()
  const noFilterPages = ['/whatsapp', '/equipe', '/parametres', '/agent', '/boutiques', '/marches', '/comptes', '/integrations', '/objectifs', '/aide', '/whatsapp/copilote']
  const showFilters = !noFilterPages.some((p) => loc.pathname.startsWith(p))
  const [mobileNav, setMobileNav] = useState(false)
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen(true) } }
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [])
  useEffect(() => { document.getElementById('main-scroll')?.scrollTo(0, 0) }, [loc.pathname])
  return (
    <div className="flex h-full">
      <div className="hidden h-full shrink-0 lg:block"><Sidebar /></div>
      {mobileNav && <div className="fixed inset-0 z-40 flex bg-black/40 lg:hidden" onClick={() => setMobileNav(false)}><div onClick={(e) => e.stopPropagation()}><Sidebar onNav={() => setMobileNav(false)} /></div></div>}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-2.5 border-b border-line bg-surface px-4 py-3 lg:px-7">
          <button aria-label="Menu" onClick={() => setMobileNav(true)} className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-line lg:hidden"><Menu size={18} /></button>
          <button onClick={() => setPaletteOpen(true)} className="flex h-10 min-w-[200px] flex-1 items-center gap-2 rounded-[10px] border border-line bg-surface2 px-3 text-left text-[13px] text-muted hover:border-brand sm:max-w-[360px]">
            <Search size={16} /><span className="flex-1 truncate">Commande, client, numéro…</span><kbd className="hidden rounded border border-line px-1.5 text-[11px] sm:inline">⌘K</kbd>
          </button>
          <div className="flex-1" />
          <button onClick={simulate} disabled={simulating} className="flex h-10 items-center gap-2 rounded-[10px] bg-gold px-3.5 text-[13px] font-semibold text-goldink hover:brightness-105 disabled:opacity-60">
            <Zap size={15} />{simulating ? 'Agent en cours…' : 'Simuler une commande'}
          </button>
          <label className="flex h-10 cursor-pointer items-center gap-2 rounded-[10px] border border-line px-3 text-xs text-muted">
            <input type="checkbox" checked={autoSim} onChange={(e) => setAutoSim(e.target.checked)} className="accent-[rgb(var(--brand))]" />Flux auto
          </label>
          <span className="hidden rounded-full bg-accentsoft px-2.5 py-1 text-[11.5px] font-semibold text-accent xl:inline">Données de démo</span>
          <button onClick={() => openAssistant()} className="flex h-10 items-center gap-2 rounded-[10px] border border-brand bg-brandsoft px-3 text-[13px] font-semibold text-brandink hover:brightness-95"><Sparkles size={15} /><span className="hidden sm:inline">Assistant</span></button>
          <PageHelpButton />
          <Notifications />
          <button aria-label="Changer de thème" onClick={() => setDark(!dark)} className="flex h-10 items-center gap-2 rounded-[10px] border border-line bg-surface px-3 text-[13px] hover:bg-surface2">
            {dark ? <Sun size={16} /> : <Moon size={16} />}<span className="hidden sm:inline">{dark ? 'Clair' : 'Sombre'}</span>
          </button>
        </header>
        {showFilters && (
          <div className="relative z-30 flex flex-wrap items-center gap-2.5 border-b border-line bg-surface/70 px-4 py-2.5 backdrop-blur lg:px-7">
            <PeriodPicker /><StoreFilter /><MarketFilter /><NicheFilter />
            <div className="flex-1" />
            <ActiveFilters count={scoped.filter((o) => !o.test).length} tests={scoped.filter((o) => o.test).length} />
          </div>
        )}
        <main id="main-scroll" className="flex-1 overflow-y-auto">
          <div className="mx-auto flex w-full max-w-[1640px] flex-col gap-5 px-4 pb-12 pt-6 lg:px-7"><SubTabs /><Outlet /><StatusImportHost /></div>
        </main>
      </div>
      <Palette />
      <AssistantPanel />
      <CoachPanel />
      <KolisLauncher />
      <div className="pointer-events-none fixed bottom-20 right-5 z-50 flex flex-col gap-2">
        {toasts.map((t) => <div key={t.id} className="pointer-events-auto flex items-center gap-2 rounded-xl bg-[#0A1222] px-4 py-3 text-[13px] text-white shadow-2xl"><Check size={15} className="text-[#5FD3A3]" />{t.text}</div>)}
      </div>
    </div>
  )
}
