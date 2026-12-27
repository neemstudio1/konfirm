// Commandes (J07), portage de prototype/source/src/pages/Orders.tsx : le trajet en 4 arrêts et
// les perdues, les étiquettes, la recherche, le tri, les actions en masse, la vue Kanban (une
// colonne par arrêt, pas les 13 statuts), l'export CSV et la commande saisie à la main.
// Les compteurs viennent de l'API (packages/chiffres) ; les commandes de test n'y entrent pas.
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Archive,
  Check,
  Clock,
  Columns3,
  CornerDownRight,
  Download,
  ExternalLink,
  Gem,
  LayoutList,
  PackageCheck,
  PackageX,
  PhoneCall,
  Plus,
  RefreshCcw,
  Search,
  Send,
  ShieldAlert,
  Truck,
  X,
} from 'lucide-react'
import {
  Button,
  Card,
  CountryTag,
  Drawer,
  Empty,
  Input,
  Modal,
  PageHeader,
  Risk,
  Select,
  StatusBadge,
  ago,
  cx,
} from '../components/ui'
import { compact, nf } from '../components/viz'
import {
  ChoixMotif,
  OrderActions,
  OrderFacts,
  numeroCommande,
  useChangerStatut,
  type LigneCommande,
} from '../components/commande'
import { Chargement, MessageErreur, francs, useDonnees, useEnvoi } from '../lib/donnees'
import { useSession } from '../lib/session'
import { MOTIFS, MOTIF_OBLIGATOIRE, STATUTS, STATUTS_ORDRE, type Statut } from '../lib/statuts'
import { supabase } from '../lib/supabase'
import { useToast } from '../lib/toast'

type Etape = 'confirmer' | 'relancer' | 'route' | 'livrees' | 'perdues'
type Liste = {
  commandes: LigneCommande[]
  total: number
  par_page: number
  trajet: Record<Etape, { commandes: number; montant: number; part: string | null }>
  par_statut: Partial<Record<Statut, number>>
  commandes_reelles: number
  tests: number
  etiquettes: Record<string, number>
  etapes: Record<Etape, Statut[]>
}

const COLS = '36px 1.7fr 1fr 1.5fr .55fr 1fr .9fr 1.15fr'
const ETAPES: { k: Etape; l: string; d: string; i: typeof PhoneCall }[] = [
  {
    k: 'confirmer',
    l: 'À confirmer',
    d: 'nouvelles, contactées, en discussion, à traiter',
    i: PhoneCall,
  },
  { k: 'relancer', l: 'À relancer', d: 'injoignables, reportées, liste d’attente', i: RefreshCcw },
  { k: 'route', l: 'En route', d: 'confirmées, envoyées, en livraison', i: Truck },
  { k: 'livrees', l: 'Livrées', d: 'commandes déjà livrées et payées', i: PackageCheck },
  { k: 'perdues', l: 'Perdues', d: 'annulées, refusées à la porte', i: PackageX },
]
const ETIQUETTES: { k: string; l: string; i: typeof ShieldAlert }[] = [
  { k: 'risque', l: 'À risque', i: ShieldAlert },
  { k: 'sans_reponse', l: 'Sans réponse depuis 24 h', i: Clock },
  { k: 'gros_panier', l: 'Gros paniers', i: Gem },
]

// Le trajet des commandes : une route avec 4 arrêts, une sortie pour les perdues, des étiquettes.
function OrderRoute({
  l,
  tab,
  setTab,
  qv,
  setQv,
}: {
  l: Liste
  tab: string
  setTab: (t: string) => void
  qv: string | null
  setQv: (v: string | null) => void
}) {
  const cur = ETAPES.find((x) => x.k === tab || l.etapes[x.k].includes(tab as Statut))
  const main = ETAPES.slice(0, 4)
  const lost = ETAPES[4] ?? ETAPES[0]
  if (!lost) return null
  const pc = (e: Etape) => nf(Number(l.trajet[e].part ?? 0), 0)
  const Stop = ({ g, i }: { g: (typeof ETAPES)[number]; i: number }) => {
    const on = cur?.k === g.k
    return (
      <button
        onClick={() => setTab(on && tab === g.k ? 'all' : g.k)}
        aria-pressed={on}
        className={cx(
          'group relative flex flex-col items-center gap-2 rounded-2xl px-2 pb-3 pt-0 text-center transition',
          on ? 'bg-surface2' : 'hover:bg-surface2/60',
        )}
      >
        <span
          className={cx(
            'relative z-10 flex h-11 w-11 items-center justify-center rounded-full border-[3px] transition',
            on
              ? 'border-navy bg-gold text-goldink'
              : 'border-navy bg-surface text-ink group-hover:bg-goldsoft',
          )}
        >
          <g.i size={18} strokeWidth={2} />
        </span>
        <span className="flex flex-col items-center gap-0.5">
          <span className="text-[11px] font-bold uppercase tracking-[.08em] text-muted">
            Arrêt {i + 1}
          </span>
          <b className="text-[13.5px]">{g.l}</b>
          <span className="tnum text-[26px] font-bold leading-none">
            {nf(l.trajet[g.k].commandes)}
          </span>
          <span className="tnum text-[11.5px] text-muted">
            {compact(l.trajet[g.k].montant)} F · {pc(g.k)} %
          </span>
        </span>
      </button>
    )
  }
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 shadow-card">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <b className="text-[16px]">Le trajet de tes {nf(l.commandes_reelles)} commandes</b>
        {l.tests > 0 && (
          <span className="text-[12px] text-muted">+ {nf(l.tests)} de test (hors chiffres)</span>
        )}
        <span className="text-[12.5px] text-muted">
          clique un arrêt pour filtrer la liste, puis affine par statut
        </span>
        {(tab !== 'all' || qv) && (
          <button
            onClick={() => {
              setTab('all')
              setQv(null)
            }}
            className="ml-auto text-[12.5px] font-semibold text-brandink hover:underline"
          >
            Tout afficher
          </button>
        )}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_230px]">
        <div className="relative">
          <div
            aria-hidden
            className="kroad absolute left-[12.5%] right-[12.5%] top-[16px] z-[1] hidden sm:block"
          />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {main.map((g, i) => (
              <Stop key={g.k} g={g} i={i} />
            ))}
          </div>
        </div>
        <button
          onClick={() => setTab(cur?.k === lost.k && tab === lost.k ? 'all' : lost.k)}
          aria-pressed={cur?.k === lost.k}
          className={cx(
            'flex items-start gap-3 rounded-2xl border-2 border-dashed p-3.5 text-left transition',
            cur?.k === lost.k ? 'border-neg/50 bg-neg/[.06]' : 'border-line hover:border-muted',
          )}
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface2 text-neg">
            <lost.i size={18} />
          </span>
          <span className="flex flex-col gap-0.5">
            <span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-[.08em] text-muted">
              <CornerDownRight size={12} />
              Sortie de route
            </span>
            <b className="text-[13.5px]">{lost.l}</b>
            <span className="tnum text-[22px] font-bold leading-none">
              {nf(l.trajet.perdues.commandes)}
            </span>
            <span className="tnum text-[11.5px] text-muted">
              {compact(l.trajet.perdues.montant)} F · {pc('perdues')} %
            </span>
            <span className="text-[11px] text-muted">{lost.d}</span>
          </span>
        </button>
      </div>
      {cur &&
        l.etapes[cur.k].length > 1 &&
        (() => {
          const st = l.etapes[cur.k]
          const tot = Math.max(1, l.trajet[cur.k].commandes)
          return (
            <div className="flex flex-col gap-1.5">
              <span className="flex items-center justify-between text-[12px] font-semibold text-muted">
                <span>Dans « {cur.l} » : répartition par statut</span>
                {tab !== cur.k && (
                  <button onClick={() => setTab(cur.k)} className="text-brandink hover:underline">
                    Toute l’étape
                  </button>
                )}
              </span>
              <div className="flex gap-[3px] overflow-hidden rounded-xl">
                {st.map((k) => {
                  const n = l.par_statut[k] ?? 0
                  const on = tab === k
                  return (
                    <button
                      key={k}
                      onClick={() => setTab(on ? cur.k : k)}
                      aria-pressed={on}
                      style={{ flexGrow: Math.max(n, tot * 0.12) }}
                      className={cx(
                        'flex min-w-[118px] basis-0 flex-col items-start gap-0.5 px-3 py-2 text-left transition',
                        on ? 'bg-navy text-white' : 'bg-surface2 hover:bg-line',
                      )}
                    >
                      <span className="flex items-center gap-1.5 text-[12px] font-semibold">
                        <span className={cx('h-2 w-2 rounded-full', STATUTS[k].dot)} />
                        {STATUTS[k].label}
                      </span>
                      <span
                        className={cx('tnum text-[16px] font-bold leading-none', on && 'text-gold')}
                      >
                        {nf(n)}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })()}
      <div className="flex flex-wrap items-center gap-2 border-t border-dashed border-line pt-3.5">
        <span className="mr-1 text-[11px] font-bold uppercase tracking-[.08em] text-muted">
          Étiquettes
        </span>
        {ETIQUETTES.map((v) => (
          <button
            key={v.k}
            data-on={qv === v.k}
            onClick={() => setQv(qv === v.k ? null : v.k)}
            className="ktag"
          >
            <v.i size={14} />
            {v.l}
            <span className="n">{l.etiquettes[v.k] ?? 0}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

function telecharger(rows: LigneCommande[]) {
  const head = [
    'commande',
    'date',
    'client',
    'telephone',
    'pays',
    'adresse',
    'ville',
    'boutique',
    'produit',
    'unites',
    'montant',
    'statut',
    'motif',
    'risque',
    'test',
  ]
  const lignes = rows.map((o) =>
    [
      numeroCommande(o),
      o.recue_le,
      o.client ?? '',
      o.telephone ?? '',
      o.pays ?? '',
      o.adresse ?? '',
      o.ville ?? '',
      o.boutique,
      o.produit,
      o.unites,
      o.montant,
      STATUTS[o.statut].label,
      o.motif ? (MOTIFS[o.motif] ?? o.motif) : '',
      o.risque ?? '',
      o.en_test ? 'oui' : '',
    ]
      .map((v) => `"${String(v).replace(/"/g, '""')}"`)
      .join(';'),
  )
  const blob = new Blob(['\ufeff' + [head.join(';'), ...lignes].join('\n')], {
    type: 'text/csv;charset=utf-8',
  })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'commandes-konfirm.csv'
  a.click()
  URL.revokeObjectURL(a.href)
}

export default function Commandes({ preset }: { preset?: Statut }) {
  const { peut, api } = useSession()
  const gerer = peut('commandes.gerer')
  const toast = useToast()
  const [tab, setTab] = useState<string>(preset ?? 'all')
  const [q, setQ] = useState('')
  const [risque, setRisque] = useState('all')
  const [tri, setTri] = useState('recentes')
  const [qv, setQv] = useState<string | null>(null)
  const [view, setView] = useState<'list' | 'kanban'>('list')
  const [sel, setSel] = useState<Record<string, boolean>>({})
  const [open, setOpen] = useState<string | null>(null)
  const [page, setPage] = useState(0)
  const [creating, setCreating] = useState(false)
  const [dragOver, setDragOver] = useState<Etape | null>(null)
  const [motifPour, setMotifPour] = useState<{ ids: string[]; statut: Statut } | null>(null)
  const [choixEtape, setChoixEtape] = useState<{ id: string; etape: Etape } | null>(null)
  const kanban = view === 'kanban' && !preset
  // Un filtre changé ramène à la première page.
  const sansPage =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v)
      setPage(0)
    }

  const params = useMemo(() => {
    const p: Record<string, string> = { tri, page: String(page) }
    if (q.trim()) p.q = q.trim()
    if (risque !== 'all') p.risque = risque
    if (qv) p.etiquette = qv
    if (tab !== 'all') {
      if (ETAPES.some((e) => e.k === tab)) p.etape = tab
      else p.statut = tab
    }
    if (kanban) {
      p.tout = 'true'
      delete p.etape
      delete p.statut
    }
    return p
  }, [tri, page, q, risque, qv, tab, kanban])
  const liste = useDonnees<Liste>('/commandes', params)
  const { recharger } = liste
  const l = liste.donnees

  // Une commande reçue ou changée apparaît sans recharger la page (Supabase Realtime, RLS).
  useEffect(() => {
    if (!supabase) return
    const client = supabase
    const canal = client
      .channel('liste-commandes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commandes' }, () =>
        recharger(),
      )
      .subscribe()
    return () => {
      void client.removeChannel(canal)
    }
  }, [recharger])

  const { changer, erreur } = useChangerStatut()
  const selected = Object.keys(sel).filter((k) => sel[k])
  const rows = l?.commandes ?? []
  const allPageSel = rows.length > 0 && rows.every((o) => sel[o.id])
  const openO = rows.find((o) => o.id === open)
  const apres = () => {
    setSel({})
    recharger()
  }
  const bulk = async (s: Statut, motif?: string) => {
    if (MOTIF_OBLIGATOIRE.includes(s) && !motif) {
      setMotifPour({ ids: selected, statut: s })
      return
    }
    if (await changer(selected, s, motif)) apres()
  }
  const deposer = async (id: string, etape: Etape) => {
    const st = l?.etapes[etape] ?? []
    if (st.length === 1 && st[0]) {
      const s = st[0]
      if (MOTIF_OBLIGATOIRE.includes(s)) setMotifPour({ ids: [id], statut: s })
      else if (await changer([id], s)) recharger()
    } else setChoixEtape({ id, etape })
  }
  const exporter = async () => {
    try {
      const tout = await api<Liste>('/commandes', { params: { ...params, tout: 'true' } })
      telecharger(tout.commandes)
    } catch {
      toast('Export impossible pour l’instant')
    }
  }

  return (
    <>
      <PageHeader
        title={preset ? 'À traiter' : 'Commandes'}
        sub={
          preset
            ? 'Commandes où un humain doit décider : l’agent n’était pas sûr de lui, le numéro est invalide ou en liste noire.'
            : 'Commandes COD remontées par Shopify ou saisies à la main, toutes boutiques et tous marchés.'
        }
        right={
          <>
            <Button onClick={() => void exporter()}>
              <Download size={15} />
              Exporter CSV
            </Button>
            {gerer && (
              <Button variant="primary" onClick={() => setCreating(true)}>
                <Plus size={15} />
                Nouvelle commande
              </Button>
            )}
          </>
        }
      />
      <MessageErreur texte={liste.erreur ?? erreur} />
      {!preset && l && (
        <OrderRoute
          l={l}
          tab={tab}
          setTab={(t) => {
            sansPage(setTab)(t)
            setSel({})
          }}
          qv={qv}
          setQv={sansPage(setQv)}
        />
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        <label className="flex h-10 min-w-[220px] flex-1 items-center gap-2 rounded-[10px] border border-line bg-surface px-3 text-muted sm:max-w-[320px]">
          <Search size={16} />
          <input
            value={q}
            onChange={(e) => sansPage(setQ)(e.target.value)}
            placeholder="Nom, téléphone, ville, produit…"
            aria-label="Rechercher"
            className="flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-muted"
          />
          {q && (
            <button aria-label="Effacer" onClick={() => sansPage(setQ)('')}>
              <X size={14} />
            </button>
          )}
        </label>
        <Select
          label="Risque"
          value={risque}
          onChange={sansPage(setRisque)}
          options={[
            ['all', 'Tous les risques'],
            ['eleve', 'Risque élevé'],
            ['moyen', 'Risque moyen'],
            ['faible', 'Risque faible'],
          ]}
        />
        <Select
          label="Tri"
          value={tri}
          onChange={sansPage(setTri)}
          options={[
            ['recentes', 'Plus récentes'],
            ['anciennes', 'Plus anciennes'],
            ['montant', 'Montant le plus élevé'],
          ]}
        />
        <div className="flex-1" />
        {!preset && (
          <div role="group" className="flex gap-1 rounded-[10px] border border-line bg-surface p-1">
            <button
              onClick={() => setView('list')}
              className={cx(
                'flex h-8 items-center gap-1.5 rounded-[7px] px-3 text-[12.5px] font-semibold',
                view === 'list' ? 'bg-brandsoft text-brandink' : 'text-muted',
              )}
            >
              <LayoutList size={14} />
              Liste
            </button>
            <button
              onClick={() => setView('kanban')}
              className={cx(
                'flex h-8 items-center gap-1.5 rounded-[7px] px-3 text-[12.5px] font-semibold',
                view === 'kanban' ? 'bg-brandsoft text-brandink' : 'text-muted',
              )}
            >
              <Columns3 size={14} />
              Kanban
            </button>
          </div>
        )}
      </div>

      {gerer && selected.length > 0 && (
        <div className="sticky top-0 z-20 flex flex-wrap items-center gap-2 rounded-2xl border border-brand bg-surface p-2.5 shadow-card">
          <span className="px-2 text-[13px] font-semibold">{selected.length} sélectionnée(s)</span>
          <Button size="sm" variant="primary" onClick={() => void bulk('confirmee')}>
            <Check size={14} />
            Confirmer
          </Button>
          <Button size="sm" onClick={() => void bulk('envoyee')}>
            <Send size={14} />
            Envoyer à la 3PL
          </Button>
          <Button size="sm" onClick={() => void bulk('livree')}>
            <Check size={14} />
            Livrée
          </Button>
          <Select
            label="Changer le statut"
            value=""
            onChange={(v) => {
              if (v) void bulk(v as Statut)
            }}
            options={[
              ['', 'Autre statut…'],
              ...STATUTS_ORDRE.map((k) => [k, STATUTS[k].label] as [string, string]),
            ]}
            className="h-8 text-xs"
          />
          <Button size="sm" variant="danger" onClick={() => void bulk('annulee')}>
            <Archive size={14} />
            Annuler
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSel({})}>
            Désélectionner
          </Button>
        </div>
      )}

      {!l && !liste.erreur && <Chargement />}
      {l && !kanban && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <div className="min-w-[980px]">
              <div
                className="grid items-center gap-3 border-b border-line bg-surface2 px-4 py-2.5"
                style={{ gridTemplateColumns: COLS }}
              >
                <input
                  type="checkbox"
                  aria-label="Tout sélectionner"
                  checked={allPageSel}
                  disabled={!gerer}
                  onChange={(e) => {
                    const n = { ...sel }
                    rows.forEach((o) => (n[o.id] = e.target.checked))
                    setSel(n)
                  }}
                  className="h-4 w-4 accent-[#1D5FD6]"
                />
                {['Client', 'Commande', 'Produit', 'Pays', 'Montant', 'Risque', 'Statut'].map(
                  (h) => (
                    <span key={h} className="th">
                      {h}
                    </span>
                  ),
                )}
              </div>
              {rows.map((o) => (
                <div
                  key={o.id}
                  onClick={() => setOpen(o.id)}
                  className={cx(
                    'grid cursor-pointer items-center gap-3 border-b border-line px-4 py-3 text-[13px] hover:bg-surface2',
                    open === o.id && 'bg-brandsoft',
                    sel[o.id] && 'bg-brandsoft/60',
                  )}
                  style={{ gridTemplateColumns: COLS }}
                >
                  <input
                    type="checkbox"
                    aria-label={`Sélectionner ${numeroCommande(o)}`}
                    checked={!!sel[o.id]}
                    disabled={!gerer}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setSel({ ...sel, [o.id]: e.target.checked })}
                    className="h-4 w-4 accent-[#1D5FD6]"
                  />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="font-semibold">{o.client ?? 'Sans nom'}</span>
                    <span className="truncate text-xs text-muted">
                      {o.telephone ?? 'Numéro invalide'}
                      {o.ville ? ` · ${o.ville}` : ''}
                    </span>
                  </span>
                  <span className="flex flex-col gap-0.5">
                    <span className="font-medium">{numeroCommande(o)}</span>
                    <span className="text-xs text-muted">
                      {ago(Date.parse(o.recue_le))}
                      {o.en_test ? ' · test' : ''}
                    </span>
                  </span>
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate">{o.produit}</span>
                    <span className="text-xs text-muted">
                      {o.boutique} · ×{o.unites}
                    </span>
                  </span>
                  {o.pays ? <CountryTag c={o.pays} /> : <span className="text-muted">—</span>}
                  <b className="font-semibold">{francs(o.montant)}</b>
                  {o.risque === null ? (
                    <span className="text-muted">—</span>
                  ) : (
                    <Risk v={o.risque} />
                  )}
                  <span className="flex flex-col items-start gap-1">
                    <StatusBadge s={o.statut} />
                    <span className="max-w-full truncate text-[11.5px] text-muted">
                      {o.motif ? (MOTIFS[o.motif] ?? o.motif) : ''}
                    </span>
                  </span>
                </div>
              ))}
              {rows.length === 0 && <Empty text="Aucune commande ne correspond à ces filtres." />}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[13px] text-muted">
            <span>
              {l.total} commande(s) · page {page + 1} /{' '}
              {Math.max(1, Math.ceil(l.total / l.par_page))}
            </span>
            <div className="flex gap-2">
              <Button size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>
                Précédent
              </Button>
              <Button
                size="sm"
                disabled={(page + 1) * l.par_page >= l.total}
                onClick={() => setPage(page + 1)}
              >
                Suivant
              </Button>
            </div>
          </div>
        </Card>
      )}
      {l && kanban && (
        <>
          <p className="text-xs text-muted">
            {gerer
              ? 'Glisse une carte d’un arrêt à l’autre pour changer son statut.'
              : 'Une colonne par arrêt du trajet.'}
          </p>
          <div className="overflow-x-auto pb-2">
            <div className="flex min-w-max items-start gap-3">
              {ETAPES.map((g) => {
                const items = rows.filter((o) => l.etapes[g.k].includes(o.statut))
                return (
                  <div
                    key={g.k}
                    onDragOver={(e) => {
                      if (!gerer) return
                      e.preventDefault()
                      setDragOver(g.k)
                    }}
                    onDragLeave={() => setDragOver(null)}
                    onDrop={(e) => {
                      const id = e.dataTransfer.getData('text/plain')
                      setDragOver(null)
                      if (id) void deposer(id, g.k)
                    }}
                    className={cx(
                      'flex w-[270px] flex-col gap-2 rounded-2xl border bg-surface2 p-2.5 transition',
                      dragOver === g.k ? 'border-brand ring-2 ring-brand/30' : 'border-line',
                    )}
                  >
                    <div className="flex items-center gap-2 px-1 pb-1 pt-1">
                      <g.i size={15} className={g.k === 'perdues' ? 'text-neg' : 'text-muted'} />
                      <span className="flex-1 text-[13px] font-semibold">{g.l}</span>
                      <span className="text-xs text-muted">{items.length}</span>
                    </div>
                    <div className="flex max-h-[68vh] flex-col gap-2 overflow-y-auto">
                      {items.slice(0, 40).map((o) => (
                        <button
                          key={o.id}
                          draggable={gerer}
                          onDragStart={(e) => e.dataTransfer.setData('text/plain', o.id)}
                          onClick={() => setOpen(o.id)}
                          className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-3 text-left shadow-card hover:border-brand"
                        >
                          <span className="flex justify-between text-xs text-muted">
                            <b className="text-ink">{numeroCommande(o)}</b>
                            {ago(Date.parse(o.recue_le))}
                          </span>
                          <span className="text-[13px] font-semibold">
                            {o.client ?? 'Sans nom'}
                          </span>
                          <span className="text-xs text-muted">
                            {o.produit}
                            {o.ville ? ` · ${o.ville}` : ''}
                          </span>
                          <span className="flex items-center justify-between">
                            <StatusBadge s={o.statut} />
                            <b className="text-[13px]">{francs(o.montant)}</b>
                          </span>
                        </button>
                      ))}
                      {items.length > 40 && (
                        <span className="px-1 text-xs text-muted">
                          + {items.length - 40} autres
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </>
      )}

      <Drawer
        open={!!openO}
        onClose={() => setOpen(null)}
        title={
          openO && (
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex flex-col">
                <span className="text-base font-bold">{numeroCommande(openO)}</span>
                <span className="text-xs text-muted">
                  {openO.boutique} · reçue {ago(Date.parse(openO.recue_le))}
                </span>
              </div>
              <StatusBadge s={openO.statut} />
              <Link
                to={`/commandes/${encodeURIComponent(openO.id)}`}
                className="ml-auto inline-flex items-center gap-1 text-[13px] font-medium text-brandink hover:underline"
              >
                <ExternalLink size={14} />
                Fiche complète
              </Link>
            </div>
          )
        }
      >
        {openO && (
          <div className="flex flex-col gap-4 p-5">
            <OrderFacts o={openO} />
            <OrderActions o={openO} compact onFait={recharger} />
            <div className="overflow-hidden rounded-2xl border border-line">
              <div className="border-b border-line px-4 py-2.5 text-[13px] font-semibold">
                Conversation WhatsApp
              </div>
              <p className="px-4 py-6 text-center text-[13px] text-muted">
                Pas encore de messages : la conversation WhatsApp arrive avec l’agent.
              </p>
            </div>
          </div>
        )}
      </Drawer>

      {creating && (
        <NouvelleCommande
          onClose={() => setCreating(false)}
          onCreee={(id) => {
            setCreating(false)
            recharger()
            setOpen(id)
          }}
        />
      )}
      {motifPour && (
        <ChoixMotif
          statut={motifPour.statut}
          onClose={() => setMotifPour(null)}
          onValider={(m) => {
            const { ids, statut } = motifPour
            setMotifPour(null)
            void changer(ids, statut, m).then((ok) => ok && apres())
          }}
        />
      )}
      {choixEtape && l && (
        <ChoixStatut
          statuts={l.etapes[choixEtape.etape]}
          titre={ETAPES.find((e) => e.k === choixEtape.etape)?.l ?? ''}
          onClose={() => setChoixEtape(null)}
          onChoisir={(s) => {
            const id = choixEtape.id
            setChoixEtape(null)
            if (MOTIF_OBLIGATOIRE.includes(s)) setMotifPour({ ids: [id], statut: s })
            else void changer([id], s).then((ok) => ok && recharger())
          }}
        />
      )}
    </>
  )
}

// Kanban : un arrêt regroupe plusieurs statuts ; on choisit lequel au dépôt de la carte.
function ChoixStatut({
  statuts,
  titre,
  onClose,
  onChoisir,
}: {
  statuts: Statut[]
  titre: string
  onClose: () => void
  onChoisir: (s: Statut) => void
}) {
  return (
    <Modal open onClose={onClose} title={`Vers « ${titre} » : quel statut ?`}>
      <div className="flex flex-col gap-2">
        {statuts.map((s) => (
          <button
            key={s}
            onClick={() => onChoisir(s)}
            className="flex items-center gap-2 rounded-xl border border-line px-3 py-2.5 text-left text-[13px] hover:border-brand hover:bg-surface2"
          >
            <span className={cx('h-2.5 w-2.5 rounded-full', STATUTS[s].dot)} />
            {STATUTS[s].label}
          </button>
        ))}
      </div>
    </Modal>
  )
}

type Boutique = { id: string; nom: string; marches: string[] }
type Produit = { id: string; nom: string; prix_vente: number | null; phase: string }

function NouvelleCommande({
  onClose,
  onCreee,
}: {
  onClose: () => void
  onCreee: (id: string) => void
}) {
  const toast = useToast()
  const boutiques = useDonnees<Boutique[]>('/config/boutiques')
  const [boutique, setBoutique] = useState('')
  const bId = boutique || boutiques.donnees?.[0]?.id || ''
  const produits = useDonnees<Produit[]>(bId ? '/produits' : null, { boutique_id: bId })
  const [produit, setProduit] = useState('')
  const pId = produit || produits.donnees?.[0]?.id || ''
  const prix = produits.donnees?.find((p) => p.id === pId)?.prix_vente
  const [v, setV] = useState({ nom: '', telephone: '', adresse: '', ville: '', unites: '1' })
  const [montant, setMontant] = useState<string | null>(null)
  const { envoyer, enCours, erreur } = useEnvoi()
  const montantAffiche = montant ?? (prix ? String(prix) : '')
  const go = async () => {
    const r = await envoyer<{ id: string }>('/commandes', {
      methode: 'POST',
      corps: {
        boutique_id: bId,
        produit_id: pId,
        telephone: v.telephone,
        nom: v.nom || null,
        adresse: v.adresse || null,
        ville: v.ville || null,
        unites: Math.max(1, parseInt(v.unites, 10) || 1),
        montant: parseInt(montantAffiche.replace(/\D/g, ''), 10) || 0,
      },
    })
    if (r) {
      toast('Commande créée')
      onCreee(r.id)
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Nouvelle commande manuelle"
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button
            variant="primary"
            disabled={enCours || !bId || !pId || !v.telephone.trim() || !montantAffiche}
            onClick={() => void go()}
          >
            Créer la commande
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3 text-[13px]">
        <label className="flex flex-col gap-1.5">
          Boutique
          <Select
            label="Boutique"
            value={bId}
            onChange={(x) => {
              setBoutique(x)
              setProduit('')
              setMontant(null)
            }}
            options={(boutiques.donnees ?? []).map((b) => [b.id, b.nom])}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          Produit
          <Select
            label="Produit"
            value={pId}
            onChange={(x) => {
              setProduit(x)
              setMontant(null)
            }}
            options={(produits.donnees ?? []).map((p) => [
              p.id,
              `${p.nom}${p.prix_vente ? ` · ${francs(p.prix_vente)}` : ''}`,
            ])}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          Nom du client
          <Input
            value={v.nom}
            onChange={(e) => setV({ ...v, nom: e.target.value })}
            placeholder="Aya Kouassi"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          Téléphone WhatsApp
          <Input
            value={v.telephone}
            onChange={(e) => setV({ ...v, telephone: e.target.value })}
            placeholder="+225 07 …"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          Adresse / quartier
          <Input
            value={v.adresse}
            onChange={(e) => setV({ ...v, adresse: e.target.value })}
            placeholder="Cocody, près de la pharmacie"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          Ville
          <Input
            value={v.ville}
            onChange={(e) => setV({ ...v, ville: e.target.value })}
            placeholder="Abidjan"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          Unités
          <Input
            inputMode="numeric"
            value={v.unites}
            onChange={(e) => setV({ ...v, unites: e.target.value.replace(/\D/g, '') })}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          Montant encaissé (F)
          <Input
            inputMode="numeric"
            className="tnum text-right"
            value={montantAffiche}
            onChange={(e) => setMontant(e.target.value.replace(/\D/g, ''))}
          />
        </label>
        {produits.donnees?.length === 0 && (
          <p className="col-span-2 text-warn">Cette boutique n’a encore aucun produit.</p>
        )}
        <div className="col-span-2">
          <MessageErreur texte={erreur} />
        </div>
      </div>
    </Modal>
  )
}
