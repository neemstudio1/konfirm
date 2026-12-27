// Clients (J06), portage fidèle de prototype/source/src/pages/Customers.tsx : un client = un
// numéro de téléphone, toutes boutiques confondues. Le risque et les étiquettes sont calculés par
// l'API (packages/chiffres) ; la liste noire est partagée dans toute l'organisation.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Ban, Search, ShieldCheck } from 'lucide-react'
import {
  Button,
  Card,
  CountryTag,
  Drawer,
  Empty,
  PageHeader,
  Etiquette,
  Risk,
  Select,
  StatusBadge,
  ago,
  cx,
  initials,
} from '../components/ui'
import { Chargement, MessageErreur, francs, useDonnees, useEnvoi } from '../lib/donnees'
import { useSession } from '../lib/session'
import type { Statut } from '../lib/statuts'
import { useToast } from '../lib/toast'

type Segment = 'fidele' | 'a_surveiller' | 'bloque'

type Client = {
  cle: string
  telephone: string | null
  nom: string | null
  pays: string | null
  boutiques: string[]
  commandes: number
  livrees: number
  refusees: number
  pas_commande: number
  encaisse: number
  derniere: string | null
  derniere_id: string | null
  derniere_numero: string | null
  score: number | null
  risque: number | null
  segments: Segment[]
  en_liste_noire: boolean
}

type Fiche = Client & {
  historique: {
    id: string
    numero: string | null
    statut: Statut
    motif: string | null
    montant: number
    en_test: boolean
    recue_le: string
    boutique: string
    produit: string
  }[]
  signalements: { motif: string | null; signale_le: string; par: string }[]
}

const TAGS: Record<Segment, { label: string; cls: string }> = {
  fidele: { label: 'Fidèle', cls: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' },
  a_surveiller: {
    label: 'À surveiller',
    cls: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
  bloque: { label: 'Bloqué', cls: 'bg-red-500/10 text-red-700 dark:text-red-300' },
}

const COLS = '1.6fr 1.2fr .7fr .7fr .7fr 1fr 1fr 1.3fr 1fr'

export default function Clients() {
  const { peut } = useSession()
  const toast = useToast()
  const gerer = peut('commandes.gerer')
  const [q, setQ] = useState('')
  const [seg, setSeg] = useState('all')
  const [country, setCountry] = useState('all')
  const [ouvert, setOuvert] = useState<string | null>(null)
  const params: Record<string, string> = {}
  if (q.trim()) params.recherche = q.trim()
  if (seg !== 'all') params.segment = seg
  if (country !== 'all') params.pays = country
  const clients = useDonnees<Client[]>('/clients', params)
  const marches = useDonnees<{ code: string; nom: string }[]>('/config/marches')
  const { envoyer, enCours, erreur } = useEnvoi()
  const bloquer = async (c: Client, on: boolean) => {
    if (!c.telephone) return
    const ok = on
      ? await envoyer('/liste-noire', { methode: 'POST', corps: { telephone: c.telephone } })
      : await envoyer(`/liste-noire/${encodeURIComponent(c.telephone)}`, { methode: 'DELETE' })
    if (!ok) return
    toast(
      on ? 'Numéro bloqué : ses prochaines commandes iront en « À traiter »' : 'Client débloqué',
    )
    clients.recharger()
  }
  const shown = clients.donnees ?? []
  return (
    <>
      <PageHeader
        title="Clients"
        sub="Un client = un numéro de téléphone, toutes boutiques confondues. Le score sert à prioriser et à bloquer les faux clients."
      />
      <div className="flex flex-wrap items-center gap-2.5">
        <label className="flex h-10 min-w-[240px] items-center gap-2 rounded-[10px] border border-line bg-surface px-3 text-muted">
          <Search size={15} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Nom ou numéro…"
            aria-label="Chercher un client"
            className="flex-1 bg-transparent text-[13px] text-ink outline-none"
          />
        </label>
        <Select
          label="Segment"
          value={seg}
          onChange={setSeg}
          options={[
            ['all', 'Tous les clients'],
            ['fidele', 'Fidèles'],
            ['a_surveiller', 'À surveiller'],
            ['bloque', 'Bloqués'],
          ]}
        />
        <Select
          label="Pays"
          value={country}
          onChange={setCountry}
          options={[
            ['all', 'Tous les pays'],
            ...(marches.donnees ?? []).map((m) => [m.code, m.nom] as [string, string]),
          ]}
        />
        {clients.donnees && <span className="text-[13px] text-muted">{shown.length} clients</span>}
      </div>
      <MessageErreur texte={clients.erreur ?? erreur} />
      {!clients.donnees && !clients.erreur && <Chargement />}
      {clients.donnees && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <div className="min-w-[1000px]">
              <div
                className="grid gap-3 border-b border-line bg-surface2 px-5 py-2.5"
                style={{ gridTemplateColumns: COLS }}
              >
                {[
                  'Client',
                  'Téléphone',
                  'Pays',
                  'Cmd',
                  'Livrées',
                  'Encaissé',
                  'Risque',
                  'Tags',
                  '',
                ].map((h) => (
                  <span key={h} className="th">
                    {h}
                  </span>
                ))}
              </div>
              {shown.length === 0 && (
                <Empty text="Aucun client pour l’instant : ils apparaissent avec les commandes reçues de Shopify." />
              )}
              {shown.slice(0, 80).map((c) => (
                <div
                  key={c.cle}
                  className="grid items-center gap-3 border-b border-line px-5 py-2.5 text-[13px]"
                  style={{ gridTemplateColumns: COLS }}
                >
                  <span className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brandsoft text-[11px] font-bold text-brandink">
                      {initials(c.nom || '?')}
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <button
                        type="button"
                        onClick={() => setOuvert(c.cle)}
                        className="truncate text-left font-bold hover:text-brandink"
                      >
                        {c.nom || 'Sans nom'}
                      </button>
                      {c.derniere_id && c.derniere && (
                        <Link
                          to={`/commandes/${encodeURIComponent(c.derniere_id)}`}
                          className="text-xs text-muted hover:text-brandink"
                        >
                          Dernière : {c.derniere_numero ?? '—'} · {ago(Date.parse(c.derniere))}
                        </Link>
                      )}
                    </span>
                  </span>
                  <span className={cx(!c.telephone && 'text-neg')}>
                    {c.telephone ?? 'Numéro invalide'}
                  </span>
                  {c.pays ? <CountryTag c={c.pays} /> : <span className="text-muted">—</span>}
                  <span>{c.commandes}</span>
                  <span>{c.livrees}</span>
                  <span>{francs(c.encaisse)}</span>
                  {c.risque === null ? (
                    <span className="text-muted">—</span>
                  ) : (
                    <Risk v={c.risque} />
                  )}
                  <span className="flex flex-wrap gap-1">
                    {c.segments.map((t) => (
                      <Etiquette key={t} className={cx(TAGS[t].cls, 'px-2 py-0.5 text-[11px]')}>
                        {TAGS[t].label}
                      </Etiquette>
                    ))}
                  </span>
                  {gerer && c.telephone ? (
                    c.en_liste_noire ? (
                      <Button size="sm" disabled={enCours} onClick={() => void bloquer(c, false)}>
                        <ShieldCheck size={13} />
                        Débloquer
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={enCours}
                        onClick={() => void bloquer(c, true)}
                      >
                        <Ban size={13} />
                        Bloquer
                      </Button>
                    )
                  ) : (
                    <span />
                  )}
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}
      {ouvert && <FicheClient cle={ouvert} onClose={() => setOuvert(null)} />}
    </>
  )
}

// Historique par numéro (fiche J06) : toutes ses commandes, tous statuts, et qui l'a signalé.
// Ouvert en cliquant sur le nom ; le prototype n'a pas cet écran, il reprend ses briques.
function FicheClient({ cle, onClose }: { cle: string; onClose: () => void }) {
  const fiche = useDonnees<Fiche>(`/clients/${encodeURIComponent(cle)}`)
  const f = fiche.donnees
  const date = (d: string) => new Date(d).toLocaleDateString('fr-FR')
  return (
    <Drawer open onClose={onClose} title={<b>{f?.nom || 'Client'}</b>}>
      <div className="flex flex-col gap-4 p-5 text-[13px]">
        <MessageErreur texte={fiche.erreur} />
        {!f && !fiche.erreur && <Chargement />}
        {f && (
          <>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['Score', f.score === null ? '—' : `${f.score} %`],
                  ['Livrées', String(f.livrees)],
                  ['Refusées', String(f.refusees)],
                  ['« Pas commandé »', String(f.pas_commande)],
                  ['Commandes', String(f.commandes)],
                  ['Encaissé', francs(f.encaisse)],
                ] as const
              ).map(([a, b]) => (
                <div key={a} className="flex flex-col rounded-xl bg-surface2 px-3 py-2">
                  <span className="text-xs text-muted">{a}</span>
                  <b>{b}</b>
                </div>
              ))}
            </div>
            {f.en_liste_noire && (
              <div className="flex flex-col gap-1 rounded-xl border border-line p-3">
                <b className="text-neg">Bloqué pour toute l’organisation</b>
                {f.signalements.map((s, i) => (
                  <span key={i} className="text-muted">
                    {s.par} · {date(s.signale_le)}
                    {s.motif ? ` · ${s.motif}` : ''}
                  </span>
                ))}
              </div>
            )}
            <div className="flex flex-col">
              {f.historique.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between gap-2 border-b border-line py-2"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">
                      {h.numero ?? '—'} · {h.produit}
                    </span>
                    <span className="text-xs text-muted">
                      {h.boutique} · {date(h.recue_le)}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="tnum">{francs(h.montant)}</span>
                    <StatusBadge s={h.statut} />
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </Drawer>
  )
}
