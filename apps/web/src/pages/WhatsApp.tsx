// Connexion WhatsApp (J08) : les numéros que l'agent utilise, connectés par QR code (WAHA).
// Le navigateur ne parle jamais à WAHA : le QR, l'état et les réglages passent par l'API.
// J09 : santé d'envoi de chaque numéro (chauffe, quotas sur 24 h, arrêts), calculée par l'API.
import { useCallback, useEffect, useState } from 'react'
import {
  BadgeCheck,
  CheckCircle2,
  Loader2,
  Pause,
  Play,
  Plus,
  QrCode,
  Settings2,
  ShieldCheck,
  Smartphone,
  Trash2,
  TriangleAlert,
  Unplug,
} from 'lucide-react'
import {
  Button,
  Card,
  CardHead,
  Empty,
  Etiquette,
  Input,
  Modal,
  PageHeader,
  Select,
  ago,
  cx,
} from '../components/ui'
import { Chargement, MessageErreur, useDonnees, useEnvoi } from '../lib/donnees'
import { useSession } from '../lib/session'
import { useToast } from '../lib/toast'

type StatutNumero = 'connecte' | 'deconnecte' | 'en_attente' | 'pause'
type Numero = {
  id: string
  boutique_id: string
  boutique: string
  libelle: string
  numero: string
  mode: 'qr' | 'cloud'
  statut: StatutNumero
  delai_min_s: number
  delai_max_s: number
  sante: number
  connecte_le: string | null
  envoyes_aujourdhui: number
  en_file: number
  envoi: Envoi
}
type Restriction = { id: string; type: string; motif: string; fin: string | null }
type Envoi = {
  age_jours: number | null
  palier: number
  palier_max: number
  prochain_palier_le: string | null
  nouveaux_24h: number
  nouveaux_max: number
  par_heure_max: number
  restriction: Restriction | null
}
type BoutiqueCouverte = { id: string; nom: string; connectes: number }
type Liste = { numeros: Numero[]; boutiques: BoutiqueCouverte[] }
type Connexion = {
  etat:
    | 'demarrage'
    | 'qr'
    | 'connecte'
    | 'pause'
    | 'echec'
    | 'arrete'
    | 'passkey'
    | 'mauvais_numero'
    | 'absente'
  qr?: string
  numero_scanne?: string
}

// Arrêts posés par la protection anti-blocage (PDF du 13 déc. 2026, règles 46 à 55, WAHA).
const ARRETS: Record<string, string> = {
  arret: 'Envois arrêtés',
  retrait: 'Numéro retiré 7 jours',
  repos: 'Numéro au repos',
  sans_nouveaux: 'Pas de nouveaux clients',
  ralentir: 'Envois ralentis de moitié',
  reprise: 'Reprise à 50 %',
}
const MOTIFS: Record<string, string> = {
  regle_46: 'trop peu de nouveaux clients répondent',
  regle_47: 'trop de messages ne sont pas livrés',
  regle_48: 'des messages restent à une coche',
  regle_49: 'des clients ont dit stop',
  regle_50: 'la session se déconnecte trop souvent',
  erreur_401: 'WhatsApp a refusé l’envoi (erreur 401)',
  erreur_403: 'WhatsApp a refusé l’envoi (erreur 403)',
  erreur_429: 'trop d’envois d’un coup pour WhatsApp',
  erreur_463: 'WhatsApp bloque les nouveaux contacts',
  erreur_475: 'WhatsApp a plafonné les messages',
  capping: 'WhatsApp a plafonné les messages',
  capping_avertissement: 'avertissement de WhatsApp sur le volume',
  session_failed: 'la session WhatsApp a échoué',
}
const quand = (d: string) =>
  new Date(d).toLocaleString('fr-FR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })

const STATUTS: Record<StatutNumero, { l: string; c: string }> = {
  connecte: { l: 'Connecté', c: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' },
  deconnecte: { l: 'Déconnecté', c: 'bg-red-500/10 text-red-700 dark:text-red-300' },
  en_attente: {
    l: 'En attente du scan',
    c: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
  pause: { l: 'En pause', c: 'bg-surface2 text-muted' },
}

function Barre({ v, max, alerte }: { v: number; max: number; alerte?: boolean }) {
  const p = max > 0 ? Math.min(100, (v / max) * 100) : 0
  return (
    <span className="block h-1.5 overflow-hidden rounded-full bg-surface2">
      <span
        className={cx('block h-full rounded-full', alerte && p > 85 ? 'bg-accent' : 'bg-brand')}
        style={{ width: `${p}%` }}
      />
    </span>
  )
}

const ETAPES_SCAN = [
  'Ouvre WhatsApp (ou WhatsApp Business) sur le téléphone de ce numéro',
  'Va dans Réglages › Appareils connectés',
  'Touche « Connecter un appareil »',
  'Scanne ce QR code',
]

// Ce que l'écran dit pour chaque état de la connexion (hors QR et connecté).
const MESSAGES: Partial<Record<Connexion['etat'], string>> = {
  echec:
    'Les QR codes ont expiré sans être scannés. Clique sur « Recommencer » pour en avoir de nouveaux.',
  arrete: 'La session s’est arrêtée. Clique sur « Recommencer » pour afficher un nouveau QR code.',
  absente: 'La session n’existe plus chez WhatsApp. Clique sur « Recommencer ».',
  passkey:
    'WhatsApp demande une clé d’accès (passkey) pour ce téléphone. Cette étape ne peut pas être signée depuis Konfirm : connecte d’abord ce numéro sur web.whatsapp.com depuis ton ordinateur et valide la clé d’accès, puis reviens cliquer sur « Recommencer ».',
}

function Scan({ numeroId, onConnecte }: { numeroId: string; onConnecte: () => void }) {
  const { api } = useSession()
  const { envoyer, enCours, erreur } = useEnvoi()
  const [etat, setEtat] = useState<Connexion>({ etat: 'demarrage' })
  const [tour, setTour] = useState(0)
  // Relue toutes les 3 s : un QR neuf à chaque renouvellement (60 s, puis 20 s, 6 au plus).
  useEffect(() => {
    let actif = true
    const lire = () =>
      api<Connexion>(`/whatsapp/numeros/${numeroId}/connexion`)
        .then((c) => {
          if (!actif) return
          setEtat(c)
          if (c.etat === 'connecte' || c.etat === 'pause') onConnecte()
        })
        .catch(() => undefined)
    void lire()
    const minuterie = window.setInterval(() => void lire(), 3000)
    return () => {
      actif = false
      window.clearInterval(minuterie)
    }
  }, [api, numeroId, onConnecte, tour])
  const recommencer = async () => {
    if (await envoyer(`/whatsapp/numeros/${numeroId}/reconnecter`, { methode: 'POST' })) {
      setEtat({ etat: 'demarrage' })
      setTour((t) => t + 1)
    }
  }

  if (etat.etat === 'qr' && etat.qr)
    return (
      <div className="grid items-center gap-6 sm:grid-cols-[auto_1fr]">
        <div className="flex flex-col items-center gap-2">
          <div className="rounded-2xl border border-line bg-white p-3">
            <img src={etat.qr} alt="QR code de connexion WhatsApp" width={220} height={220} />
          </div>
          <span className="text-xs text-muted">Le code se renouvelle tout seul</span>
        </div>
        <div className="flex flex-col gap-3 text-[13.5px]">
          <b className="text-[15px]">Sur le téléphone du numéro à connecter :</b>
          <ol className="flex flex-col gap-2.5">
            {ETAPES_SCAN.map((t, i) => (
              <li key={t} className="flex items-start gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brandsoft text-xs font-bold text-brandink">
                  {i + 1}
                </span>
                {t}
              </li>
            ))}
          </ol>
          <p className="rounded-xl bg-surface2 p-3 text-xs text-muted">
            Utilise un numéro de test, jamais ton numéro principal, tant que la protection
            anti-blocage n’est pas en place. Le téléphone peut être verrouillé, mais il doit rester
            allumé et connecté à Internet.
          </p>
        </div>
      </div>
    )
  const message =
    etat.etat === 'mauvais_numero'
      ? `Tu as scanné avec le ${etat.numero_scanne ?? 'mauvais téléphone'}, pas avec le numéro saisi. La session a été coupée : recommence avec le bon téléphone.`
      : MESSAGES[etat.etat]
  if (message)
    return (
      <div className="flex flex-col gap-3 text-[13px]">
        <p
          role="alert"
          className="flex items-start gap-2 rounded-xl bg-amber-500/10 p-3 text-amber-800 dark:text-amber-200"
        >
          <TriangleAlert size={16} className="mt-0.5 shrink-0" />
          {message}
        </p>
        <MessageErreur texte={erreur} />
        <Button variant="primary" className="self-start" disabled={enCours} onClick={recommencer}>
          <QrCode size={15} />
          Recommencer
        </Button>
      </div>
    )
  return (
    <div className="flex flex-col items-center gap-3 py-10 text-center">
      <Loader2 size={32} className="text-brandink motion-safe:animate-spin" />
      <b>Préparation du QR code…</b>
      <span className="text-[13px] text-muted">WhatsApp ouvre une session pour ce numéro</span>
    </div>
  )
}

type Etape = 'mode' | 'infos' | 'relance' | 'scan' | 'fini'

function Connecter({
  ouvert,
  onClose,
  boutiques,
  reconnecter,
  onChange,
}: {
  ouvert: boolean
  onClose: () => void
  boutiques: BoutiqueCouverte[]
  reconnecter: Numero | null
  onChange: () => void
}) {
  const toast = useToast()
  const { envoyer, enCours, erreur, setErreur } = useEnvoi()
  const [etape, setEtape] = useState<Etape>(reconnecter ? 'relance' : 'mode')
  const [numeroId, setNumeroId] = useState<string | null>(reconnecter?.id ?? null)
  const [boutique, setBoutique] = useState(boutiques[0]?.id ?? '')
  const [libelle, setLibelle] = useState('')
  const [numero, setNumero] = useState('')
  const enregistrer = async () => {
    setErreur(null)
    const r = await envoyer<{ id: string }>('/whatsapp/numeros', {
      methode: 'POST',
      corps: { boutique_id: boutique, libelle: libelle.trim(), numero },
    })
    if (r) {
      setNumeroId(r.id)
      setEtape('scan')
      onChange()
    }
  }
  const connecte = useCallback(() => {
    setEtape('fini')
    onChange()
  }, [onChange])
  // Reconnexion : nouvelle série de QR codes dès l'ouverture.
  useEffect(() => {
    if (etape !== 'relance' || !numeroId) return
    void envoyer(`/whatsapp/numeros/${numeroId}/reconnecter`, { methode: 'POST' }).then((r) => {
      if (r) setEtape('scan')
    })
  }, [etape, numeroId, envoyer])
  const titre = reconnecter
    ? `Reconnecter ${reconnecter.numero}`
    : etape === 'fini'
      ? 'Numéro connecté'
      : 'Connecter un numéro WhatsApp'
  return (
    <Modal
      open={ouvert}
      onClose={onClose}
      width="max-w-2xl"
      title={titre}
      footer={
        etape === 'infos' ? (
          <>
            <Button onClick={onClose}>Annuler</Button>
            <Button
              variant="primary"
              onClick={enregistrer}
              disabled={enCours || !boutique || !libelle.trim() || numero.trim().length < 6}
            >
              Afficher le QR code
            </Button>
          </>
        ) : etape === 'fini' ? (
          <Button
            variant="primary"
            onClick={() => {
              toast('Numéro connecté')
              onClose()
            }}
          >
            Terminer
          </Button>
        ) : undefined
      }
    >
      {etape === 'mode' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setEtape('infos')}
            className="flex flex-col gap-2.5 rounded-2xl border-2 border-brand bg-brandsoft/50 p-4 text-left"
          >
            <span className="flex items-center gap-2 font-semibold">
              <QrCode size={18} className="text-brandink" />
              Scanner un QR code
            </span>
            <span className="text-[13px] text-muted">
              Ton numéro WhatsApp ou WhatsApp Business actuel, connecté comme un appareil (comme
              WhatsApp Web). Prêt en 30 secondes.
            </span>
            <span className="flex flex-col gap-1 text-xs">
              <span className="text-emerald-700 dark:text-emerald-300">
                + Aucune validation Meta, tu gardes ton numéro
              </span>
              <span className="text-emerald-700 dark:text-emerald-300">
                + Pas de frais par message
              </span>
              <span className="text-amber-700 dark:text-amber-300">
                − Non officiel : risque de blocage si trop de messages
              </span>
              <span className="text-amber-700 dark:text-amber-300">
                − Le téléphone doit rester allumé
              </span>
            </span>
            <Etiquette className="mt-1 self-start bg-brand text-white">
              Recommandé pour démarrer
            </Etiquette>
          </button>
          <div className="flex flex-col gap-2.5 rounded-2xl border border-line p-4 text-left opacity-70">
            <span className="flex items-center gap-2 font-semibold">
              <BadgeCheck size={18} className="text-brandink" />
              API officielle Meta
            </span>
            <span className="text-[13px] text-muted">
              Numéro dédié validé par Meta (WhatsApp Cloud API), via l’inscription intégrée
              Facebook.
            </span>
            <span className="flex flex-col gap-1 text-xs">
              <span className="text-emerald-700 dark:text-emerald-300">
                + Aucun risque de bannissement lié à l’outil
              </span>
              <span className="text-amber-700 dark:text-amber-300">
                − Modèles de messages à faire approuver
              </span>
            </span>
            <Etiquette className="mt-1 self-start bg-surface2">Bientôt</Etiquette>
          </div>
        </div>
      )}
      {etape === 'infos' && (
        <div className="flex flex-col gap-4 text-[13px]">
          {boutiques.length === 0 ? (
            <Empty text="Connecte d’abord une boutique : chaque numéro répond pour une boutique." />
          ) : (
            <label className="flex flex-col gap-1.5 font-medium">
              Boutique
              <Select
                label="Boutique"
                value={boutique}
                onChange={setBoutique}
                options={boutiques.map((b) => [b.id, b.nom])}
              />
            </label>
          )}
          <label className="flex flex-col gap-1.5 font-medium">
            Nom du numéro
            <Input
              value={libelle}
              maxLength={80}
              onChange={(e) => setLibelle(e.target.value)}
              placeholder="Ex. : Kola · Côte d’Ivoire"
            />
          </label>
          <label className="flex flex-col gap-1.5 font-medium">
            Numéro à connecter
            <Input
              value={numero}
              inputMode="tel"
              onChange={(e) => setNumero(e.target.value)}
              placeholder="+225 07 00 00 00 00"
            />
          </label>
          <p className="rounded-xl bg-surface2 p-3 text-xs text-muted">
            Konfirm vérifie au scan que c’est bien ce numéro : si tu scannes avec un autre
            téléphone, la session est coupée tout de suite.
          </p>
          <MessageErreur texte={erreur} />
        </div>
      )}
      {etape === 'relance' && (
        <div className="flex flex-col items-center gap-3 py-10 text-center">
          {erreur ? (
            <MessageErreur texte={erreur} />
          ) : (
            <Loader2 size={32} className="text-brandink motion-safe:animate-spin" />
          )}
        </div>
      )}
      {etape === 'scan' && numeroId && <Scan numeroId={numeroId} onConnecte={connecte} />}
      {etape === 'fini' && (
        <div className="flex items-center gap-2 rounded-xl bg-emerald-500/10 p-3 text-[13px] text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 size={17} />
          <span>
            <b>Numéro connecté.</b> Les messages des clients arrivent maintenant dans Konfirm.
          </span>
        </div>
      )}
    </Modal>
  )
}

function Reglages({
  n,
  onClose,
  onChange,
}: {
  n: Numero
  onClose: () => void
  onChange: () => void
}) {
  const toast = useToast()
  const { envoyer, enCours, erreur } = useEnvoi()
  const [libelle, setLibelle] = useState(n.libelle)
  const [min, setMin] = useState(n.delai_min_s)
  const [max, setMax] = useState(n.delai_max_s)
  const [confirmer, setConfirmer] = useState(false)
  const supprimer = async () => {
    const r = await envoyer(`/whatsapp/numeros/${n.id}/supprimer`, { methode: 'POST' })
    if (r) {
      toast('Numéro supprimé')
      onChange()
      onClose()
    }
  }
  const enregistrer = async () => {
    const r = await envoyer(`/whatsapp/numeros/${n.id}`, {
      methode: 'PATCH',
      corps: { libelle: libelle.trim(), delai_min_s: min, delai_max_s: max },
    })
    if (r) {
      toast('Réglages enregistrés')
      onChange()
      onClose()
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={`Réglages · ${n.libelle}`}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" disabled={enCours || !libelle.trim()} onClick={enregistrer}>
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 text-[13px]">
        <label className="flex flex-col gap-1.5 font-medium">
          Nom
          <Input value={libelle} maxLength={80} onChange={(e) => setLibelle(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1.5">
          Délai aléatoire entre deux nouvelles conversations :{' '}
          <b>
            {min} à {max} s
          </b>
          <span className="flex gap-3">
            <input
              aria-label="Délai minimum"
              type="range"
              min={5}
              max={120}
              value={min}
              onChange={(e) => setMin(Math.min(Number(e.target.value), max))}
              className="flex-1 accent-[var(--navy)]"
            />
            <input
              aria-label="Délai maximum"
              type="range"
              min={5}
              max={300}
              value={max}
              onChange={(e) => setMax(Math.max(Number(e.target.value), min))}
              className="flex-1 accent-[var(--navy)]"
            />
          </span>
        </label>
        <div className="flex flex-col gap-2 border-t border-line pt-4">
          <b>Supprimer ce numéro</b>
          <span className="text-muted">
            Il se déconnecte de WhatsApp et disparaît de Konfirm. Ses conversations restent
            lisibles. Si tu le rajoutes plus tard, sa chauffe reprend depuis le début.
          </span>
          {confirmer ? (
            <span className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => setConfirmer(false)}>
                Garder le numéro
              </Button>
              <Button
                size="sm"
                variant="danger"
                disabled={enCours}
                onClick={() => void supprimer()}
              >
                <Trash2 size={14} />
                Oui, supprimer {n.numero}
              </Button>
            </span>
          ) : (
            <span>
              <Button size="sm" variant="danger" onClick={() => setConfirmer(true)}>
                <Trash2 size={14} />
                Supprimer ce numéro
              </Button>
            </span>
          )}
        </div>
        <MessageErreur texte={erreur} />
      </div>
    </Modal>
  )
}

export default function WhatsApp() {
  const { peut } = useSession()
  const toast = useToast()
  const gerer = peut('configuration.modifier')
  const liste = useDonnees<Liste>('/whatsapp/numeros')
  const { envoyer, erreur } = useEnvoi()
  const [connecter, setConnecter] = useState(false)
  const [reconnecter, setReconnecter] = useState<Numero | null>(null)
  const [reglages, setReglages] = useState<Numero | null>(null)
  const [aCouper, setACouper] = useState<Numero | null>(null)
  const S = liste.donnees?.numeros ?? []
  const boutiques = liste.donnees?.boutiques ?? []
  const actifs = S.filter((s) => s.statut === 'connecte').length
  const envoyes = S.reduce((a, s) => a + s.envoyes_aujourdhui, 0)
  const sansNumero = boutiques.filter((b) => b.connectes === 0)

  const pause = async (s: Numero, oui: boolean) => {
    if (await envoyer(`/whatsapp/numeros/${s.id}`, { methode: 'PATCH', corps: { pause: oui } })) {
      toast(oui ? 'Envois en pause sur ce numéro' : 'Envois repris')
      liste.recharger()
    }
  }
  const lever = async (s: Numero, r: Restriction) => {
    const url = `/whatsapp/numeros/${s.id}/restrictions/${r.id}/lever`
    if (await envoyer(url, { methode: 'POST' })) {
      toast('Envois relancés sur ce numéro')
      liste.recharger()
    }
  }
  const couper = async (s: Numero) => {
    if (await envoyer(`/whatsapp/numeros/${s.id}/deconnecter`, { methode: 'POST' })) {
      toast('Numéro déconnecté')
      liste.recharger()
    }
    setACouper(null)
  }

  return (
    <>
      <PageHeader
        title="Connexion WhatsApp"
        sub="Les numéros que l’agent utilise pour écrire aux clients. Connecte un numéro en scannant un QR code, comme WhatsApp Web."
        right={
          gerer && (
            <Button
              variant="primary"
              onClick={() => {
                setReconnecter(null)
                setConnecter(true)
              }}
            >
              <Plus size={15} />
              Connecter un numéro
            </Button>
          )
        }
      />
      <MessageErreur texte={liste.erreur ?? erreur} />
      {!liste.donnees && !liste.erreur && <Chargement />}

      <div className="grid gap-3.5 sm:grid-cols-3">
        <Card className="flex flex-col gap-1 p-4">
          <span className="text-xs font-medium text-muted">Numéros connectés</span>
          <span className="text-[26px] font-bold">
            {actifs} / {S.length}
          </span>
        </Card>
        <Card className="flex flex-col gap-1 p-4">
          <span className="text-xs font-medium text-muted">Messages envoyés sur 24 h</span>
          <span className="text-[26px] font-bold">{envoyes}</span>
          <span className="text-xs text-muted">
            Sans limite tant que le client répond : seuls les nouveaux clients sont limités
          </span>
        </Card>
        <Card className="flex flex-col gap-1 p-4">
          <span className="text-xs font-medium text-muted">Boutiques sans numéro actif</span>
          <span className={cx('text-[26px] font-bold', sansNumero.length > 0 && 'text-accent')}>
            {sansNumero.length}
          </span>
          {sansNumero.length > 0 && (
            <span className="text-xs text-muted">
              {sansNumero
                .slice(0, 4)
                .map((b) => b.nom)
                .join(', ')}
              {sansNumero.length > 4 ? '…' : ''} : leurs commandes attendent en « Nouvelle »
            </span>
          )}
        </Card>
      </div>

      {liste.donnees && S.length === 0 && (
        <Card>
          <Empty
            text={
              gerer
                ? 'Aucun numéro pour l’instant. Clique sur « Connecter un numéro ».'
                : 'Aucun numéro pour l’instant. Seuls le propriétaire et l’administrateur peuvent en connecter un.'
            }
          />
        </Card>
      )}

      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(360px,1fr))]">
        {S.map((s) => (
          <Card
            key={s.id}
            className={cx(
              'flex flex-col gap-4 p-5',
              s.statut === 'deconnecte' && 'border-red-500/40',
            )}
          >
            <div className="flex items-start gap-3">
              <span
                className={cx(
                  'flex h-11 w-11 items-center justify-center rounded-xl',
                  s.statut === 'connecte'
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                    : 'bg-surface2 text-muted',
                )}
              >
                <Smartphone size={20} />
              </span>
              <div className="flex flex-1 flex-col">
                <b>{s.libelle}</b>
                <span className="text-[13px]">{s.numero}</span>
                <span className="text-xs text-muted">
                  {s.mode === 'qr' ? 'connecté par QR code' : 'API officielle'}
                  {s.connecte_le ? ` · ${ago(Date.parse(s.connecte_le))}` : ''}
                </span>
              </div>
              <Etiquette className={STATUTS[s.statut].c}>{STATUTS[s.statut].l}</Etiquette>
            </div>
            {s.statut === 'deconnecte' && (
              <div className="flex items-center gap-2 rounded-xl bg-red-500/10 p-3 text-[13px] text-red-700 dark:text-red-300">
                <TriangleAlert size={16} />
                Session déconnectée. L’agent n’envoie plus rien sur ce numéro.
              </div>
            )}
            {s.envoi.restriction && (
              <Arret
                r={s.envoi.restriction}
                gerer={gerer}
                onLever={() => s.envoi.restriction && void lever(s, s.envoi.restriction)}
              />
            )}
            <div className="grid grid-cols-1 gap-3 text-[12.5px] sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <span className="text-muted">Envoyés sur 24 h</span>
                <b>{s.envoyes_aujourdhui}</b>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="flex flex-wrap items-baseline justify-between gap-x-2 text-muted">
                  Nouveaux clients sur 24 h
                  <b className="text-ink">
                    {s.envoi.nouveaux_24h} / {s.envoi.nouveaux_max}
                  </b>
                </span>
                <Barre v={s.envoi.nouveaux_24h} max={Math.max(s.envoi.nouveaux_max, 1)} alerte />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="flex flex-wrap items-baseline justify-between gap-x-2 text-muted">
                  Santé du numéro
                  <b
                    className={
                      s.sante > 80
                        ? 'text-emerald-600 dark:text-emerald-300'
                        : 'text-amber-600 dark:text-amber-300'
                    }
                  >
                    {s.sante} / 100
                  </b>
                </span>
                <Barre v={s.sante} max={100} />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="flex flex-wrap items-baseline justify-between gap-x-2 text-muted">
                  Chauffe du numéro
                  <b className="text-ink">
                    palier {s.envoi.palier} / {s.envoi.palier_max}
                  </b>
                </span>
                <Barre v={s.envoi.palier} max={s.envoi.palier_max} />
                <span className="text-xs text-muted">
                  {s.envoi.age_jours === null
                    ? 'Démarre à la première connexion'
                    : `Jour ${s.envoi.age_jours}${
                        s.envoi.prochain_palier_le
                          ? ` · palier suivant possible le ${quand(s.envoi.prochain_palier_le)}`
                          : ''
                      }`}
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-muted">Délai entre messages</span>
                <b>
                  {s.delai_min_s} à {s.delai_max_s} s, aléatoire
                </b>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-muted">En file d’envoi</span>
                <b>
                  {s.en_file} message{s.en_file > 1 ? 's' : ''} · {s.envoi.par_heure_max} nouveaux
                  clients par heure au plus
                </b>
              </div>
            </div>
            <div className="flex flex-col gap-1.5 text-[12.5px]">
              <span className="text-muted">Utilisé pour</span>
              <div className="flex flex-wrap items-center gap-1.5">
                <Etiquette className="bg-brandsoft text-brandink">{s.boutique}</Etiquette>
              </div>
            </div>
            {gerer && (
              <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                {s.statut === 'deconnecte' || s.statut === 'en_attente' ? (
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      setReconnecter(s)
                      setConnecter(true)
                    }}
                  >
                    <QrCode size={14} />
                    Reconnecter
                  </Button>
                ) : s.statut === 'pause' ? (
                  <Button size="sm" variant="primary" onClick={() => void pause(s, false)}>
                    <Play size={14} />
                    Reprendre
                  </Button>
                ) : (
                  <Button size="sm" onClick={() => void pause(s, true)}>
                    <Pause size={14} />
                    Mettre en pause
                  </Button>
                )}
                <Button size="sm" onClick={() => setReglages(s)}>
                  <Settings2 size={14} />
                  Réglages
                </Button>
                {s.statut !== 'deconnecte' && (
                  <Button size="sm" variant="danger" onClick={() => setACouper(s)}>
                    <Unplug size={14} />
                    Déconnecter
                  </Button>
                )}
              </div>
            )}
          </Card>
        ))}
      </div>

      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(360px,1fr))]">
        <Card className="flex flex-col gap-3 p-5">
          <CardHead
            title="Protection anti-blocage"
            sub="Appliquée à chaque envoi de l’agent sur un numéro connecté par QR code"
            right={<ShieldCheck size={18} className="text-emerald-600 dark:text-emerald-300" />}
          />
          {[
            [
              'Délais aléatoires et indicateur « en train d’écrire »',
              '45 à 120 s entre deux nouveaux clients, 8 à 30 s dans une conversation, jamais moins de 5 s. L’agent « tape » avant chaque message, au rythme d’un humain : plus le message est long, plus il tape longtemps, avec des pauses. Premiers messages de 8 h à 21 h à l’heure du client.',
            ],
            [
              'Chauffe progressive',
              'Rien d’automatique les premières 24 h : tu réponds à la main. Ensuite 5, 10, 20, 30, 40, 60 puis 80 nouveaux clients par jour au plus, selon l’âge du numéro. Les réponses aux clients qui écrivent n’ont pas de limite. Un palier par jour au plus.',
            ],
            [
              'Uniquement des clients qui ont commandé',
              'Pas de prospection, pas de premier message sur une commande de plus de 72 h, jamais deux fois le même texte en 24 h.',
            ],
            [
              'Arrêt automatique',
              'Si les clients répondent peu, disent stop ou si WhatsApp avertit, le numéro ralentit ou se repose 48 h, ses nouveaux clients passent sur un autre numéro, et tu es prévenu.',
            ],
          ].map(([t, d]) => (
            <div key={t} className="flex gap-2.5 text-[13px]">
              <CheckCircle2
                size={16}
                className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-300"
              />
              <span>
                <b>{t}</b>
                <span className="block text-xs text-muted">{d}</span>
              </span>
            </div>
          ))}
        </Card>
        <Card className="flex flex-col gap-3 p-5">
          <CardHead title="Comment l’agent choisit le numéro" />
          <p className="text-[13px] text-muted">
            Chaque numéro répond pour <b className="text-ink">une boutique</b>. Pour une commande,
            l’agent prend un numéro connecté de sa boutique ; s’il y en a plusieurs, celui qui a le
            plus de marge sur sa limite du jour, et passe au suivant dès 80 % de la limite. Le
            client garde ensuite le même numéro pour toute la conversation.
          </p>
          <p className="text-xs text-muted">
            Une session QR utilise un numéro WhatsApp classique : pas de boutons interactifs
            officiels. L’agent les remplace par des réponses courtes (« Réponds 1 pour confirmer, 2
            pour modifier »).
          </p>
        </Card>
      </div>

      {connecter && (
        <Connecter
          key={reconnecter?.id ?? 'nouveau'}
          ouvert
          onClose={() => {
            setConnecter(false)
            liste.recharger()
          }}
          boutiques={boutiques}
          reconnecter={reconnecter}
          onChange={liste.recharger}
        />
      )}
      {reglages && (
        <Reglages n={reglages} onClose={() => setReglages(null)} onChange={liste.recharger} />
      )}
      <Modal
        open={!!aCouper}
        onClose={() => setACouper(null)}
        title="Déconnecter ce numéro ?"
        footer={
          <>
            <Button onClick={() => setACouper(null)}>Annuler</Button>
            <Button variant="danger" onClick={() => aCouper && void couper(aCouper)}>
              Déconnecter
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-muted">
          L’agent arrêtera d’écrire depuis {aCouper?.numero}. Les conversations restent dans Konfirm
          ; tu pourras reconnecter le numéro en scannant un nouveau QR code.
        </p>
      </Modal>
    </>
  )
}

// Un arrêt posé par la protection anti-blocage. Seul l’arrêt « jusqu’à intervention » (erreur
// 401, 403, débit, session en échec) se relance à la main ; les autres se lèvent seuls.
function Arret({ r, gerer, onLever }: { r: Restriction; gerer: boolean; onLever: () => void }) {
  const grave = r.type === 'arret' || r.type === 'retrait' || r.type === 'repos'
  return (
    <div
      className={cx(
        'flex flex-col gap-2 rounded-xl p-3 text-[13px]',
        grave
          ? 'bg-red-500/10 text-red-700 dark:text-red-300'
          : 'bg-amber-500/10 text-amber-800 dark:text-amber-200',
      )}
    >
      <span className="flex items-start gap-2">
        <TriangleAlert size={16} className="mt-0.5 shrink-0" />
        <span>
          <b>{ARRETS[r.type] ?? r.type}</b>
          {r.fin ? ` jusqu’au ${quand(r.fin)}` : ' jusqu’à ton intervention'} :{' '}
          {MOTIFS[r.motif] ?? r.motif}.
          {!r.fin && ' Vérifie le numéro sur ton téléphone, puis relance les envois.'}
        </span>
      </span>
      {gerer && r.type === 'arret' && !r.fin && (
        <Button size="sm" className="self-start" onClick={onLever}>
          <Play size={14} />
          Relancer les envois
        </Button>
      )}
    </div>
  )
}
