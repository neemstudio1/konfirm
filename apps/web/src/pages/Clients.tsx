// Clients (J06, portage de pages/Customers.tsx) : un client = un numéro de téléphone, toutes
// boutiques confondues. Le score est calculé par l'API (packages/chiffres) ; la liste noire est
// partagée dans toute l'organisation.
import { useState } from 'react'
import { Ban, Search, ShieldCheck } from 'lucide-react'
import {
  Button,
  Card,
  Drawer,
  Empty,
  Input,
  PageHeader,
  Row,
  StatusBadge,
  Table,
  cx,
  initials,
} from '../components/ui'
import { Chargement, MessageErreur, francs, useDonnees, useEnvoi } from '../lib/donnees'
import { useSession } from '../lib/session'
import type { Statut } from '../lib/statuts'

type Segment = 'fidele' | 'a_surveiller' | 'bloque'

type Client = {
  cle: string
  telephone: string | null
  nom: string | null
  boutiques: string[]
  commandes: number
  livrees: number
  refusees: number
  pas_commande: number
  encaisse: number
  derniere: string | null
  score: number | null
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

const SEGMENTS: Record<Segment, { label: string; cls: string }> = {
  fidele: { label: 'Fidèle', cls: 'text-pos' },
  a_surveiller: { label: 'À surveiller', cls: 'text-warn' },
  bloque: { label: 'Bloqué', cls: 'text-neg' },
}
const FILTRES: [Segment | 'tous', string][] = [
  ['tous', 'Tous'],
  ['fidele', 'Fidèles'],
  ['a_surveiller', 'À surveiller'],
  ['bloque', 'Bloqués'],
]

const date = (d: string | null) => (d ? new Date(d).toLocaleDateString('fr-FR') : '—')

function Score({ v }: { v: number | null }) {
  if (v === null) return <span className="text-muted">—</span>
  return (
    <b className={cx('tnum', v >= 70 ? 'text-pos' : v >= 40 ? 'text-warn' : 'text-neg')}>{v} %</b>
  )
}

const COLS = '1.6fr 1.2fr 1.1fr .5fr .6fr 1fr .7fr 1fr'

export default function Clients() {
  const [recherche, setRecherche] = useState('')
  const [segment, setSegment] = useState<Segment | 'tous'>('tous')
  const [ouvert, setOuvert] = useState<string | null>(null)
  const params: Record<string, string> = {}
  if (recherche.trim()) params.recherche = recherche.trim()
  if (segment !== 'tous') params.segment = segment
  const clients = useDonnees<Client[]>('/clients', params)
  return (
    <>
      <PageHeader
        title="Clients"
        sub="Un client = un numéro de téléphone, toutes boutiques confondues. Le score dit quelle part de ses commandes a été livrée ; un numéro bloqué l’est pour toute ton équipe."
      />
      <div className="flex flex-wrap items-center gap-2.5">
        <label className="flex h-10 min-w-[240px] items-center gap-2 rounded-[10px] border border-line bg-surface px-3 text-muted">
          <Search size={15} />
          <input
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            placeholder="Nom ou numéro…"
            aria-label="Chercher un client"
            className="flex-1 bg-transparent text-[13px] text-ink outline-none"
          />
        </label>
        <div role="group" aria-label="Segment" className="flex flex-wrap gap-2">
          {FILTRES.map(([k, l]) => (
            <button
              key={k}
              type="button"
              className="ktag"
              data-on={segment === k}
              aria-pressed={segment === k}
              onClick={() => setSegment(k)}
            >
              {l}
            </button>
          ))}
        </div>
        {clients.donnees && (
          <span className="text-[13px] text-muted">{clients.donnees.length} clients</span>
        )}
      </div>
      <MessageErreur texte={clients.erreur} />
      {!clients.donnees && !clients.erreur && <Chargement />}
      {clients.donnees && (
        <Card className="overflow-hidden">
          {clients.donnees.length === 0 ? (
            <Empty text="Aucun client pour l’instant : ils apparaissent avec les commandes reçues de Shopify." />
          ) : (
            <Table
              cols={COLS}
              min={960}
              head={['Client', 'Téléphone', 'Boutiques', 'Cmd', 'Livrées', 'Encaissé', 'Score', '']}
            >
              {clients.donnees.map((c) => (
                <Row key={c.cle} cols={COLS} onClick={() => setOuvert(c.cle)}>
                  <span className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brandsoft text-[11px] font-bold text-brandink">
                      {initials(c.nom || '?')}
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <b className="truncate">{c.nom || 'Sans nom'}</b>
                      <span className="text-xs text-muted">Dernière : {date(c.derniere)}</span>
                    </span>
                  </span>
                  <span className={cx(!c.telephone && 'text-neg')}>
                    {c.telephone ?? 'Numéro invalide'}
                  </span>
                  <span className="truncate text-muted">{c.boutiques.join(', ')}</span>
                  <span className="tnum">{c.commandes}</span>
                  <span className="tnum">{c.livrees}</span>
                  <span className="tnum">{francs(c.encaisse)}</span>
                  <Score v={c.score} />
                  <span className="flex flex-wrap gap-x-2 text-[12px] font-semibold">
                    {c.segments.map((s) => (
                      <span key={s} className={SEGMENTS[s].cls}>
                        {SEGMENTS[s].label}
                      </span>
                    ))}
                  </span>
                </Row>
              ))}
            </Table>
          )}
        </Card>
      )}
      {ouvert && (
        <FicheClient cle={ouvert} onClose={() => setOuvert(null)} onChange={clients.recharger} />
      )}
    </>
  )
}

function FicheClient({
  cle,
  onClose,
  onChange,
}: {
  cle: string
  onClose: () => void
  onChange: () => void
}) {
  const { peut } = useSession()
  const fiche = useDonnees<Fiche>(`/clients/${encodeURIComponent(cle)}`)
  const { envoyer, enCours, erreur } = useEnvoi()
  const [motif, setMotif] = useState('')
  const f = fiche.donnees
  const apres = () => {
    fiche.recharger()
    onChange()
  }
  const bloquer = async () => {
    if (!f?.telephone) return
    const ok = await envoyer('/liste-noire', {
      methode: 'POST',
      corps: { telephone: f.telephone, motif: motif.trim() || null },
    })
    if (ok) {
      setMotif('')
      apres()
    }
  }
  const debloquer = async () => {
    if (!f?.telephone) return
    const ok = await envoyer(`/liste-noire/${encodeURIComponent(f.telephone)}`, {
      methode: 'DELETE',
    })
    if (ok) apres()
  }
  return (
    <Drawer open onClose={onClose} title={<b>{f?.nom || 'Client'}</b>}>
      <div className="flex flex-col gap-4 p-5 text-[13px]">
        <MessageErreur texte={fiche.erreur} />
        {!f && !fiche.erreur && <Chargement />}
        {f && (
          <>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['Téléphone', f.telephone ?? 'Numéro invalide'],
                  ['Score', f.score === null ? '—' : `${f.score} %`],
                  ['Commandes', String(f.commandes)],
                  ['Livrées', String(f.livrees)],
                  ['Refusées', String(f.refusees)],
                  ['« Pas commandé »', String(f.pas_commande)],
                  ['Encaissé', francs(f.encaisse)],
                  ['Boutiques', f.boutiques.join(', ')],
                ] as const
              ).map(([a, b]) => (
                <div key={a} className="flex flex-col rounded-xl bg-surface2 px-3 py-2">
                  <span className="text-xs text-muted">{a}</span>
                  <b className="truncate">{b}</b>
                </div>
              ))}
            </div>
            {f.en_liste_noire ? (
              <div className="flex flex-col gap-2 rounded-xl border border-line p-3">
                <b className="text-neg">En liste noire pour toute l’organisation</b>
                <span className="text-muted">
                  Ses nouvelles commandes passent en « À traiter » et ne reçoivent aucun message
                  automatique.
                </span>
                {f.signalements.map((s, i) => (
                  <span key={i}>
                    {s.par} · {date(s.signale_le)}
                    {s.motif ? ` · ${s.motif}` : ''}
                  </span>
                ))}
              </div>
            ) : null}
            {peut('commandes.gerer') && f.telephone && (
              <div className="flex flex-col gap-2">
                <Input
                  value={motif}
                  maxLength={300}
                  onChange={(e) => setMotif(e.target.value)}
                  placeholder="Motif (facultatif) : n’a pas commandé, refus à la porte…"
                  aria-label="Motif"
                />
                <div className="flex flex-wrap gap-2">
                  <Button variant="danger" disabled={enCours} onClick={() => void bloquer()}>
                    <Ban size={13} />
                    {f.en_liste_noire ? 'Ajouter mon signalement' : 'Bloquer ce numéro'}
                  </Button>
                  {f.en_liste_noire && (
                    <Button disabled={enCours} onClick={() => void debloquer()}>
                      <ShieldCheck size={13} />
                      Débloquer
                    </Button>
                  )}
                </div>
                <MessageErreur texte={erreur} />
              </div>
            )}
            <div className="flex flex-col gap-1">
              <b>Historique ({f.historique.length})</b>
              {f.historique.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between gap-2 border-b border-line py-2"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">
                      {h.numero ?? '—'} · {h.produit}
                      {h.en_test ? ' · test' : ''}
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
