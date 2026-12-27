// Briques d'une commande, portées de prototype/source/src/components/OrderParts.tsx : les faits
// (client, livraison, produit, risque, analyse de l'agent) et les actions de statut. Chaque action
// passe par l'API, qui trace le changement dans l'historique.
import { useState } from 'react'
import {
  CalendarClock,
  Check,
  MapPin,
  MessageCircle,
  PackageCheck,
  Phone,
  PhoneOff,
  Send,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react'
import { Button, CountryTag, Input, Modal, Risk, Select, cx } from './ui'
import { MessageErreur, francs, useEnvoi } from '../lib/donnees'
import { useSession } from '../lib/session'
import { MOTIFS, MOTIF_OBLIGATOIRE, STATUTS, STATUTS_ORDRE, type Statut } from '../lib/statuts'
import { useToast } from '../lib/toast'

export type LigneCommande = {
  id: string
  numero: string | null
  origine: 'shopify' | 'manuelle'
  statut: Statut
  motif: string | null
  montant: number
  unites: number
  en_test: boolean
  recue_le: string
  livree_le: string | null
  ville: string | null
  adresse: string | null
  reprise_en_main: boolean
  boutique_id: string
  boutique: string
  produit: string
  client: string | null
  telephone: string | null
  pays: string | null
  risque: number | null
  etiquettes: string[]
}

export type FicheCommande = LigneCommande & {
  marche?: { nom: string; fuseau: string } | null
}

// Numéro affiché : celui de Shopify, ou une référence courte pour une commande saisie à la main.
export const numeroCommande = (o: Pick<LigneCommande, 'id' | 'numero' | 'origine'>) =>
  o.numero ?? (o.origine === 'manuelle' ? `M-${o.id.slice(0, 6).toUpperCase()}` : '—')

// Changer le statut d'une ou plusieurs commandes ; renvoie vrai si l'API l'a accepté.
export function useChangerStatut() {
  const { envoyer, enCours, erreur } = useEnvoi()
  const toast = useToast()
  const changer = async (ids: string[], statut: Statut, motif?: string | null) => {
    const r = await envoyer<{ modifiees: number }>('/commandes/statut', {
      methode: 'POST',
      corps: { ids, statut, motif: motif ?? null },
    })
    if (r)
      toast(
        ids.length > 1
          ? `${r.modifiees} commande(s) → ${STATUTS[statut].label}`
          : `Statut → ${STATUTS[statut].label}`,
      )
    return !!r
  }
  return { changer, enCours, erreur }
}

// Choix du motif, demandé pour annuler, refuser ou classer injoignable.
export function ChoixMotif({
  statut,
  titre,
  motifs,
  onClose,
  onValider,
}: {
  statut: Statut
  titre?: string
  motifs?: string[]
  onClose: () => void
  onValider: (motif: string) => void
}) {
  const liste =
    motifs ??
    (statut === 'annulee'
      ? ['pas_commande', 'prix', 'change_avis', 'doublon', 'hors_zone', 'test_pas_interesse']
      : statut === 'refusee'
        ? ['refus_porte', 'absent', 'prix', 'change_avis']
        : ['pas_reponse', 'sans_whatsapp', 'numero_invalide'])
  const [motif, setMotif] = useState(liste[0] ?? '')
  return (
    <Modal
      open
      onClose={onClose}
      title={titre ?? `Passer en « ${STATUTS[statut].label} »`}
      footer={
        <>
          <Button onClick={onClose}>Retour</Button>
          <Button
            variant={statut === 'annulee' ? 'danger' : 'primary'}
            onClick={() => onValider(motif)}
          >
            Valider
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-[13px]">
        <p className="text-muted">Le motif alimente l’analyse des commandes perdues.</p>
        <Select
          label="Motif"
          value={motif}
          onChange={setMotif}
          options={liste.map((k) => [k, MOTIFS[k] ?? k])}
        />
      </div>
    </Modal>
  )
}

export function OrderActions({
  o,
  compact,
  onFait,
}: {
  o: LigneCommande
  compact?: boolean
  onFait: () => void
}) {
  const { peut } = useSession()
  const { changer, erreur } = useChangerStatut()
  const { envoyer } = useEnvoi()
  const [modal, setModal] = useState<null | 'report' | Statut>(null)
  const [date, setDate] = useState('')
  if (!peut('commandes.gerer')) return null
  const set = async (s: Statut, motif?: string) => {
    if (MOTIF_OBLIGATOIRE.includes(s) && !motif) {
      setModal(s)
      return
    }
    if (await changer([o.id], s, motif)) onFait()
  }
  const reporter = async () => {
    if (!(await changer([o.id], 'reportee'))) return
    if (date)
      await envoyer(`/commandes/${o.id}/notes`, {
        methode: 'POST',
        corps: { texte: `Livraison reportée au ${new Date(date).toLocaleDateString('fr-FR')}` },
      })
    setModal(null)
    onFait()
  }
  const items: [string, typeof Check, () => void, 'primary' | 'danger' | undefined][] = [
    ['Confirmer', Check, () => void set('confirmee'), 'primary'],
    ['Reporter', CalendarClock, () => setModal('report'), undefined],
    ['Envoyer 3PL', Send, () => void set('envoyee'), undefined],
    ['Injoignable', PhoneOff, () => void set('injoignable', 'pas_reponse'), undefined],
    ['Livrée et payée', PackageCheck, () => void set('livree'), undefined],
    ['Refusée / retour', Undo2, () => void set('refusee', 'refus_porte'), undefined],
    ['Annuler', X, () => setModal('annulee'), 'danger'],
  ]
  return (
    <>
      <div className={cx('grid gap-2', compact ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-3')}>
        {items.map(([l, I, f, v]) => (
          <Button key={l} variant={v ?? 'outline'} onClick={f}>
            <I size={15} />
            {l}
          </Button>
        ))}
        <Select
          label="Autre statut"
          value=""
          onChange={(v) => {
            if (v) void set(v as Statut)
          }}
          options={[
            ['', 'Autre statut…'],
            ...STATUTS_ORDRE.filter((k) => k !== o.statut).map(
              (k) => [k, STATUTS[k].label] as [string, string],
            ),
          ]}
        />
      </div>
      <MessageErreur texte={erreur} />
      {o.statut === 'livree' && (
        <p className="text-[12px] text-pos">
          Livrée : comptée dans le CA livré du jour de sa livraison.
        </p>
      )}
      {modal === 'report' && (
        <Modal
          open
          onClose={() => setModal(null)}
          title="Reporter la livraison"
          footer={
            <>
              <Button onClick={() => setModal(null)}>Annuler</Button>
              <Button variant="primary" onClick={() => void reporter()}>
                Reporter
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3 text-[13px]">
            <p className="text-muted">
              La date est notée dans la commande. Les rappels automatiques arrivent avec les
              relances WhatsApp.
            </p>
            <label className="flex flex-col gap-1.5">
              Nouvelle date
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
          </div>
        </Modal>
      )}
      {modal && modal !== 'report' && (
        <ChoixMotif
          statut={modal}
          titre={modal === 'annulee' ? 'Annuler la commande' : undefined}
          onClose={() => setModal(null)}
          onValider={(m) => {
            const s = modal
            setModal(null)
            void set(s, m)
          }}
        />
      )}
    </>
  )
}

export function OrderFacts({ o }: { o: FicheCommande }) {
  const tel = o.telephone ?? ''
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="flex flex-col gap-1 rounded-xl bg-surface2 px-3 py-2.5">
          <span className="text-xs font-medium text-muted">Client</span>
          <b className="text-[13.5px]">{o.client ?? 'Sans nom'}</b>
          <span className={cx('text-[12.5px]', tel ? 'text-muted' : 'text-neg')}>
            {tel || 'Numéro invalide'}
          </span>
          {tel && (
            <div className="mt-1 flex gap-1.5">
              <a
                href={`https://wa.me/${tel.replace(/\D/g, '')}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-full bg-brandsoft px-2 py-0.5 text-[11.5px] font-semibold text-brandink"
              >
                <MessageCircle size={12} />
                WhatsApp
              </a>
              <a
                href={`tel:${tel}`}
                className="inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-[11.5px] font-semibold"
              >
                <Phone size={12} />
                Appeler
              </a>
            </div>
          )}
        </div>
        <div className="flex flex-col gap-1 rounded-xl bg-surface2 px-3 py-2.5">
          <span className="text-xs font-medium text-muted">Livraison</span>
          <b className="text-[13.5px]">
            {[o.adresse, o.ville].filter(Boolean).join(', ') || 'Adresse non renseignée'}
          </b>
          <span className="flex items-center gap-2 text-[12.5px] text-muted">
            {o.pays ? (
              <>
                <CountryTag c={o.pays} />
                {o.marche ? `${o.marche.nom} · ${o.marche.fuseau}` : ''}
              </>
            ) : (
              'Pays inconnu : il viendra de l’agence choisie'
            )}
          </span>
          <span className="mt-1 inline-flex items-center gap-1 text-[11.5px] text-muted">
            <MapPin size={12} />
            Pas encore de position GPS
          </span>
        </div>
        <div className="flex flex-col gap-1 rounded-xl bg-surface2 px-3 py-2.5">
          <span className="text-xs font-medium text-muted">Produit · {o.boutique}</span>
          <b className="text-[13.5px]">
            {o.produit} × {o.unites}
          </b>
          <span className="text-[12.5px] text-muted">
            Total COD <b className="text-ink">{francs(o.montant)}</b>
            {o.origine === 'manuelle' ? ' · saisie à la main' : ''}
          </span>
        </div>
        <div className="flex flex-col gap-1 rounded-xl bg-surface2 px-3 py-2.5">
          <span className="text-xs font-medium text-muted">
            Risque du client{o.risque !== null ? ` · ${o.risque}/100` : ''}
          </span>
          {o.risque !== null ? (
            <Risk v={o.risque} />
          ) : (
            <span className="text-[12.5px] text-muted">—</span>
          )}
          <span className="text-[12.5px] text-muted">
            {o.risque === null
              ? 'Pas encore de commande livrée ou refusée'
              : o.risque >= 60
                ? 'Historique de refus ou de « pas commandé »'
                : o.risque >= 30
                  ? 'Quelques refus dans son historique'
                  : 'Profil fiable'}
          </span>
        </div>
      </div>
      <div className="flex flex-col gap-1.5 rounded-xl border border-line bg-brandsoft px-3.5 py-3">
        <span className="flex items-center gap-1.5 text-[11.5px] font-bold tracking-wide text-brandink">
          <Sparkles size={13} />
          ANALYSE DE L’AGENT
        </span>
        <span className="text-[13px]">
          <b>Intention :</b> —
        </span>
        <span className="text-[13px]">
          <b>Confiance :</b> —
          {o.motif && (
            <>
              {' '}
              · <b>Motif :</b> {MOTIFS[o.motif] ?? o.motif}
            </>
          )}
        </span>
        <span className="text-[13px] text-muted">
          L’agent IA de confirmation n’est pas encore branché : ce qu’il a compris s’affichera ici.
        </span>
      </div>
    </div>
  )
}
