// Fiche commande (J07), portage de prototype/source/src/pages/OrderDetail.tsx : détails, actions,
// historique des statuts (qui, quand, motif), notes internes, conversation (vide tant que
// l'agent WhatsApp n'est pas branché) et autres commandes du même numéro.
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Bot, StickyNote, UserRound } from 'lucide-react'
import {
  Button,
  Card,
  CardHead,
  Etiquette,
  PageHeader,
  StatusBadge,
  ago,
  cx,
  dhm,
} from '../components/ui'
import {
  OrderActions,
  OrderFacts,
  numeroCommande,
  type FicheCommande as Fiche,
} from '../components/commande'
import { Chargement, MessageErreur, francs, useDonnees, useEnvoi } from '../lib/donnees'
import { useSession } from '../lib/session'
import { MOTIFS, STATUTS, type Statut } from '../lib/statuts'
import { useToast } from '../lib/toast'

type Detail = Fiche & {
  historique: {
    id: string
    ancien: Statut | null
    nouveau: Statut
    motif: string | null
    par: 'humain' | 'agent' | 'livreur' | 'import'
    cree_le: string
    membre: string | null
  }[]
  notes: { id: string; texte: string; cree_le: string; auteur: string | null }[]
  autres_commandes: {
    id: string
    numero: string | null
    statut: Statut
    montant: number
    produit: string
  }[]
}

const PAR: Record<Detail['historique'][number]['par'], string> = {
  humain: 'Équipe',
  agent: 'Agent IA',
  livreur: 'Livreur',
  import: 'Système',
}

export default function FicheCommande() {
  const { id = '' } = useParams()
  const { peut } = useSession()
  const gerer = peut('commandes.gerer')
  const toast = useToast()
  const fiche = useDonnees<Detail>(`/commandes/${encodeURIComponent(id)}`)
  const { envoyer, enCours, erreur } = useEnvoi()
  const [note, setNote] = useState('')
  const o = fiche.donnees
  if (fiche.erreur)
    return (
      <>
        <Link to="/commandes" className="text-[13px] text-brandink">
          ← Commandes
        </Link>
        <MessageErreur texte={fiche.erreur} />
      </>
    )
  if (!o)
    return (
      <>
        <PageHeader title="Fiche commande" />
        <Chargement />
      </>
    )
  const ajouterNote = async () => {
    if (!note.trim()) return
    if (await envoyer(`/commandes/${o.id}/notes`, { methode: 'POST', corps: { texte: note } })) {
      setNote('')
      fiche.recharger()
    }
  }
  const reprise = async () => {
    const ok = await envoyer(`/commandes/${o.id}`, {
      methode: 'PATCH',
      corps: { reprise_en_main: !o.reprise_en_main },
    })
    if (ok) {
      toast(o.reprise_en_main ? 'Conversation rendue à l’agent' : 'Tu as repris la main')
      fiche.recharger()
    }
  }
  const evenement = (h: Detail['historique'][number]) =>
    h.ancien === null
      ? o.origine === 'manuelle'
        ? 'Commande saisie à la main'
        : `Commande reçue · Shopify (${o.boutique})`
      : `Statut → ${STATUTS[h.nouveau].label}${h.motif ? ` · ${MOTIFS[h.motif] ?? h.motif}` : ''}`
  return (
    <>
      <Link
        to="/commandes"
        className="inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-ink"
      >
        <ArrowLeft size={15} />
        Commandes
      </Link>
      <PageHeader
        title={`Commande ${numeroCommande(o)}`}
        sub={`${o.boutique} · reçue ${ago(Date.parse(o.recue_le))} (${dhm(Date.parse(o.recue_le))})`}
        right={
          <>
            {o.en_test && (
              <Etiquette className="bg-gold/25 text-goldink dark:text-gold">
                Produit en test · hors chiffres
              </Etiquette>
            )}
            <StatusBadge s={o.statut} className="text-[13px]" />
            {gerer && (
              <Button
                onClick={() => void reprise()}
                disabled={enCours}
                className={cx(o.reprise_en_main && 'border-accent text-accent')}
              >
                {o.reprise_en_main ? (
                  <>
                    <Bot size={15} />
                    Rendre la main à l’agent
                  </>
                ) : (
                  <>
                    <UserRound size={15} />
                    Reprendre la main
                  </>
                )}
              </Button>
            )}
          </>
        }
      />
      <MessageErreur texte={erreur} />
      <div className="grid items-start gap-4 [grid-template-columns:repeat(auto-fit,minmax(420px,1fr))]">
        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-4 p-5">
            <CardHead title="Détails" />
            <OrderFacts o={o} />
          </Card>
          {gerer && (
            <Card className="flex flex-col gap-3 p-5">
              <CardHead title="Actions" sub="Chaque action est tracée dans l’historique" />
              <OrderActions o={o} onFait={fiche.recharger} />
            </Card>
          )}
          <Card className="flex flex-col gap-3 p-5">
            <CardHead title="Historique" />
            <div className="flex flex-col">
              {o.historique.map((h) => (
                <div key={h.id} className="flex gap-3">
                  <div className="flex flex-col items-center">
                    <span className="mt-1 h-2.5 w-2.5 rounded-full bg-brand" />
                    <span className="min-h-[22px] w-0.5 flex-1 bg-line" />
                  </div>
                  <div className="flex flex-col gap-0.5 pb-3.5">
                    <span className="text-[13px]">{evenement(h)}</span>
                    <span className="text-[11.5px] text-muted">
                      {dhm(Date.parse(h.cree_le))} · {h.membre ?? PAR[h.par]}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </Card>
          <Card className="flex flex-col gap-3 p-5">
            <CardHead
              title="Notes internes"
              sub="Visibles par l’équipe, jamais envoyées au client"
            />
            {o.notes.map((n) => (
              <div key={n.id} className="rounded-xl bg-surface2 px-3 py-2 text-[13px]">
                <p>{n.texte}</p>
                <span className="text-[11.5px] text-muted">
                  {n.auteur ?? 'Ancien membre'} · {ago(Date.parse(n.cree_le))}
                </span>
              </div>
            ))}
            {o.notes.length === 0 && (
              <p className="text-[13px] text-muted">Aucune note pour l’instant.</p>
            )}
            {gerer && (
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  void ajouterNote()
                }}
              >
                <input
                  value={note}
                  maxLength={2000}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Ex. : client préfère être appelé après 17 h"
                  aria-label="Nouvelle note"
                  className="h-10 flex-1 rounded-[10px] border border-line bg-surface px-3 text-[13px] outline-none focus:border-brand"
                />
                <Button type="submit" disabled={enCours || !note.trim()}>
                  <StickyNote size={15} />
                  Ajouter
                </Button>
              </form>
            )}
          </Card>
        </div>
        <div className="flex flex-col gap-4">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
              <h3 className="text-[15px] font-semibold">Conversation WhatsApp</h3>
              <span className="text-xs text-muted">{o.telephone ?? ''}</span>
            </div>
            <p className="px-5 py-10 text-center text-[13px] text-muted">
              Pas encore de messages : la conversation WhatsApp arrive avec l’agent.
            </p>
          </Card>
          <Card className="flex flex-col gap-3 p-5">
            <CardHead
              title="Historique du client"
              sub="Commandes passées avec ce numéro, toutes boutiques"
            />
            {o.autres_commandes.length === 0 ? (
              <p className="text-[13px] text-muted">Première commande avec ce numéro.</p>
            ) : (
              o.autres_commandes.map((h) => (
                <Link
                  key={h.id}
                  to={`/commandes/${encodeURIComponent(h.id)}`}
                  className="flex items-center justify-between rounded-xl bg-surface2 px-3 py-2 text-[13px] hover:ring-1 hover:ring-brand"
                >
                  <span>
                    {h.numero ?? '—'} · {h.produit}
                  </span>
                  <span className="flex items-center gap-2">
                    {francs(h.montant)}
                    <StatusBadge s={h.statut} />
                  </span>
                </Link>
              ))
            )}
          </Card>
        </div>
      </div>
    </>
  )
}
