// /invitation/:jeton : lien reçu par e-mail. Sans compte, on se connecte ou on s'inscrit
// (mot de passe ou Google) avec l'adresse invitée, puis on revient ici pour accepter.
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Button } from '../../components/ui'
import { MessageErreur, useEnvoi } from '../../lib/donnees'
import { useSession } from '../../lib/session'
import { BoutonGoogle, CadreAuth, Separateur, retenirApres } from './Cadre'
import { connexionGoogle } from './Connexion'

export default function Invitation() {
  const { jeton = '' } = useParams()
  const { session, supabase, choisir, recharger, deconnecter } = useSession()
  const naviguer = useNavigate()
  const { envoyer, enCours, erreur } = useEnvoi()
  const [erreurGoogle, setErreurGoogle] = useState<string | null>(null)

  if (!session) {
    retenirApres(`/invitation/${jeton}`)
    return (
      <CadreAuth
        titre="Tu es invité sur Konfirm"
        sous="Connecte-toi ou crée ton compte avec l’adresse qui a reçu l’invitation."
      >
        <BoutonGoogle onClick={() => void connexionGoogle(supabase, setErreurGoogle)} />
        <MessageErreur texte={erreurGoogle} />
        <Separateur />
        <div className="grid grid-cols-2 gap-2">
          <Link
            to="/connexion"
            className="flex h-10 items-center justify-center rounded-[10px] border border-line text-[13px] font-medium hover:bg-surface2"
          >
            J’ai un compte
          </Link>
          <Link
            to="/inscription"
            className="flex h-10 items-center justify-center rounded-[10px] bg-gold text-[13px] font-semibold text-goldink"
          >
            Créer mon compte
          </Link>
        </div>
      </CadreAuth>
    )
  }

  const accepter = async () => {
    const r = await envoyer<{ organisation_id: string }>('/invitations/accepter', {
      methode: 'POST',
      corps: { jeton },
    })
    if (!r) return
    await recharger()
    choisir(r.organisation_id)
    naviguer('/', { replace: true })
  }

  return (
    <CadreAuth
      titre="Rejoindre l’équipe"
      sous={`Tu es connecté avec ${session.user.email ?? 'ton compte'}.`}
    >
      <p className="text-[13.5px]">
        En acceptant, tu rejoins l’organisation qui t’a invité, avec le rôle choisi pour toi.
      </p>
      <MessageErreur texte={erreur} />
      <Button variant="primary" disabled={enCours} onClick={() => void accepter()}>
        Accepter l’invitation
      </Button>
      <button
        type="button"
        onClick={() => {
          retenirApres(`/invitation/${jeton}`)
          void deconnecter()
        }}
        className="text-left text-[13px] text-brandink hover:underline"
      >
        Ce n’est pas la bonne adresse ? Changer de compte
      </button>
    </CadreAuth>
  )
}
