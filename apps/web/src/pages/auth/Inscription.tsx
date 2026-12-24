import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Button, Input } from '../../components/ui'
import { MessageErreur } from '../../lib/donnees'
import { useSession } from '../../lib/session'
import { adresse } from '../../lib/supabase'
import { BoutonGoogle, CadreAuth, Champ, Separateur, messageAuth, prendreApres } from './Cadre'
import { connexionGoogle } from './Connexion'

export default function Inscription() {
  const { supabase, session } = useSession()
  const [nom, setNom] = useState('')
  const [email, setEmail] = useState('')
  const [motDePasse, setMotDePasse] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)
  const [envoye, setEnvoye] = useState(false)
  const [enCours, setEnCours] = useState(false)

  if (session) return <Navigate to={prendreApres()} replace />

  const envoyer = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!supabase) return setErreur('Supabase n’est pas configuré.')
    if (motDePasse.length < 8) return setErreur('Le mot de passe doit faire au moins 8 caractères.')
    setEnCours(true)
    setErreur(null)
    const { error } = await supabase.auth.signUp({
      email,
      password: motDePasse,
      options: { emailRedirectTo: adresse('/auth/retour'), data: { full_name: nom.trim() } },
    })
    setEnCours(false)
    if (error) return setErreur(messageAuth(error.message))
    setEnvoye(true)
  }

  if (envoye)
    return (
      <CadreAuth
        titre="Regarde ta boîte mail"
        sous={`Un e-mail de confirmation est parti à ${email}.`}
      >
        <p className="text-[13.5px]">
          Clique sur le lien de l’e-mail pour activer ton compte. Pense à regarder dans les
          indésirables.
        </p>
        <Link to="/connexion" className="text-[13px] font-semibold text-brandink hover:underline">
          Retour à la connexion
        </Link>
      </CadreAuth>
    )

  return (
    <CadreAuth titre="Crée ton compte" sous="Deux minutes, et ta boutique est prête à être suivie.">
      <BoutonGoogle onClick={() => void connexionGoogle(supabase, setErreur)} />
      <Separateur />
      <form onSubmit={(e) => void envoyer(e)} className="flex flex-col gap-3">
        <Champ libelle="Ton nom">
          <Input autoComplete="name" value={nom} onChange={(e) => setNom(e.target.value)} />
        </Champ>
        <Champ libelle="E-mail">
          <Input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Champ>
        <Champ libelle="Mot de passe (8 caractères minimum)">
          <Input
            type="password"
            autoComplete="new-password"
            required
            value={motDePasse}
            onChange={(e) => setMotDePasse(e.target.value)}
          />
        </Champ>
        <MessageErreur texte={erreur} />
        <Button variant="primary" type="submit" disabled={enCours}>
          Créer mon compte
        </Button>
      </form>
      <p className="text-[13px] text-muted">
        Déjà un compte ?{' '}
        <Link to="/connexion" className="font-semibold text-brandink hover:underline">
          Se connecter
        </Link>
      </p>
    </CadreAuth>
  )
}
