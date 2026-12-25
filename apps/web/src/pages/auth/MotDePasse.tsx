import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button, Input } from '../../components/ui'
import { MessageErreur } from '../../lib/donnees'
import { useSession } from '../../lib/session'
import { adresse } from '../../lib/supabase'
import { CadreAuth, Champ, messageAuth } from './Cadre'

export function MotDePasseOublie() {
  const { supabase } = useSession()
  const [email, setEmail] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)
  const [envoye, setEnvoye] = useState(false)

  const envoyer = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!supabase) return setErreur('Supabase n’est pas configuré.')
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: adresse('/nouveau-mot-de-passe'),
    })
    if (error) return setErreur(messageAuth(error.message))
    setEnvoye(true)
  }

  return (
    <CadreAuth titre="Mot de passe oublié" sous="On t’envoie un lien pour en choisir un nouveau.">
      {envoye ? (
        <p className="text-[13.5px]">
          Si un compte existe pour {email}, un e-mail vient de partir. Le lien est valable une
          heure.
        </p>
      ) : (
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
          <MessageErreur texte={erreur} />
          <Button variant="primary" type="submit">
            Envoyer le lien
          </Button>
        </form>
      )}
      <Link to="/connexion" className="text-[13px] font-semibold text-brandink hover:underline">
        Retour à la connexion
      </Link>
    </CadreAuth>
  )
}

// Ouvert depuis l'e-mail « mot de passe oublié » : Supabase a déjà ouvert la session.
export function NouveauMotDePasse() {
  const { supabase, session, pret } = useSession()
  const naviguer = useNavigate()
  const [motDePasse, setMotDePasse] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)

  const envoyer = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!supabase) return
    if (motDePasse.length < 8) return setErreur('Le mot de passe doit faire au moins 8 caractères.')
    const { error } = await supabase.auth.updateUser({ password: motDePasse })
    if (error) return setErreur(messageAuth(error.message))
    naviguer('/', { replace: true })
  }

  return (
    <CadreAuth titre="Nouveau mot de passe">
      {pret && !session ? (
        <p className="text-[13.5px]">
          Ce lien a expiré ou a déjà servi.{' '}
          <Link to="/mot-de-passe-oublie" className="font-semibold text-brandink hover:underline">
            Demande un nouveau lien
          </Link>
          .
        </p>
      ) : (
        <form onSubmit={(e) => void envoyer(e)} className="flex flex-col gap-3">
          <Champ libelle="Nouveau mot de passe (8 caractères minimum)">
            <Input
              type="password"
              autoComplete="new-password"
              required
              value={motDePasse}
              onChange={(e) => setMotDePasse(e.target.value)}
            />
          </Champ>
          <MessageErreur texte={erreur} />
          <Button variant="primary" type="submit" disabled={!session}>
            Enregistrer
          </Button>
        </form>
      )}
    </CadreAuth>
  )
}
