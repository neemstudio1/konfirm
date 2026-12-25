// /auth/retour : Google ou l'e-mail de confirmation renvoient ici. Supabase échange le code
// contre une session (flux PKCE), puis on va à l'accueil, à l'invitation en attente, ou à la
// création de l'organisation (le garde s'en charge).
import { Link, Navigate } from 'react-router-dom'
import { useSession } from '../../lib/session'
import { CadreAuth, prendreApres } from './Cadre'

export default function Retour() {
  const { session, pret } = useSession()
  const params = new URLSearchParams(window.location.search)
  const echec = params.get('error_description') ?? params.get('error')
  if (session) return <Navigate to={prendreApres()} replace />
  if (echec || pret)
    return (
      <CadreAuth titre="Connexion impossible">
        <p className="text-[13.5px]">
          {echec
            ? 'Le lien a expiré ou la connexion a été annulée.'
            : 'La connexion n’a pas abouti.'}{' '}
          Réessaie depuis l’écran de connexion.
        </p>
        <Link to="/connexion" className="text-[13px] font-semibold text-brandink hover:underline">
          Retour à la connexion
        </Link>
      </CadreAuth>
    )
  return (
    <CadreAuth titre="Connexion en cours…">
      <p className="text-[13.5px] text-muted">Un instant.</p>
    </CadreAuth>
  )
}
