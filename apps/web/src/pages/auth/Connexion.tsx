import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Button, Input } from '../../components/ui'
import { MessageErreur } from '../../lib/donnees'
import { useSession } from '../../lib/session'
import { adresse } from '../../lib/supabase'
import { BoutonGoogle, CadreAuth, Champ, Separateur, messageAuth, prendreApres } from './Cadre'

export async function connexionGoogle(
  supabase: ReturnType<typeof useSession>['supabase'],
  setErreur: (m: string) => void,
) {
  if (!supabase) return setErreur('Supabase n’est pas configuré.')
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: adresse('/auth/retour') },
  })
  if (error) setErreur(messageAuth(error.message))
}

export default function Connexion() {
  const { supabase, session } = useSession()
  const naviguer = useNavigate()
  const [email, setEmail] = useState('')
  const [motDePasse, setMotDePasse] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)
  const [enCours, setEnCours] = useState(false)

  if (session) return <Navigate to={prendreApres()} replace />

  const envoyer = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!supabase) return setErreur('Supabase n’est pas configuré.')
    setEnCours(true)
    setErreur(null)
    const { error } = await supabase.auth.signInWithPassword({ email, password: motDePasse })
    setEnCours(false)
    if (error) return setErreur(messageAuth(error.message))
    naviguer(prendreApres(), { replace: true })
  }

  return (
    <CadreAuth titre="Content de te revoir" sous="Connecte-toi pour retrouver ta journée.">
      <BoutonGoogle onClick={() => void connexionGoogle(supabase, setErreur)} />
      <Separateur />
      <form onSubmit={(e) => void envoyer(e)} className="flex flex-col gap-3">
        <Champ libelle="E-mail">
          <Input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Champ>
        <Champ libelle="Mot de passe">
          <Input
            type="password"
            autoComplete="current-password"
            required
            value={motDePasse}
            onChange={(e) => setMotDePasse(e.target.value)}
          />
        </Champ>
        <MessageErreur texte={erreur} />
        <Button variant="primary" type="submit" disabled={enCours}>
          Se connecter
        </Button>
      </form>
      <div className="flex flex-wrap justify-between gap-2 text-[13px]">
        <Link to="/mot-de-passe-oublie" className="text-brandink hover:underline">
          Mot de passe oublié ?
        </Link>
        <Link to="/inscription" className="font-semibold text-brandink hover:underline">
          Créer un compte
        </Link>
      </div>
    </CadreAuth>
  )
}
