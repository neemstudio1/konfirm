// Équipe (portage de prototype/source/src/pages/Team.tsx) : membres, rôles, invitations,
// journal des actions. Les droits sont vérifiés par l'API ; l'écran cache ce qui est interdit.
import { Plus, RotateCcw, X } from 'lucide-react'
import { useState } from 'react'
import {
  Avatar,
  Button,
  Card,
  CardHead,
  Empty,
  Input,
  Modal,
  PageHeader,
  Etiquette,
  Select,
  cx,
} from '../components/ui'
import { Chargement, MessageErreur, useDonnees, useEnvoi } from '../lib/donnees'
import { NOMS_ROLES, useSession, type Role } from '../lib/session'
import { useToast } from '../lib/toast'

type Membre = {
  id: string
  role: Role
  initiales: string | null
  actif: boolean
  utilisateur_id: string
  nom: string | null
  email: string
  photo_url: string | null
}
type InvitationEnAttente = { id: string; email: string; role: Role; expire_le: string }
type Ligne = {
  id: number
  action: string
  objet_type: string
  cree_le: string
  nom: string | null
  email: string | null
  acteur: string
}

const ROLES_INVITABLES: Role[] = [
  'administrateur',
  'media_buyer',
  'logistique',
  'confirmatrice',
  'livreur',
]

// Ce que chaque rôle peut faire, en mots simples (reflet de packages/db/droits.py).
const MATRICE: [string, Role[]][] = [
  [
    'Voir l’équipe',
    ['proprietaire', 'administrateur', 'media_buyer', 'logistique', 'confirmatrice'],
  ],
  ['Inviter, changer un rôle, retirer un membre', ['proprietaire', 'administrateur']],
  [
    'Voir la configuration (marchés, agences, boutiques)',
    ['proprietaire', 'administrateur', 'media_buyer', 'logistique', 'confirmatrice'],
  ],
  ['Modifier la configuration', ['proprietaire', 'administrateur']],
  ['Voir et gérer les comptes de trésorerie', ['proprietaire', 'administrateur']],
  ['Voir le journal des actions', ['proprietaire', 'administrateur']],
  ['Supprimer ou transférer l’organisation', ['proprietaire']],
]
const COLONNES: Role[] = [
  'proprietaire',
  'administrateur',
  'media_buyer',
  'logistique',
  'confirmatrice',
  'livreur',
]

const date = (s: string) =>
  new Date(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })

export default function Equipe() {
  const { peut, organisation } = useSession()
  const gerer = peut('equipe.gerer')
  const membres = useDonnees<Membre[]>('/equipe')
  const invitations = useDonnees<InvitationEnAttente[]>(gerer ? '/invitations' : null)
  const journal = useDonnees<Ligne[]>(peut('audit.voir') ? '/journal' : null)
  const { envoyer, erreur } = useEnvoi()
  const [ouvert, setOuvert] = useState(false)
  const toast = useToast()

  const changer = async (m: Membre, corps: { role?: Role; actif?: boolean }) => {
    if (await envoyer(`/equipe/${m.id}`, { methode: 'PATCH', corps })) {
      membres.recharger()
      journal.recharger()
    }
  }
  const surInvitation = async (i: InvitationEnAttente, action: 'renvoyer' | 'annuler') => {
    if (await envoyer(`/invitations/${i.id}/${action}`, { methode: 'POST' })) {
      toast(action === 'renvoyer' ? 'Invitation renvoyée' : 'Invitation annulée')
      invitations.recharger()
    }
  }

  return (
    <>
      <PageHeader
        title="Équipe"
        sub="Chacun voit ce dont il a besoin, selon son rôle. Un membre retiré garde sa trace dans le journal."
        right={
          gerer && (
            <Button variant="primary" onClick={() => setOuvert(true)}>
              <Plus size={15} />
              Inviter
            </Button>
          )
        }
      />
      <MessageErreur texte={erreur ?? membres.erreur} />
      <Card className="overflow-hidden">
        {!membres.donnees && !membres.erreur && <Chargement />}
        {membres.donnees?.map((m) => {
          const proprio = m.role === 'proprietaire'
          const modifiable = gerer && (!proprio || organisation?.role === 'proprietaire')
          return (
            <div
              key={m.id}
              className={cx(
                'flex flex-wrap items-center gap-3 border-b border-line px-5 py-3.5 text-[13px]',
                !m.actif && 'opacity-55',
              )}
            >
              {m.photo_url ? (
                <img src={m.photo_url} alt="" className="h-9 w-9 rounded-full object-cover" />
              ) : (
                <Avatar ini={m.initiales ?? m.email.slice(0, 2).toUpperCase()} />
              )}
              <div className="flex min-w-[200px] flex-1 flex-col">
                <b>{m.nom ?? m.email}</b>
                <span className="text-xs text-muted">{m.email}</span>
              </div>
              {modifiable ? (
                <Select
                  label={`Rôle de ${m.nom ?? m.email}`}
                  value={m.role}
                  onChange={(r) => void changer(m, { role: r as Role })}
                  options={(organisation?.role === 'proprietaire'
                    ? COLONNES
                    : COLONNES.slice(1)
                  ).map((r) => [r, NOMS_ROLES[r]])}
                />
              ) : (
                <Etiquette className="bg-surface2">{NOMS_ROLES[m.role]}</Etiquette>
              )}
              <span className="w-48 text-muted">Périmètre : toute l’organisation</span>
              <Etiquette
                className={
                  m.actif
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-500/10 text-muted'
                }
              >
                {m.actif ? 'Actif' : 'Retiré'}
              </Etiquette>
              {modifiable && (
                <Button
                  size="sm"
                  variant={m.actif ? 'danger' : 'outline'}
                  onClick={() => void changer(m, { actif: !m.actif })}
                >
                  {m.actif ? 'Retirer' : 'Réactiver'}
                </Button>
              )}
            </div>
          )
        })}
        {invitations.donnees?.map((i) => {
          const expiree = new Date(i.expire_le) < new Date()
          return (
            <div
              key={i.id}
              className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3.5 text-[13px]"
            >
              <Avatar ini={i.email.slice(0, 2).toUpperCase()} />
              <div className="flex min-w-[200px] flex-1 flex-col">
                <b>{i.email.split('@')[0]}</b>
                <span className="text-xs text-muted">{i.email}</span>
              </div>
              <Etiquette className="bg-surface2">{NOMS_ROLES[i.role]}</Etiquette>
              <span className="w-48 text-muted">
                {expiree ? 'Lien expiré' : `Lien valable jusqu’au ${date(i.expire_le)}`}
              </span>
              <Etiquette
                className={
                  expiree
                    ? 'bg-red-500/10 text-red-700 dark:text-red-300'
                    : 'bg-slate-500/10 text-muted'
                }
              >
                {expiree ? 'Invitation expirée' : 'Invitation envoyée'}
              </Etiquette>
              <Button size="sm" onClick={() => void surInvitation(i, 'renvoyer')}>
                <RotateCcw size={13} />
                Renvoyer
              </Button>
              {!expiree && (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Annuler l’invitation de ${i.email}`}
                  onClick={() => void surInvitation(i, 'annuler')}
                >
                  <X size={14} />
                </Button>
              )}
            </div>
          )
        })}
      </Card>

      <Card className="flex flex-col gap-3 p-5">
        <CardHead title="Permissions par rôle" />
        <div className="overflow-x-auto">
          <div className="min-w-[760px]">
            <div
              className="grid gap-3 border-b border-line py-2"
              style={{ gridTemplateColumns: '2.4fr repeat(6, 1fr)' }}
            >
              <span className="th">Permission</span>
              {COLONNES.map((r) => (
                <span key={r} className="th text-center">
                  {NOMS_ROLES[r]}
                </span>
              ))}
            </div>
            {MATRICE.map(([droit, roles]) => (
              <div
                key={droit}
                className="grid items-center gap-3 border-b border-line py-2.5 text-[13px]"
                style={{ gridTemplateColumns: '2.4fr repeat(6, 1fr)' }}
              >
                <span>{droit}</span>
                {COLONNES.map((r) => (
                  <span
                    key={r}
                    className={cx(
                      'text-center font-bold',
                      roles.includes(r) ? 'text-emerald-600 dark:text-emerald-300' : 'text-muted',
                    )}
                  >
                    {roles.includes(r) ? '✓' : '—'}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      </Card>

      {journal.donnees && (
        <Card className="flex flex-col gap-2 p-5">
          <CardHead
            title="Journal des actions"
            sub="Qui a fait quoi, et quand. Les 200 dernières actions."
          />
          {journal.donnees.length === 0 && <Empty text="Rien pour l’instant." />}
          {journal.donnees.map((l) => (
            <div
              key={l.id}
              className="grid grid-cols-[110px_1fr_1.4fr] gap-3 border-t border-line pt-2 text-[12.5px]"
            >
              <span className="text-muted">
                {new Date(l.cree_le).toLocaleString('fr-FR', {
                  dateStyle: 'short',
                  timeStyle: 'short',
                })}
              </span>
              <span>
                {l.nom ?? l.email ?? (l.acteur === 'humain' ? 'Ancien membre' : l.acteur)}
              </span>
              <span className="text-muted">
                {l.action} · {l.objet_type}
              </span>
            </div>
          ))}
        </Card>
      )}

      {ouvert && <Inviter onClose={() => setOuvert(false)} onFait={invitations.recharger} />}
    </>
  )
}

function Inviter({ onClose, onFait }: { onClose: () => void; onFait: () => void }) {
  const { envoyer, enCours, erreur } = useEnvoi()
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('confirmatrice')
  const [fait, setFait] = useState(false)
  const go = async () => {
    if (await envoyer('/invitations', { methode: 'POST', corps: { email: email.trim(), role } })) {
      setFait(true)
      onFait()
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Inviter un membre"
      footer={
        fait ? (
          <Button variant="primary" onClick={onClose}>
            Fermer
          </Button>
        ) : (
          <>
            <Button onClick={onClose}>Annuler</Button>
            <Button
              variant="primary"
              disabled={!email.includes('@') || enCours}
              onClick={() => void go()}
            >
              Envoyer l’invitation
            </Button>
          </>
        )
      }
    >
      {fait ? (
        <p className="text-[13.5px]">
          C’est parti : {email} a reçu un e-mail avec son lien. Il pourra accepter avec un mot de
          passe ou avec Google, en utilisant cette adresse.
        </p>
      ) : (
        <div className="flex flex-col gap-3 text-[13px]">
          <label className="flex flex-col gap-1.5">
            E-mail
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="prenom@exemple.com"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            Rôle
            <Select
              label="Rôle"
              value={role}
              onChange={(r) => setRole(r as Role)}
              options={ROLES_INVITABLES.map((r) => [r, NOMS_ROLES[r]])}
            />
          </label>
          <MessageErreur texte={erreur} />
        </div>
      )}
    </Modal>
  )
}
