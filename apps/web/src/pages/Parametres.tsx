// Paramètres : Compte (J03), Organisation et Réglages (J04).
// Journal des webhooks Shopify (J05). WhatsApp et facturation viendront avec leurs modules.
import { KeyRound, Mail, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, Card, CardHead, Input, PageHeader, Seg, Select } from '../components/ui'
import { Chargement, MessageErreur, francs, useDonnees, useEnvoi, versEntier } from '../lib/donnees'
import { useSession } from '../lib/session'
import { FUSEAUX, JOURS } from './auth/Bienvenue'

type Onglet = 'compte' | 'organisation' | 'reglages' | 'webhooks'

export default function Parametres() {
  const [onglet, setOnglet] = useState<Onglet>('compte')
  return (
    <>
      <PageHeader
        title="Paramètres"
        right={
          <Seg
            value={onglet}
            onChange={setOnglet}
            items={[
              ['compte', 'Mon compte'],
              ['organisation', 'Organisation'],
              ['reglages', 'Seuils et objectifs'],
              ['webhooks', 'Journal Shopify'],
            ]}
          />
        }
      />
      {onglet === 'compte' && <MonCompte />}
      {onglet === 'organisation' && <MonOrganisation />}
      {onglet === 'reglages' && <Reglages />}
      {onglet === 'webhooks' && <JournalWebhooks />}
    </>
  )
}

type Moi = {
  profil: { email: string; nom: string | null; langue: string }
  fournisseurs: string[]
}

function MonCompte() {
  const { donnees, erreur, recharger } = useDonnees<Moi>('/moi')
  const { envoyer, enCours, erreur: erreurEnvoi } = useEnvoi()
  const [saisi, setNom] = useState<string | null>(null)
  if (!donnees) return erreur ? <MessageErreur texte={erreur} /> : <Chargement />
  const nom = saisi ?? donnees.profil.nom ?? ''
  const methodes = [
    { cle: 'email', icone: Mail, nom: 'E-mail et mot de passe' },
    { cle: 'google', icone: KeyRound, nom: 'Google' },
  ]
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="flex flex-col gap-3 p-5">
        <CardHead title="Profil" sub={donnees.profil.email} />
        <label className="flex flex-col gap-1.5 text-[13px]">
          Nom
          <Input value={nom} onChange={(e) => setNom(e.target.value)} />
        </label>
        <MessageErreur texte={erreurEnvoi} />
        <Button
          variant="primary"
          className="self-start"
          disabled={enCours || nom.trim() === (donnees.profil.nom ?? '')}
          onClick={() =>
            void envoyer('/moi', { methode: 'PATCH', corps: { nom: nom.trim() } }).then(() => {
              setNom(null)
              recharger()
            })
          }
        >
          Enregistrer
        </Button>
      </Card>
      <Card className="flex flex-col gap-3 p-5">
        <CardHead
          title="Méthodes de connexion"
          sub="Une même adresse e-mail = un seul compte, que tu te connectes par mot de passe ou avec Google."
        />
        {methodes.map((m) => {
          const liee = donnees.fournisseurs.includes(m.cle)
          return (
            <div
              key={m.cle}
              className="flex items-center gap-3 rounded-xl bg-surface2/70 px-3 py-2.5 text-[13px]"
            >
              <m.icone size={16} className="text-muted" />
              <span className="flex-1 font-medium">{m.nom}</span>
              <span className={liee ? 'font-semibold text-pos' : 'text-muted'}>
                {liee ? 'Liée' : 'Non liée'}
              </span>
            </div>
          )
        })}
      </Card>
      <DoubleAuthentification />
    </div>
  )
}

// Double authentification par application (TOTP de Supabase).
function DoubleAuthentification() {
  const { supabase } = useSession()
  const [facteur, setFacteur] = useState<{ id: string; verifie: boolean } | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)

  useEffect(() => {
    void supabase?.auth.mfa.listFactors().then(({ data }) => {
      const f = data?.totp[0]
      if (f) setFacteur({ id: f.id, verifie: f.status === 'verified' })
    })
  }, [supabase])

  const activer = async () => {
    if (!supabase) return
    setErreur(null)
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: 'Konfirm',
    })
    if (error) return setErreur('Activation impossible pour le moment.')
    setFacteur({ id: data.id, verifie: false })
    setQr(data.totp.qr_code)
  }
  const verifier = async () => {
    if (!supabase || !facteur) return
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: facteur.id, code })
    if (error) return setErreur('Code incorrect. Réessaie avec le code affiché maintenant.')
    setFacteur({ ...facteur, verifie: true })
    setQr(null)
  }
  const desactiver = async () => {
    if (!supabase || !facteur) return
    const { error } = await supabase.auth.mfa.unenroll({ factorId: facteur.id })
    if (error) return setErreur('Désactivation impossible pour le moment.')
    setFacteur(null)
  }

  return (
    <Card className="flex flex-col gap-3 p-5">
      <CardHead
        title="Double authentification"
        sub="Un code à 6 chiffres de ton application (Google Authenticator, Authy…) en plus du mot de passe."
        right={<ShieldCheck size={18} className={facteur?.verifie ? 'text-pos' : 'text-muted'} />}
      />
      {facteur?.verifie ? (
        <div className="flex items-center gap-3 text-[13px]">
          <span className="flex-1 font-semibold text-pos">Activée</span>
          <Button size="sm" variant="danger" onClick={() => void desactiver()}>
            Désactiver
          </Button>
        </div>
      ) : qr ? (
        <div className="flex flex-col gap-3 text-[13px]">
          <p>Scanne ce code avec ton application, puis tape le code qu’elle affiche.</p>
          <img
            src={qr}
            alt="Code QR de la double authentification"
            className="h-44 w-44 self-center rounded-xl bg-white p-2"
          />
          <Input
            inputMode="numeric"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            placeholder="123456"
          />
          <Button variant="primary" disabled={code.length !== 6} onClick={() => void verifier()}>
            Vérifier et activer
          </Button>
        </div>
      ) : (
        <Button className="self-start" onClick={() => void activer()}>
          Activer
        </Button>
      )}
      <MessageErreur texte={erreur} />
    </Card>
  )
}

type Org = { organisation: { nom: string; fuseau: string; debut_semaine: number } }

function MonOrganisation() {
  const { peut, recharger: rechargerSession } = useSession()
  const { donnees, erreur } = useDonnees<Org>('/organisations/courante')
  const { envoyer, enCours, erreur: erreurEnvoi } = useEnvoi()
  const [saisie, setV] = useState<Partial<{ nom: string; fuseau: string; debut: string }>>({})
  const [ok, setOk] = useState(false)
  if (!donnees) return erreur ? <MessageErreur texte={erreur} /> : <Chargement />
  const v = {
    nom: donnees.organisation.nom,
    fuseau: donnees.organisation.fuseau,
    debut: String(donnees.organisation.debut_semaine),
    ...saisie,
  }
  const modifiable = peut('organisation.modifier')
  const fuseaux = FUSEAUX.some(([f]) => f === v.fuseau)
    ? FUSEAUX
    : [[v.fuseau, v.fuseau] as [string, string], ...FUSEAUX]
  const enregistrer = async () => {
    setOk(false)
    const r = await envoyer('/organisations/courante', {
      methode: 'PATCH',
      corps: { nom: v.nom.trim(), fuseau: v.fuseau, debut_semaine: Number(v.debut) },
    })
    if (r) {
      setOk(true)
      void rechargerSession()
    }
  }
  return (
    <Card className="flex max-w-xl flex-col gap-3 p-5">
      <CardHead
        title="Organisation"
        sub="Le fuseau et le début de semaine servent à tous les calculs par jour et par semaine."
      />
      <label className="flex flex-col gap-1.5 text-[13px]">
        Nom
        <Input
          disabled={!modifiable}
          value={v.nom}
          onChange={(e) => setV({ ...v, nom: e.target.value })}
        />
      </label>
      <label className="flex flex-col gap-1.5 text-[13px]">
        Fuseau horaire
        <Select
          label="Fuseau horaire"
          value={v.fuseau}
          onChange={(f) => setV({ ...v, fuseau: f })}
          options={fuseaux}
        />
      </label>
      <label className="flex flex-col gap-1.5 text-[13px]">
        La semaine commence le
        <Select
          label="Début de semaine"
          value={v.debut}
          onChange={(d) => setV({ ...v, debut: d })}
          options={JOURS}
        />
      </label>
      <MessageErreur texte={erreurEnvoi} />
      {ok && <p className="text-[13px] text-pos">Enregistré.</p>}
      {modifiable && (
        <Button
          variant="primary"
          className="self-start"
          disabled={enCours || !v.nom.trim()}
          onClick={() => void enregistrer()}
        >
          Enregistrer
        </Button>
      )}
    </Card>
  )
}

type R = {
  seuil_low: number
  seuil_middle: number
  couverture_reappro_semaines: string
  jours_preparation: number
  objectif_confirmation: string
  objectif_livraison: string
  seuil_confiance_agent: string
  depense_ia_max_jour: number
}

function Reglages() {
  const { peut } = useSession()
  const { donnees, erreur, recharger } = useDonnees<R>('/config/reglages')
  const { envoyer, enCours, erreur: erreurEnvoi } = useEnvoi()
  const [saisie, setV] = useState<Record<string, string>>({})
  const [ok, setOk] = useState(false)
  if (!donnees) return erreur ? <MessageErreur texte={erreur} /> : <Chargement />
  const v: Record<string, string> = {
    ...Object.fromEntries(Object.entries(donnees).map(([k, x]) => [k, String(x)])),
    ...saisie,
  }
  const modifiable = peut('configuration.modifier')
  const champ = (k: keyof R, libelle: string, aide?: string) => (
    <label className="flex flex-col gap-1.5 text-[13px]">
      {libelle}
      <Input
        disabled={!modifiable}
        inputMode="decimal"
        value={v[k] ?? ''}
        onChange={(e) => setV({ ...v, [k]: e.target.value })}
        className="tnum"
      />
      {aide && <span className="text-[11.5px] text-muted">{aide}</span>}
    </label>
  )
  const enregistrer = async () => {
    setOk(false)
    const corps = {
      seuil_low: versEntier(v.seuil_low ?? ''),
      seuil_middle: versEntier(v.seuil_middle ?? ''),
      couverture_reappro_semaines: (v.couverture_reappro_semaines ?? '').replace(',', '.'),
      jours_preparation: versEntier(v.jours_preparation ?? ''),
      objectif_confirmation: (v.objectif_confirmation ?? '').replace(',', '.'),
      objectif_livraison: (v.objectif_livraison ?? '').replace(',', '.'),
      seuil_confiance_agent: (v.seuil_confiance_agent ?? '').replace(',', '.'),
      depense_ia_max_jour: versEntier(v.depense_ia_max_jour ?? ''),
    }
    if (await envoyer('/config/reglages', { methode: 'PATCH', corps })) {
      setOk(true)
      recharger()
    }
  }
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="flex flex-col gap-3 p-5">
        <CardHead
          title="Catégories de prix"
          sub={`Low ticket sous ${francs(donnees.seuil_low)}, high ticket au-dessus de ${francs(donnees.seuil_middle)}.`}
        />
        {champ('seuil_low', 'Fin du low ticket (F)')}
        {champ('seuil_middle', 'Fin du middle ticket (F)')}
      </Card>
      <Card className="flex flex-col gap-3 p-5">
        <CardHead title="Objectifs" sub="Les taux visés, affichés partout en face du réel." />
        {champ('objectif_confirmation', 'Taux de confirmation visé (%)')}
        {champ('objectif_livraison', 'Taux de livraison visé (%)', 'Livrées ÷ confirmées')}
      </Card>
      <Card className="flex flex-col gap-3 p-5">
        <CardHead title="Stock et expéditions" />
        {champ('couverture_reappro_semaines', 'À recommander sous (semaines de stock)')}
        {champ(
          'jours_preparation',
          'Préparation chez le fournisseur (jours)',
          'Ajoutée au délai du transitaire.',
        )}
      </Card>
      <Card className="flex flex-col gap-3 p-5">
        <CardHead title="Agent IA" />
        {champ(
          'seuil_confiance_agent',
          'Confiance minimale (entre 0 et 1)',
          'En dessous, la commande passe « À traiter » par un humain.',
        )}
        {champ('depense_ia_max_jour', 'Dépense IA maximale par jour (F)')}
      </Card>
      <div className="flex items-center gap-3 lg:col-span-2">
        {modifiable && (
          <Button variant="primary" disabled={enCours} onClick={() => void enregistrer()}>
            Enregistrer les réglages
          </Button>
        )}
        {ok && <span className="text-[13px] text-pos">Enregistré.</span>}
        <MessageErreur texte={erreurEnvoi} />
      </div>
    </div>
  )
}

type WebhookRecu = {
  id: number
  sujet: string
  doublons: number
  recu_le: string
  traite_le: string | null
  boutique: string
}

const SUJETS: Record<string, string> = {
  'orders/create': 'Nouvelle commande',
  'orders/updated': 'Commande modifiée',
  'orders/cancelled': 'Commande annulée',
  'app/uninstalled': 'App désinstallée',
  'customers/data_request': 'Demande de données client',
  'customers/redact': 'Effacement d’un client',
  'shop/redact': 'Effacement de la boutique',
}

function JournalWebhooks() {
  const { donnees, erreur, recharger } = useDonnees<WebhookRecu[]>('/shopify/journal')
  if (!donnees) return erreur ? <MessageErreur texte={erreur} /> : <Chargement />
  return (
    <Card className="flex flex-col gap-3 p-5">
      <CardHead
        title="Webhooks reçus de Shopify"
        sub="Les 50 derniers. Un webhook reçu deux fois n’est traité qu’une fois : le renvoi est compté en doublon ignoré."
        right={
          <Button size="sm" onClick={recharger}>
            Actualiser
          </Button>
        }
      />
      {donnees.length === 0 ? (
        <p className="py-4 text-[13px] text-muted">
          Rien reçu pour l’instant. Connecte une boutique dans Boutiques.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="text-left text-[11.5px] text-muted">
              <tr>
                <th className="py-1.5 pr-3 font-medium">Reçu le</th>
                <th className="py-1.5 pr-3 font-medium">Boutique</th>
                <th className="py-1.5 pr-3 font-medium">Événement</th>
                <th className="py-1.5 pr-3 font-medium">Traitement</th>
                <th className="py-1.5 text-right font-medium">Doublons ignorés</th>
              </tr>
            </thead>
            <tbody>
              {donnees.map((w) => (
                <tr key={w.id} className="border-t border-line">
                  <td className="py-2 pr-3 text-muted">
                    {new Date(w.recu_le).toLocaleString('fr-FR')}
                  </td>
                  <td className="py-2 pr-3">{w.boutique}</td>
                  <td className="py-2 pr-3">{SUJETS[w.sujet] ?? w.sujet}</td>
                  <td className={w.traite_le ? 'py-2 pr-3 text-pos' : 'py-2 pr-3 text-muted'}>
                    {w.traite_le ? 'Traité' : 'En file'}
                  </td>
                  <td className="py-2 text-right">{w.doublons}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
