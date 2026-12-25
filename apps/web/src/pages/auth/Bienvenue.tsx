// /bienvenue : création de l'organisation au premier login (e-mail ou Google).
import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Button, Input, Select } from '../../components/ui'
import { MessageErreur, useEnvoi } from '../../lib/donnees'
import { useSession } from '../../lib/session'
import { CadreAuth, Champ } from './Cadre'

export const FUSEAUX: [string, string][] = [
  ['Africa/Abidjan', 'Abidjan, Dakar, Bamako, Ouagadougou, Conakry (GMT)'],
  ['Africa/Lagos', 'Douala, Libreville, Brazzaville, Kinshasa, Niamey, N’Djamena, Bangui (GMT+1)'],
  ['Africa/Casablanca', 'Casablanca (GMT+1)'],
  ['Africa/Lusaka', 'Lusaka, Lubumbashi (GMT+2)'],
  ['Africa/Nairobi', 'Nairobi (GMT+3)'],
]

export const JOURS: [string, string][] = [
  ['1', 'Lundi'],
  ['2', 'Mardi'],
  ['3', 'Mercredi'],
  ['4', 'Jeudi'],
  ['5', 'Vendredi'],
  ['6', 'Samedi'],
  ['0', 'Dimanche'],
]

export default function Bienvenue() {
  const { session, pret, organisation, recharger, choisir, deconnecter } = useSession()
  const naviguer = useNavigate()
  const { envoyer, enCours, erreur } = useEnvoi()
  const [nom, setNom] = useState('')
  const [fuseau, setFuseau] = useState('Africa/Abidjan')
  const [debut, setDebut] = useState('3')

  if (pret && !session) return <Navigate to="/connexion" replace />
  if (organisation) return <Navigate to="/" replace />

  const creer = async (e: React.FormEvent) => {
    e.preventDefault()
    const r = await envoyer<{ id: string }>('/organisations', {
      methode: 'POST',
      corps: { nom: nom.trim(), fuseau, debut_semaine: Number(debut) },
    })
    if (!r) return
    await recharger()
    choisir(r.id)
    naviguer('/marches', { replace: true })
  }

  return (
    <CadreAuth
      titre="Bienvenue sur Konfirm"
      sous="Crée ton organisation : c’est l’espace de ton business, que tu partageras avec ton équipe."
    >
      <form onSubmit={(e) => void creer(e)} className="flex flex-col gap-3">
        <Champ libelle="Nom de ton business">
          <Input
            required
            value={nom}
            onChange={(e) => setNom(e.target.value)}
            placeholder="ex. Neem Shop"
          />
        </Champ>
        <Champ libelle="Fuseau horaire">
          <Select label="Fuseau horaire" value={fuseau} onChange={setFuseau} options={FUSEAUX} />
        </Champ>
        <Champ libelle="Ta semaine commence le">
          <Select label="Début de semaine" value={debut} onChange={setDebut} options={JOURS} />
        </Champ>
        <p className="text-[12px] text-muted">
          Par défaut, la semaine va du mercredi au mardi, comme ton tableur.
        </p>
        <MessageErreur texte={erreur} />
        <Button variant="primary" type="submit" disabled={enCours || !nom.trim()}>
          Créer mon organisation
        </Button>
      </form>
      <button
        type="button"
        onClick={() => void deconnecter()}
        className="text-left text-[13px] text-muted hover:text-ink"
      >
        Se déconnecter
      </button>
    </CadreAuth>
  )
}
