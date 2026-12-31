// Coquille de l'application : menu, en-tête, sous-onglets. Portée de
// prototype/source/src/components/Layout.tsx, sans ce qui dépend de modules à venir
// (recherche, filtres, Kolis, organisation, forfait). La cloche arrive avec J10.
import {
  ArrowRight,
  Check,
  ChevronDown,
  Compass,
  LifeBuoy,
  LogOut,
  MapPin,
  Menu,
  Moon,
  Sigma,
  Sun,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { NOMS_ROLES, useSession } from '../lib/session'
import { useTheme } from '../lib/theme'
import { NAV, QUICK, SAISIE, TABS } from '../navigation'
import { Cloche } from './cloche'
import { cx, Drawer, Select } from './ui'

const CLE_MENU = 'konfirm.navClosed'

function SubTabs() {
  const { pathname } = useLocation()
  const g = TABS.find((t) => t.match.test(pathname))
  if (!g) return null
  return (
    <nav aria-label="Sous-onglets" className="-mb-1 flex flex-wrap gap-1 border-b border-line">
      {g.tabs.map(([to, l]) => {
        const on = pathname === to
        return (
          <NavLink
            key={to}
            to={to}
            end
            className={cx(
              '-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-[13.5px] transition',
              on
                ? 'border-gold font-semibold text-ink'
                : 'border-transparent text-muted hover:text-ink',
            )}
          >
            {l}
          </NavLink>
        )
      })}
    </nav>
  )
}

function lireMenuFerme(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(CLE_MENU) ?? '[]')
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function Sidebar({ onNav }: { onNav?: () => void }) {
  const { pathname } = useLocation()
  const [closed, setClosed] = useState<string[]>(lireMenuFerme)
  const toggle = (g: string) => {
    const n = closed.includes(g) ? closed.filter((x) => x !== g) : [...closed, g]
    setClosed(n)
    try {
      localStorage.setItem(CLE_MENU, JSON.stringify(n))
    } catch {
      // rien à faire
    }
  }
  return (
    <aside className="flex h-full w-[248px] flex-col gap-5 overflow-y-auto bg-side px-3.5 py-5 text-white/80">
      <div className="flex items-center gap-2.5 px-1.5 py-1">
        <div className="flex h-[34px] w-[34px] items-center justify-center rounded-[10px] bg-gold text-goldink">
          <Check size={18} strokeWidth={3} />
        </div>
        <span className="text-base font-bold tracking-tight text-white">Konfirm</span>
      </div>
      <div className="grid grid-cols-2 gap-1.5" aria-label="Raccourcis">
        {QUICK.map((q) => (
          <NavLink
            key={q.to}
            to={q.to}
            end={q.to === '/'}
            onClick={onNav}
            className={({ isActive }) =>
              cx(
                'flex flex-col gap-1.5 rounded-xl border px-2.5 py-2 text-[12px] font-semibold leading-tight transition',
                isActive
                  ? 'border-gold/60 bg-white/[.09] text-white'
                  : 'border-white/10 text-white/80 hover:bg-white/[.07] hover:text-white',
              )
            }
          >
            <q.i size={15} className="text-gold" />
            {q.l}
          </NavLink>
        ))}
      </div>
      <NavLink
        to={SAISIE.to}
        onClick={onNav}
        className={() =>
          cx(
            'flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13.5px] font-semibold transition',
            pathname.startsWith('/saisie')
              ? 'bg-gold text-goldink'
              : 'bg-gold/15 text-gold hover:bg-gold/25',
          )
        }
      >
        <SAISIE.i size={17} />
        <span className="flex flex-1 flex-col leading-tight">
          {SAISIE.l}
          <span className="text-[11px] font-normal opacity-80">pub, frais, reversements</span>
        </span>
      </NavLink>
      <nav className="flex flex-col gap-3" aria-label="Navigation principale">
        {NAV.map((g) => {
          const isClosed =
            closed.includes(g.group) &&
            !g.items.some((it) => (it.match ? it.match.test(pathname) : it.to === pathname))
          return (
            <div key={g.group} className="flex flex-col gap-0.5">
              <button
                onClick={() => toggle(g.group)}
                aria-expanded={!isClosed}
                className="flex items-center px-2.5 pb-1 text-left text-[11px] font-semibold uppercase tracking-[.06em] text-white/55 hover:text-white/80"
              >
                <span className="flex-1">{g.group}</span>
                <ChevronDown size={13} className={cx('transition', isClosed && '-rotate-90')} />
              </button>
              {!isClosed &&
                g.items.map((it) => (
                  <NavLink
                    key={it.to}
                    to={it.to}
                    end={it.to === '/'}
                    onClick={onNav}
                    className={({ isActive: a0 }) => {
                      const isActive = it.match ? it.match.test(pathname) : a0
                      return cx(
                        'flex h-10 items-center gap-2.5 rounded-[9px] px-2.5 text-[13.5px] transition',
                        isActive
                          ? 'bg-white/[.09] font-semibold text-white [&>svg:first-child]:text-gold'
                          : 'text-white/75 hover:bg-white/[.07] hover:text-white',
                      )
                    }}
                  >
                    <it.i size={17} strokeWidth={1.8} />
                    <span className="flex-1">{it.l}</span>
                  </NavLink>
                ))}
            </div>
          )
        })}
      </nav>
    </aside>
  )
}

// Organisation courante (à choisir s'il y en a plusieurs), rôle et déconnexion.
function Compte() {
  const { organisation, organisations, choisir, deconnecter, session } = useSession()
  if (!organisation) return null
  return (
    <div className="flex items-center gap-2">
      {organisations.length > 1 ? (
        <Select
          label="Organisation"
          value={organisation.id}
          onChange={choisir}
          options={organisations.map((o) => [o.id, o.nom])}
        />
      ) : (
        <span className="hidden flex-col text-right leading-tight md:flex">
          <b className="text-[13px]">{organisation.nom}</b>
          <span className="text-[11.5px] text-muted">
            {NOMS_ROLES[organisation.role]}
            {session?.user.email ? ` · ${session.user.email}` : ''}
          </span>
        </span>
      )}
      <button
        aria-label="Se déconnecter"
        title="Se déconnecter"
        onClick={() => void deconnecter()}
        className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-line bg-surface hover:bg-surface2"
      >
        <LogOut size={16} />
      </button>
    </div>
  )
}

// Aide (?) de l'en-tête : renvoie au guide des écrans et à l'aide.
function PageHelpButton() {
  const [open, setOpen] = useState(false)
  const fermer = () => setOpen(false)
  const liens = [
    { to: '/aide', i: Compass, t: 'Bien démarrer', s: 'les étapes pour tout configurer' },
    { to: '/aide/ecrans', i: MapPin, t: 'Guide des écrans', s: 'à quoi sert chaque page' },
    { to: '/aide/lexique', i: Sigma, t: 'Les mots de Konfirm', s: 'CPA max, CA livré, win rate…' },
  ]
  return (
    <>
      <button
        aria-label="Aide sur cette page"
        onClick={() => setOpen(true)}
        className="flex h-10 items-center gap-2 rounded-[10px] border border-line bg-surface px-3 text-[13px] hover:bg-surface2"
      >
        <LifeBuoy size={16} />
        <span className="hidden sm:inline">Aide</span>
      </button>
      <Drawer
        open={open}
        onClose={fermer}
        title={
          <span className="flex items-center gap-2">
            <LifeBuoy size={18} />
            Aide sur cette page
          </span>
        }
      >
        <div className="grid gap-2 p-5">
          {liens.map((x) => (
            <Link
              key={x.to}
              to={x.to}
              onClick={fermer}
              className="flex items-center gap-3 rounded-xl bg-surface2/70 p-3 text-[13px] hover:bg-surface2"
            >
              <x.i size={18} className="text-accent" />
              <span className="flex flex-1 flex-col">
                <b>{x.t}</b>
                <span className="text-muted">{x.s}</span>
              </span>
              <ArrowRight size={15} />
            </Link>
          ))}
        </div>
      </Drawer>
    </>
  )
}

export default function Layout() {
  const { pathname } = useLocation()
  const { sombre, setSombre } = useTheme()
  const [mobileNav, setMobileNav] = useState(false)
  useEffect(() => {
    document.getElementById('main-scroll')?.scrollTo?.(0, 0)
  }, [pathname])
  useEffect(() => {
    if (!mobileNav) return
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileNav(false)
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [mobileNav])
  return (
    <div className="flex h-full">
      <div className="hidden h-full shrink-0 lg:block">
        <Sidebar />
      </div>
      {mobileNav && (
        <div
          className="fixed inset-0 z-40 flex bg-black/40 lg:hidden"
          onClick={() => setMobileNav(false)}
        >
          <div onClick={(e) => e.stopPropagation()}>
            <Sidebar onNav={() => setMobileNav(false)} />
          </div>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-2.5 border-b border-line bg-surface px-4 py-3 lg:px-7">
          <button
            aria-label="Menu"
            onClick={() => setMobileNav(true)}
            className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-line lg:hidden"
          >
            <Menu size={18} />
          </button>
          <div className="flex-1" />
          <Cloche />
          <Compte />
          <PageHelpButton />
          <button
            aria-label="Changer de thème"
            aria-pressed={sombre}
            onClick={() => setSombre(!sombre)}
            className="flex h-10 items-center gap-2 rounded-[10px] border border-line bg-surface px-3 text-[13px] hover:bg-surface2"
          >
            {sombre ? <Sun size={16} /> : <Moon size={16} />}
            <span className="hidden sm:inline">{sombre ? 'Clair' : 'Sombre'}</span>
          </button>
        </header>
        <main id="main-scroll" className="flex-1 overflow-y-auto">
          <div className="mx-auto flex w-full max-w-[1640px] flex-col gap-5 px-4 pb-12 pt-6 lg:px-7">
            <SubTabs />
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
