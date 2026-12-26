// Configuration du business (J04), portage de Stores, Markets, Agencies, Forwarders et Config
// (Comptes, Intégrations) du prototype, sur les vraies données de l'API. Aucun calcul ici :
// les coûts appliqués par pays viennent de /config/couts-pays (packages/chiffres).
import {
  CheckCircle2,
  CircleDashed,
  FileSpreadsheet,
  Landmark,
  Megaphone,
  MessageCircle,
  Pencil,
  Plane,
  Plus,
  Ship,
  ShoppingBag,
  Smartphone,
  Truck,
  Users,
  Wallet,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Button,
  Card,
  CardHead,
  Empty,
  Input,
  Modal,
  PageHeader,
  Seg,
  Select,
  Toggle,
  cx,
} from '../components/ui'
import { Chargement, MessageErreur, francs, useDonnees, useEnvoi, versEntier } from '../lib/donnees'
import { useSession } from '../lib/session'
import { STATUTS, type Statut } from '../lib/statuts'
import { supabase } from '../lib/supabase'

// --- Types renvoyés par l'API ----------------------------------------------------

type Pays = {
  code: string
  nom: string
  devise: string
  fuseau: string
  indicatif: string
  deja_cree: boolean
}
type Marche = {
  id: string
  code: string
  nom: string
  actif: boolean
  langue: string
  devise: string
  taux_vers_xof: string
  fuseau: string
  indicatif: string
  villes: string[]
}
type CoutPays = {
  marche_id: string
  code: string
  livraison: number
  colis_refuse: number
  commission_pct: string
  source: 'agence' | 'marche' | 'aucun'
  agence_id: string | null
}
type Agence = {
  id: string
  marche_id: string
  marche: string
  nom: string
  type: 'agence' | 'equipe'
  contact: string | null
  delai_reversement_jours: number
  stockage_par_unite_mois: number
  livraison: number
  colis_refuse: number
  commission_pct: string
  frais_par_commande: number
  active: boolean
}
type Transitaire = {
  id: string
  nom: string
  pays_depart: string
  contact: string | null
  marches: string[]
  avion_prix_kg: number | null
  avion_jours: number | null
  bateau_prix_cbm: number | null
  bateau_jours: number | null
  note: string | null
}
type Boutique = {
  id: string
  nom: string
  initiales: string | null
  domaine_shopify: string
  marches: string[]
  etat: 'en_attente' | 'connectee' | 'a_reconnecter' | 'deconnectee'
  connectee_le: string | null
  deconnectee_le: string | null
}
type Compte = {
  id: string
  marche_id: string
  marche: string
  type: 'mobile_money' | 'banque'
  nom: string
  solde_ouverture: number
  defaut_payer: boolean
  defaut_recevoir: boolean
  ferme: boolean
}

const FCFA = new Set(['XOF', 'XAF'])
const nombre = (s: string) => s.replace(',', '.').trim()

function Code({ c }: { c: string }) {
  return (
    <span className="inline-flex h-[22px] min-w-[30px] items-center justify-center rounded-md bg-brandsoft px-1 text-[11px] font-bold text-brandink">
      {c}
    </span>
  )
}

function Champ({
  libelle,
  children,
  aide,
}: {
  libelle: string
  children: React.ReactNode
  aide?: string
}) {
  return (
    <label className="flex flex-col gap-1.5 text-[13px]">
      {libelle}
      {children}
      {aide && <span className="text-[11.5px] text-muted">{aide}</span>}
    </label>
  )
}

function Montant({
  valeur,
  onChange,
  libelle,
}: {
  valeur: string
  onChange: (v: string) => void
  libelle: string
}) {
  return (
    <Champ libelle={libelle}>
      <Input
        inputMode="numeric"
        className="tnum text-right"
        value={valeur}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
      />
    </Champ>
  )
}

// --- Marchés et coûts ---------------------------------------------------------------

export function Marches() {
  const { peut } = useSession()
  const modifiable = peut('configuration.modifier')
  const pays = useDonnees<Pays[]>('/config/pays')
  const marches = useDonnees<Marche[]>('/config/marches')
  const couts = useDonnees<CoutPays[]>('/config/couts-pays')
  const { envoyer, erreur } = useEnvoi()
  const [tarif, setTarif] = useState<Marche | null>(null)
  const [reglage, setReglage] = useState<Marche | null>(null)
  const tout = () => {
    pays.recharger()
    marches.recharger()
    couts.recharger()
  }
  const ajouter = async (code: string) => {
    if (await envoyer('/config/marches', { methode: 'POST', corps: { code } })) tout()
  }
  const basculer = async (m: Marche, actif: boolean) => {
    if (await envoyer(`/config/marches/${m.id}`, { methode: 'PATCH', corps: { actif } })) tout()
  }
  const restants = pays.donnees?.filter((p) => !p.deja_cree) ?? []
  const COLS = '1.5fr .7fr 1.3fr .7fr 2.2fr .6fr .9fr'
  return (
    <>
      <PageHeader
        title="Marchés et coûts"
        sub="Les pays où tu vends, et ce que coûte une commande livrée dans chacun. Un pays en pause disparaît des filtres et de la carte."
      />
      <MessageErreur texte={erreur ?? marches.erreur} />
      {modifiable && restants.length > 0 && (
        <Card className="flex flex-col gap-3 p-5">
          <CardHead
            title="Ajouter un pays"
            sub="Choisis les pays où tu vends. Devise, fuseau et indicatif se remplissent tout seuls."
          />
          <div className="flex flex-wrap gap-1.5">
            {restants.map((p) => (
              <button
                key={p.code}
                onClick={() => void ajouter(p.code)}
                className="inline-flex items-center gap-2 rounded-lg border border-line px-2.5 py-1.5 text-[12.5px] hover:border-brand hover:bg-brandsoft"
              >
                <Plus size={13} />
                {p.nom}
              </button>
            ))}
          </div>
        </Card>
      )}
      <Card className="overflow-hidden">
        {!marches.donnees && <Chargement />}
        {marches.donnees?.length === 0 && (
          <Empty text="Aucun pays pour l’instant : ajoute ceux où tu vends." />
        )}
        {marches.donnees && marches.donnees.length > 0 && (
          <div className="overflow-x-auto">
            <div className="min-w-[980px]">
              <div
                className="grid gap-3 border-b border-line bg-surface2 px-5 py-2.5"
                style={{ gridTemplateColumns: COLS }}
              >
                {[
                  'Pays',
                  'Devise',
                  'Fuseau',
                  'Indicatif',
                  'Coût d’une commande livrée',
                  'Actif',
                  '',
                ].map((h) => (
                  <span key={h} className="th">
                    {h}
                  </span>
                ))}
              </div>
              {marches.donnees.map((m) => {
                const c = couts.donnees?.find((x) => x.marche_id === m.id)
                return (
                  <div
                    key={m.id}
                    className={cx(
                      'grid items-center gap-3 border-b border-line px-5 py-3 text-[13px]',
                      !m.actif && 'opacity-50',
                    )}
                    style={{ gridTemplateColumns: COLS }}
                  >
                    <span className="flex items-center gap-2">
                      <Code c={m.code} />
                      {m.nom}
                    </span>
                    <span>
                      {m.devise}
                      {!FCFA.has(m.devise) && (
                        <span className="block text-[11px] text-muted">
                          1 {m.devise} = {m.taux_vers_xof} F
                        </span>
                      )}
                    </span>
                    <span className="text-muted">{m.fuseau}</span>
                    <span className="tnum">{m.indicatif}</span>
                    <span className="flex flex-col">
                      {c && c.source !== 'aucun' ? (
                        <>
                          <span className="tnum">
                            Livraison <b>{francs(c.livraison)}</b> · retour{' '}
                            <b>{francs(c.colis_refuse)}</b> · commission <b>{c.commission_pct} %</b>
                          </span>
                          <span className="text-[11.5px] text-muted">
                            {c.source === 'agence'
                              ? 'Tarifs de l’agence active'
                              : 'Tarifs du marché'}
                          </span>
                        </>
                      ) : (
                        <span className="text-warn">Coûts pas encore saisis</span>
                      )}
                    </span>
                    {modifiable ? (
                      <Toggle
                        on={m.actif}
                        onChange={(v) => void basculer(m, v)}
                        label={`Activer ${m.nom}`}
                      />
                    ) : (
                      <span>{m.actif ? 'Oui' : 'Non'}</span>
                    )}
                    {modifiable && (
                      <span className="flex gap-1">
                        <Button size="sm" onClick={() => setTarif(m)}>
                          Coûts
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Régler ${m.nom}`}
                          onClick={() => setReglage(m)}
                        >
                          <Pencil size={13} />
                        </Button>
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </Card>
      <p className="text-[12.5px] text-muted">
        Une agence active dans un pays remplace ses tarifs, et ses frais par commande s’ajoutent à
        la livraison (
        <Link to="/agences" className="font-semibold text-brandink hover:underline">
          Agences de livraison
        </Link>
        ).
      </p>
      {tarif && <FormTarif marche={tarif} onClose={() => setTarif(null)} onFait={tout} />}
      {reglage && <FormMarche marche={reglage} onClose={() => setReglage(null)} onFait={tout} />}
    </>
  )
}

function FormTarif({
  marche,
  onClose,
  onFait,
}: {
  marche: Marche
  onClose: () => void
  onFait: () => void
}) {
  const { envoyer, enCours, erreur } = useEnvoi()
  const [v, setV] = useState({
    livraison: '',
    colis_refuse: '',
    commission_pct: '0',
    valide_depuis: new Date().toISOString().slice(0, 10),
  })
  const go = async () => {
    const ok = await envoyer('/config/couts-marche', {
      methode: 'POST',
      corps: {
        marche_id: marche.id,
        livraison: versEntier(v.livraison),
        colis_refuse: versEntier(v.colis_refuse),
        commission_pct: nombre(v.commission_pct) || '0',
        valide_depuis: v.valide_depuis,
      },
    })
    if (ok) {
      onFait()
      onClose()
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={`Coûts · ${marche.nom}`}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" disabled={enCours || !v.livraison} onClick={() => void go()}>
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Montant
          libelle="Livraison par commande livrée (F)"
          valeur={v.livraison}
          onChange={(x) => setV({ ...v, livraison: x })}
        />
        <Montant
          libelle="Coût d’un colis refusé (F)"
          valeur={v.colis_refuse}
          onChange={(x) => setV({ ...v, colis_refuse: x })}
        />
        <Champ libelle="Commission (% de l’encaissé)">
          <Input
            inputMode="decimal"
            className="tnum text-right"
            value={v.commission_pct}
            onChange={(e) => setV({ ...v, commission_pct: e.target.value })}
          />
        </Champ>
        <Champ
          libelle="Valable à partir du"
          aide="L’ancien tarif reste pour les commandes d’avant."
        >
          <Input
            type="date"
            value={v.valide_depuis}
            onChange={(e) => setV({ ...v, valide_depuis: e.target.value })}
          />
        </Champ>
      </div>
      <div className="pt-3">
        <MessageErreur texte={erreur} />
      </div>
    </Modal>
  )
}

function FormMarche({
  marche,
  onClose,
  onFait,
}: {
  marche: Marche
  onClose: () => void
  onFait: () => void
}) {
  const { envoyer, enCours, erreur } = useEnvoi()
  const [langue, setLangue] = useState(marche.langue)
  const [taux, setTaux] = useState(marche.taux_vers_xof)
  const [villes, setVilles] = useState(marche.villes.join(', '))
  const go = async () => {
    const corps: Record<string, unknown> = {
      langue,
      villes: villes
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
    }
    if (!FCFA.has(marche.devise)) corps.taux_vers_xof = nombre(taux)
    if (await envoyer(`/config/marches/${marche.id}`, { methode: 'PATCH', corps })) {
      onFait()
      onClose()
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={`Réglages · ${marche.nom}`}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" disabled={enCours} onClick={() => void go()}>
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Champ libelle="Langue de l’agent">
          <Select
            label="Langue"
            value={langue}
            onChange={setLangue}
            options={[
              ['fr', 'Français'],
              ['en', 'Anglais'],
            ]}
          />
        </Champ>
        {!FCFA.has(marche.devise) && (
          <Champ
            libelle={`Taux : 1 ${marche.devise} vaut combien de F CFA ?`}
            aide="Taux fixe que tu saisis (pas de mise à jour automatique en V1)."
          >
            <Input inputMode="decimal" value={taux} onChange={(e) => setTaux(e.target.value)} />
          </Champ>
        )}
        <Champ libelle="Villes livrées" aide="Séparées par des virgules.">
          <Input
            value={villes}
            onChange={(e) => setVilles(e.target.value)}
            placeholder="Abidjan, Bouaké, Yamoussoukro"
          />
        </Champ>
        <MessageErreur texte={erreur} />
      </div>
    </Modal>
  )
}

// --- Boutiques -------------------------------------------------------------------------
// Connexion Shopify (J05) : le marchand tape l'adresse de sa boutique, accepte sur Shopify, et
// revient ici avec ?shopify=<résultat>. Les commandes reçues arrivent en temps réel.

type ProduitSansFiche = {
  id: string
  nom: string
  produit_shopify: string | null
  prix_vente: number | null
  boutique: string
  commandes: number
  cree_le: string
}
type CommandeRecue = {
  id: string
  numero: string | null
  statut: Statut
  motif: string | null
  montant: number
  unites: number
  ville: string | null
  recue_le: string
  boutique: string
  produit: string
  a_completer: boolean
  client: string | null
  telephone_valide: boolean
  pays: string | null
}

const ETATS: Record<Boutique['etat'], { texte: string; cls: string }> = {
  en_attente: { texte: 'Pas encore connectée à Shopify', cls: 'text-muted' },
  connectee: { texte: 'Connectée', cls: 'text-pos' },
  a_reconnecter: { texte: 'À reconnecter : Shopify a refusé le jeton', cls: 'text-warn' },
  deconnectee: { texte: 'Déconnectée : l’app a été désinstallée', cls: 'text-neg' },
}

const RETOURS: Record<string, { ok: boolean; texte: string }> = {
  connectee: {
    ok: true,
    texte: 'Boutique connectée. Les prochaines commandes arrivent ici toutes seules.',
  },
  autorisations: {
    ok: false,
    texte:
      'Connexion refusée : Konfirm a besoin de lire tes commandes et tes produits. Relance la connexion et accepte toutes les autorisations demandées sur Shopify.',
  },
  deja_reliee: {
    ok: false,
    texte: 'Cette boutique Shopify est déjà reliée à une autre organisation Konfirm.',
  },
  webhooks: {
    ok: false,
    texte:
      'Boutique connectée, mais Shopify n’a pas accepté les webhooks. Clique sur « Reconnecter » pour réessayer.',
  },
  erreur: { ok: false, texte: 'Shopify n’a pas répondu. Réessaie dans un instant.' },
}

type ImportHistorique = {
  boutique_id: string
  limite_60_jours: boolean
  id: string | null
  du: string | null
  au: string | null
  etat: 'en_attente' | 'en_cours' | 'fini' | 'erreur' | null
  lignes: number
  total: number | null
  erreur: string | null
}

const jour = (d: string) => new Date(d).toLocaleDateString('fr-FR')

const heure = (d: string) =>
  new Date(d).toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })

export function Boutiques() {
  const { peut } = useSession()
  const boutiques = useDonnees<Boutique[]>('/config/boutiques')
  const marches = useDonnees<Marche[]>('/config/marches')
  const [edit, setEdit] = useState<Boutique | null>(null)
  const [connexion, setConnexion] = useState<string | null>(null)
  const [params, setParams] = useSearchParams()
  const retour = RETOURS[params.get('shopify') ?? '']
  const gerer = peut('configuration.modifier')
  const historique = useDonnees<ImportHistorique[]>('/shopify/historique')
  const actif = historique.donnees?.some((h) => h.etat === 'en_attente' || h.etat === 'en_cours')
  const rechargerHistorique = historique.recharger
  // Barre de progression : relue toutes les 3 s tant qu'un import tourne.
  useEffect(() => {
    if (!actif) return
    const minuterie = window.setInterval(rechargerHistorique, 3000)
    return () => window.clearInterval(minuterie)
  }, [actif, rechargerHistorique])
  return (
    <>
      <PageHeader
        title="Boutiques"
        sub="Tes boutiques Shopify et les pays qu’elles servent. Une fois connectée, chaque commande passée sur la boutique arrive ici en quelques secondes."
        right={
          gerer && (
            <Button variant="primary" onClick={() => setConnexion('')}>
              <Plus size={15} />
              Connecter Shopify
            </Button>
          )
        }
      />
      {retour && (
        <p
          role={retour.ok ? 'status' : 'alert'}
          className={cx(
            'flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-[13px]',
            retour.ok ? 'bg-pos/10 text-pos' : 'bg-neg/10 text-neg',
          )}
        >
          {retour.texte}
          <button
            type="button"
            className="text-[12px] font-semibold underline"
            onClick={() => setParams({})}
          >
            Fermer
          </button>
        </p>
      )}
      <MessageErreur texte={boutiques.erreur} />
      {!boutiques.donnees && <Chargement />}
      {boutiques.donnees?.length === 0 && (
        <Card>
          <Empty
            text={
              gerer
                ? 'Aucune boutique pour l’instant. Clique sur « Connecter Shopify ».'
                : 'Aucune boutique pour l’instant. Seuls le propriétaire et l’administrateur peuvent en connecter une.'
            }
          />
        </Card>
      )}
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(300px,1fr))]">
        {boutiques.donnees?.map((b) => (
          <Card key={b.id} className="flex flex-col gap-3 p-5">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brandsoft font-bold text-brandink">
                {b.initiales || b.nom.slice(0, 2).toUpperCase()}
              </span>
              <div className="flex min-w-0 flex-1 flex-col">
                <b className="truncate">{b.nom}</b>
                <span className="truncate text-xs text-muted">{b.domaine_shopify}</span>
              </div>
              {gerer && (
                <Button size="sm" aria-label={`Modifier ${b.nom}`} onClick={() => setEdit(b)}>
                  <Pencil size={13} />
                </Button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {b.marches.length ? (
                b.marches.map((m) => <Code key={m} c={m} />)
              ) : (
                <span className="text-[12px] text-muted">
                  Aucun pays choisi : clique sur le crayon pour les ajouter
                </span>
              )}
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className={cx('text-[12.5px]', ETATS[b.etat].cls)}>
                {ETATS[b.etat].texte}
                {b.etat === 'connectee' && b.connectee_le
                  ? ` le ${new Date(b.connectee_le).toLocaleDateString('fr-FR')}`
                  : ''}
              </span>
              {gerer && b.etat !== 'connectee' && (
                <Button size="sm" onClick={() => setConnexion(b.domaine_shopify)}>
                  {b.etat === 'en_attente' ? 'Connecter' : 'Reconnecter'}
                </Button>
              )}
            </div>
            {b.etat === 'connectee' && (
              <HistoriqueBoutique
                h={historique.donnees?.find((h) => h.boutique_id === b.id)}
                gerer={gerer}
                onRelance={rechargerHistorique}
              />
            )}
          </Card>
        ))}
      </div>
      <CommandesRecues />
      <ProduitsSansFiche />
      {edit && (
        <FormBoutique
          b={edit}
          codes={(marches.donnees ?? []).filter((m) => m.actif).map((m) => [m.code, m.nom])}
          onClose={() => setEdit(null)}
          onFait={boutiques.recharger}
        />
      )}
      {connexion !== null && (
        <ConnecterShopify domaineInitial={connexion} onClose={() => setConnexion(null)} />
      )}
    </>
  )
}

const ETATS_IMPORT = {
  en_attente: 'Import de l’historique en attente…',
  en_cours: 'Import de l’historique en cours',
  fini: 'Historique importé',
  erreur: 'Import arrêté',
}

function HistoriqueBoutique({
  h,
  gerer,
  onRelance,
}: {
  h: ImportHistorique | undefined
  gerer: boolean
  onRelance: () => void
}) {
  const { envoyer, enCours, erreur } = useEnvoi()
  if (!h) return null
  const tourne = h.etat === 'en_attente' || h.etat === 'en_cours'
  const part = h.etat === 'fini' ? 1 : h.total ? Math.min(1, h.lignes / h.total) : tourne ? 0.04 : 0
  const relancer = async () => {
    if (await envoyer(`/shopify/boutiques/${h.boutique_id}/historique`, { methode: 'POST' }))
      onRelance()
  }
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line p-3 text-[12.5px]">
      <div className="flex items-center justify-between gap-2">
        <b>{h.etat ? ETATS_IMPORT[h.etat] : 'Historique pas encore importé'}</b>
        {h.etat && h.etat !== 'erreur' && (
          <span className="text-muted">
            {h.lignes.toLocaleString('fr-FR')}
            {h.total !== null ? ` / ${h.total.toLocaleString('fr-FR')}` : ''} commandes
          </span>
        )}
      </div>
      {h.etat && (
        <div
          role="progressbar"
          aria-label="Progression de l’import"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(part * 100)}
          className="h-3 overflow-hidden rounded-full bg-line"
        >
          <div className="kroad relative h-3" style={{ width: `${Math.round(part * 100)}%` }} />
        </div>
      )}
      {h.du && h.au && (
        <span className="text-muted">
          Du {jour(h.du)} au {jour(h.au)} · les commandes suivantes arrivent en direct
        </span>
      )}
      {h.limite_60_jours && (
        <span className="text-warn">
          Historique limité à 60 jours : Shopify n’a pas encore accordé l’accès à tout l’historique.
        </span>
      )}
      {h.etat === 'erreur' && h.erreur && <span className="text-neg">{h.erreur}</span>}
      <MessageErreur texte={erreur} />
      {gerer && !tourne && (
        <div>
          <Button size="sm" disabled={enCours} onClick={() => void relancer()}>
            {h.etat === 'erreur' ? 'Reprendre l’import' : 'Relancer l’import'}
          </Button>
        </div>
      )}
    </div>
  )
}

function ConnecterShopify({
  domaineInitial,
  onClose,
}: {
  domaineInitial: string
  onClose: () => void
}) {
  const { envoyer, enCours, erreur } = useEnvoi()
  const [domaine, setDomaine] = useState(domaineInitial)
  const go = async () => {
    const r = await envoyer<{ adresse: string }>('/shopify/connexion', {
      methode: 'POST',
      corps: { domaine: domaine.trim() },
    })
    // Direction Shopify : le marchand y accepte les autorisations, puis revient ici.
    if (r) window.location.assign(r.adresse)
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Connecter Shopify"
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" disabled={enCours || !domaine.trim()} onClick={() => void go()}>
            Continuer sur Shopify
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Champ
          libelle="Adresse de ta boutique"
          aide="L’adresse en .myshopify.com, visible dans Shopify > Paramètres > Domaines."
        >
          <Input
            autoFocus
            value={domaine}
            onChange={(e) => setDomaine(e.target.value)}
            placeholder="ma-boutique.myshopify.com"
          />
        </Champ>
        <p className="text-[12.5px] text-muted">
          Shopify va te demander d’autoriser Konfirm à lire tes commandes et tes produits. Accepte,
          et tu reviens ici avec ta boutique connectée. Les webhooks se créent tout seuls.
        </p>
        <MessageErreur texte={erreur} />
      </div>
    </Modal>
  )
}

// Dernières commandes reçues, poussées par Supabase Realtime (la RLS filtre ce que l'on voit).
function CommandesRecues() {
  const { peut } = useSession()
  const autorise = peut('commandes.voir')
  const commandes = useDonnees<CommandeRecue[]>(autorise ? '/commandes/recentes' : null)
  const { recharger } = commandes
  useEffect(() => {
    if (!supabase || !autorise) return
    const client = supabase
    const canal = client
      .channel('commandes-recues')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'commandes' }, () =>
        recharger(),
      )
      .subscribe()
    return () => {
      void client.removeChannel(canal)
    }
  }, [autorise, recharger])
  if (!autorise) return null
  return (
    <Card className="flex flex-col gap-3 p-5">
      <CardHead
        title="Dernières commandes reçues"
        sub="Elles arrivent toutes seules, sans recharger la page."
      />
      <MessageErreur texte={commandes.erreur} />
      {commandes.donnees?.length === 0 && (
        <Empty text="Aucune commande reçue pour l’instant. Passe une commande sur ta boutique pour essayer." />
      )}
      {!!commandes.donnees?.length && (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="text-left text-[11.5px] text-muted">
              <tr>
                <th className="py-1.5 pr-3 font-medium">Reçue</th>
                <th className="py-1.5 pr-3 font-medium">Commande</th>
                <th className="py-1.5 pr-3 font-medium">Client</th>
                <th className="py-1.5 pr-3 font-medium">Produit</th>
                <th className="py-1.5 pr-3 font-medium">Pays</th>
                <th className="py-1.5 pr-3 text-right font-medium">Montant</th>
                <th className="py-1.5 font-medium">Statut</th>
              </tr>
            </thead>
            <tbody>
              {commandes.donnees.map((c) => (
                <tr key={c.id} className="border-t border-line">
                  <td className="py-2 pr-3 text-muted">{heure(c.recue_le)}</td>
                  <td className="py-2 pr-3">
                    <b>{c.numero ?? '—'}</b>
                    <span className="block text-[11.5px] text-muted">{c.boutique}</span>
                  </td>
                  <td className="py-2 pr-3">
                    {c.client ?? '—'}
                    <span className="block text-[11.5px] text-muted">{c.ville ?? ''}</span>
                  </td>
                  <td className="py-2 pr-3">
                    {c.produit}
                    {c.a_completer && (
                      <span className="block text-[11.5px] text-warn">Produit sans fiche</span>
                    )}
                  </td>
                  <td className="py-2 pr-3">
                    {c.pays ? <Code c={c.pays} /> : <span className="text-muted">Inconnu</span>}
                  </td>
                  <td className="py-2 pr-3 text-right font-semibold">{francs(c.montant)}</td>
                  <td className="py-2">
                    <span
                      className={cx(
                        'rounded-md px-1.5 py-0.5 text-[11.5px] font-semibold',
                        STATUTS[c.statut].cls,
                      )}
                    >
                      {STATUTS[c.statut].label}
                    </span>
                    {c.motif === 'numero_invalide' && (
                      <span className="block text-[11.5px] text-neg">Numéro invalide</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

// File « Produits reçus sans fiche » : produits créés tout seuls depuis une commande Shopify.
// Leur fiche (niche, prix d'achat) se complète avec l'écran Produits (M8).
function ProduitsSansFiche() {
  const { peut } = useSession()
  const autorise = peut('produits.voir')
  const produits = useDonnees<ProduitSansFiche[]>(autorise ? '/produits/a-completer' : null)
  if (!autorise || !produits.donnees?.length) return null
  return (
    <Card className="flex flex-col gap-3 p-5">
      <CardHead
        title={`Produits reçus sans fiche · ${produits.donnees.length}`}
        sub="Konfirm les a créés depuis tes commandes Shopify. Il manque leur niche et leur prix d’achat pour calculer ta marge."
      />
      <div className="flex flex-col">
        {produits.donnees.map((p) => (
          <div
            key={p.id}
            className="flex items-center justify-between gap-3 border-t border-line py-2 text-[13px] first:border-t-0"
          >
            <div className="flex min-w-0 flex-col">
              <b className="truncate">{p.nom}</b>
              <span className="text-[11.5px] text-muted">
                {p.boutique} · n° Shopify {p.produit_shopify ?? '—'}
              </span>
            </div>
            <span className="shrink-0 text-right text-[12px] text-muted">
              {francs(p.prix_vente)}
              <span className="block">
                {p.commandes} commande{p.commandes > 1 ? 's' : ''}
              </span>
            </span>
          </div>
        ))}
      </div>
    </Card>
  )
}

function FormBoutique({
  b,
  codes,
  onClose,
  onFait,
}: {
  b: Boutique
  codes: string[][]
  onClose: () => void
  onFait: () => void
}) {
  const { envoyer, enCours, erreur } = useEnvoi()
  const [nom, setNom] = useState(b.nom)
  const [initiales, setInitiales] = useState(b.initiales ?? '')
  const [choix, setChoix] = useState<string[]>(b.marches)
  const go = async () => {
    // L'adresse Shopify ne change pas : elle vient de la connexion à Shopify.
    const corps = {
      nom: nom.trim(),
      initiales: initiales.trim().toUpperCase() || null,
      marches: choix,
    }
    if (await envoyer(`/config/boutiques/${b.id}`, { methode: 'PATCH', corps })) {
      onFait()
      onClose()
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={`Modifier ${b.nom}`}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" disabled={enCours || !nom.trim()} onClick={() => void go()}>
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-[1fr_110px]">
          <Champ libelle="Nom">
            <Input
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              placeholder="Kola Nutrition"
            />
          </Champ>
          <Champ libelle="Initiales">
            <Input
              maxLength={4}
              value={initiales}
              onChange={(e) => setInitiales(e.target.value)}
              placeholder="KN"
            />
          </Champ>
        </div>
        <Champ libelle="Domaine Shopify">
          <Input value={b.domaine_shopify} disabled />
        </Champ>
        <div className="flex flex-col gap-1.5 text-[13px]">
          Pays servis
          <div className="flex flex-wrap gap-1.5">
            {codes.length === 0 && (
              <span className="text-[12px] text-muted">
                Ajoute d’abord tes pays dans Marchés et coûts.
              </span>
            )}
            {codes.map(([c, n]) => {
              const on = choix.includes(c ?? '')
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setChoix(on ? choix.filter((x) => x !== c) : [...choix, c ?? ''])}
                  className={cx(
                    'rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold ring-1 ring-inset',
                    on ? 'bg-brand text-white ring-brand' : 'ring-line hover:bg-surface2',
                  )}
                >
                  {n}
                </button>
              )
            })}
          </div>
        </div>
        <MessageErreur texte={erreur} />
      </div>
    </Modal>
  )
}

// --- Agences de livraison --------------------------------------------------------------

export function Agences() {
  const { peut } = useSession()
  const agences = useDonnees<Agence[]>('/config/agences')
  const marches = useDonnees<Marche[]>('/config/marches')
  const [edit, setEdit] = useState<Agence | 'nouvelle' | null>(null)
  const actifs = (marches.donnees ?? []).filter((m) => m.actif)
  const sansAgence = actifs.filter(
    (m) => !(agences.donnees ?? []).some((a) => a.active && a.marche_id === m.id),
  )
  return (
    <>
      <PageHeader
        title="Agences de livraison"
        sub="Les agences (ou tes livreurs maison) qui livrent dans chaque pays, avec leurs tarifs. Une agence travaille dans un seul pays : si elle couvre plusieurs pays, crée-la une fois par pays."
        right={
          peut('configuration.modifier') && (
            <Button variant="primary" onClick={() => setEdit('nouvelle')} disabled={!actifs.length}>
              <Plus size={15} />
              Nouvelle agence
            </Button>
          )
        }
      />
      <MessageErreur texte={agences.erreur} />
      {agences.donnees && sansAgence.length > 0 && (
        <p className="rounded-xl bg-warn/10 p-3 text-[13px] text-warn">
          Pas d’agence active pour {sansAgence.map((m) => m.nom).join(', ')} : les coûts de «
          Marchés et coûts » sont utilisés pour ces pays.
        </p>
      )}
      {!agences.donnees && <Chargement />}
      {agences.donnees?.length === 0 && (
        <Card>
          <Empty text="Aucune agence pour l’instant." />
        </Card>
      )}
      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {agences.donnees?.map((a) => (
          <div
            key={a.id}
            className={cx(
              'flex flex-col gap-3.5 rounded-2xl border border-line bg-surface p-4',
              !a.active && 'opacity-55',
            )}
          >
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-c1/10 text-c1">
                {a.type === 'equipe' ? <Users size={20} /> : <Truck size={20} />}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <b className="truncate text-[15px]">{a.nom}</b>
                <span className="text-[12px] text-muted">
                  {a.type === 'equipe' ? 'Livreurs de l’équipe' : 'Agence de livraison'} · reverse
                  sous {a.delai_reversement_jours} j{a.contact && ` · ${a.contact}`}
                </span>
              </span>
              {peut('configuration.modifier') && (
                <Button size="sm" onClick={() => setEdit(a)}>
                  Modifier
                </Button>
              )}
            </div>
            <span className="flex items-center gap-2 text-[13px]">
              <Code c={a.marche} />
              {a.active ? 'Active' : 'En pause'}
            </span>
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-line text-[12px]">
              {[
                ['Livraison / commande', francs(a.livraison + a.frais_par_commande)],
                ['Colis refusé', francs(a.colis_refuse)],
                ['Commission', `${a.commission_pct} %`],
                ['Stockage / unité / mois', francs(a.stockage_par_unite_mois)],
              ].map(([l, v]) => (
                <span key={l} className="flex flex-col gap-0.5 bg-surface px-2.5 py-1.5">
                  <span className="text-[10.5px] text-muted">{l}</span>
                  <b className="tnum">{v}</b>
                </span>
              ))}
            </div>
            {a.frais_par_commande > 0 && (
              <span className="text-[12px] text-muted">
                dont {francs(a.frais_par_commande)} de frais par commande, ajoutés à la livraison de{' '}
                {francs(a.livraison)}
              </span>
            )}
          </div>
        ))}
      </div>
      {edit && (
        <FormAgence
          a={edit === 'nouvelle' ? null : edit}
          marches={actifs}
          onClose={() => setEdit(null)}
          onFait={agences.recharger}
        />
      )}
    </>
  )
}

function FormAgence({
  a,
  marches,
  onClose,
  onFait,
}: {
  a: Agence | null
  marches: Marche[]
  onClose: () => void
  onFait: () => void
}) {
  const { envoyer, enCours, erreur } = useEnvoi()
  const [v, setV] = useState({
    marche_id: a?.marche_id ?? marches[0]?.id ?? '',
    nom: a?.nom ?? '',
    type: a?.type ?? ('agence' as 'agence' | 'equipe'),
    contact: a?.contact ?? '',
    livraison: String(a?.livraison ?? ''),
    colis_refuse: String(a?.colis_refuse ?? ''),
    commission_pct: a?.commission_pct ?? '0',
    frais_par_commande: String(a?.frais_par_commande ?? 0),
    stockage_par_unite_mois: String(a?.stockage_par_unite_mois ?? 0),
    delai_reversement_jours: String(a?.delai_reversement_jours ?? 7),
    active: a?.active ?? true,
  })
  const go = async () => {
    const corps: Record<string, unknown> = {
      nom: v.nom.trim(),
      type: v.type,
      contact: v.contact.trim() || null,
      livraison: versEntier(v.livraison),
      colis_refuse: versEntier(v.colis_refuse),
      commission_pct: nombre(v.commission_pct) || '0',
      frais_par_commande: versEntier(v.frais_par_commande),
      stockage_par_unite_mois: versEntier(v.stockage_par_unite_mois),
      delai_reversement_jours: versEntier(v.delai_reversement_jours),
      active: v.active,
    }
    const ok = a
      ? await envoyer(`/config/agences/${a.id}`, { methode: 'PATCH', corps })
      : await envoyer('/config/agences', {
          methode: 'POST',
          corps: { ...corps, marche_id: v.marche_id },
        })
    if (ok) {
      onFait()
      onClose()
    }
  }
  const m = (k: keyof typeof v) => (x: string) => setV({ ...v, [k]: x })
  return (
    <Modal
      open
      onClose={onClose}
      width="max-w-2xl"
      title={a ? `Modifier ${a.nom}` : 'Nouvelle agence de livraison'}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button
            variant="primary"
            disabled={enCours || !v.nom.trim() || !v.marche_id}
            onClick={() => void go()}
          >
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3.5">
        <div className="grid gap-3 sm:grid-cols-2">
          <Champ libelle="Nom">
            <Input
              value={v.nom}
              onChange={(e) => m('nom')(e.target.value)}
              placeholder="ex. ML Ship Africa"
            />
          </Champ>
          <Champ libelle="Pays">
            {a ? (
              <span className="flex h-10 items-center gap-2">
                <Code c={a.marche} />
              </span>
            ) : (
              <Select
                label="Pays"
                value={v.marche_id}
                onChange={m('marche_id')}
                options={marches.map((x) => [x.id, x.nom])}
              />
            )}
          </Champ>
          <Champ libelle="Type">
            <Seg
              value={v.type}
              onChange={(t) => setV({ ...v, type: t })}
              items={[
                ['agence', 'Agence'],
                ['equipe', 'Livreurs maison'],
              ]}
            />
          </Champ>
          <Champ libelle="Contact">
            <Input
              value={v.contact}
              onChange={(e) => m('contact')(e.target.value)}
              placeholder="téléphone ou e-mail"
            />
          </Champ>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Montant
            libelle="Livraison / commande (F)"
            valeur={v.livraison}
            onChange={m('livraison')}
          />
          <Montant
            libelle="Colis refusé (F)"
            valeur={v.colis_refuse}
            onChange={m('colis_refuse')}
          />
          <Champ libelle="Commission (%)">
            <Input
              inputMode="decimal"
              className="tnum text-right"
              value={v.commission_pct}
              onChange={(e) => m('commission_pct')(e.target.value)}
            />
          </Champ>
          <Montant
            libelle="Frais par commande (F)"
            valeur={v.frais_par_commande}
            onChange={m('frais_par_commande')}
          />
          <Montant
            libelle="Stockage / unité / mois (F)"
            valeur={v.stockage_par_unite_mois}
            onChange={m('stockage_par_unite_mois')}
          />
          <Montant
            libelle="Reverse sous (jours)"
            valeur={v.delai_reversement_jours}
            onChange={m('delai_reversement_jours')}
          />
        </div>
        <span className="flex items-center justify-between rounded-xl border border-line px-3 py-2.5 text-[13px]">
          Agence active (ses tarifs remplacent ceux du marché)
          <Toggle on={v.active} onChange={(x) => setV({ ...v, active: x })} label="Agence active" />
        </span>
        <MessageErreur texte={erreur} />
      </div>
    </Modal>
  )
}

// --- Transitaires ---------------------------------------------------------------------------

const DEPARTS = ['Chine', 'Dubaï', 'Turquie', 'Europe', 'Inde', 'Autre']

export function Transitaires() {
  const { peut } = useSession()
  const liste = useDonnees<Transitaire[]>('/config/transitaires')
  const marches = useDonnees<Marche[]>('/config/marches')
  const [edit, setEdit] = useState<Transitaire | 'nouveau' | null>(null)
  return (
    <>
      <PageHeader
        title="Transitaires"
        sub="Ceux qui font venir le stock jusqu’au pays. Leurs tarifs calculent le coût de transit ; leurs délais disent si une expédition est en retard."
        right={
          peut('configuration.modifier') && (
            <Button variant="primary" onClick={() => setEdit('nouveau')}>
              <Plus size={15} />
              Ajouter un transitaire
            </Button>
          )
        }
      />
      <MessageErreur texte={liste.erreur} />
      {!liste.donnees && <Chargement />}
      {liste.donnees?.length === 0 && (
        <Card>
          <Empty text="Aucun transitaire pour l’instant." />
        </Card>
      )}
      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {liste.donnees?.map((f) => (
          <div
            key={f.id}
            className="flex flex-col gap-3.5 rounded-2xl border border-line bg-surface p-4"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="flex flex-col">
                <b className="text-[15px]">{f.nom}</b>
                <span className="text-[12px] text-muted">
                  Depuis {f.pays_depart}
                  {f.contact && ` · ${f.contact}`}
                </span>
              </span>
              {peut('configuration.modifier') && (
                <Button size="sm" aria-label={`Modifier ${f.nom}`} onClick={() => setEdit(f)}>
                  <Pencil size={13} />
                </Button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-line text-[12.5px]">
              <span className="flex flex-col gap-0.5 bg-surface p-2.5">
                <span className="flex items-center gap-1.5 text-muted">
                  <Plane size={13} />
                  Avion
                </span>
                {f.avion_prix_kg !== null ? (
                  <>
                    <b className="tnum text-[15px]">{francs(f.avion_prix_kg)} / kg</b>
                    <span className="text-muted">{f.avion_jours ?? '—'} jours</span>
                  </>
                ) : (
                  <span className="text-muted">non proposé</span>
                )}
              </span>
              <span className="flex flex-col gap-0.5 bg-surface p-2.5">
                <span className="flex items-center gap-1.5 text-muted">
                  <Ship size={13} />
                  Bateau
                </span>
                {f.bateau_prix_cbm !== null ? (
                  <>
                    <b className="tnum text-[15px]">{francs(f.bateau_prix_cbm)} / CBM</b>
                    <span className="text-muted">{f.bateau_jours ?? '—'} jours</span>
                  </>
                ) : (
                  <span className="text-muted">non proposé</span>
                )}
              </span>
            </div>
            <div className="flex flex-wrap gap-1">
              {f.marches.map((m) => (
                <Code key={m} c={m} />
              ))}
            </div>
            {f.note && <p className="text-[12px] text-muted">{f.note}</p>}
          </div>
        ))}
      </div>
      {edit && (
        <FormTransitaire
          f={edit === 'nouveau' ? null : edit}
          codes={(marches.donnees ?? []).map((m) => [m.code, m.nom])}
          onClose={() => setEdit(null)}
          onFait={liste.recharger}
        />
      )}
    </>
  )
}

function FormTransitaire({
  f,
  codes,
  onClose,
  onFait,
}: {
  f: Transitaire | null
  codes: string[][]
  onClose: () => void
  onFait: () => void
}) {
  const { envoyer, enCours, erreur } = useEnvoi()
  const [v, setV] = useState({
    nom: f?.nom ?? '',
    pays_depart: f?.pays_depart ?? 'Chine',
    contact: f?.contact ?? '',
    marches: f?.marches ?? [],
    avion: f ? f.avion_prix_kg !== null : true,
    avion_prix_kg: String(f?.avion_prix_kg ?? ''),
    avion_jours: String(f?.avion_jours ?? ''),
    bateau: f ? f.bateau_prix_cbm !== null : false,
    bateau_prix_cbm: String(f?.bateau_prix_cbm ?? ''),
    bateau_jours: String(f?.bateau_jours ?? ''),
    note: f?.note ?? '',
  })
  const go = async () => {
    const corps = {
      nom: v.nom.trim(),
      pays_depart: v.pays_depart,
      contact: v.contact.trim() || null,
      marches: v.marches,
      avion_prix_kg: v.avion ? versEntier(v.avion_prix_kg) : null,
      avion_jours: v.avion ? versEntier(v.avion_jours) : null,
      bateau_prix_cbm: v.bateau ? versEntier(v.bateau_prix_cbm) : null,
      bateau_jours: v.bateau ? versEntier(v.bateau_jours) : null,
      note: v.note.trim() || null,
    }
    const ok = f
      ? await envoyer(`/config/transitaires/${f.id}`, { methode: 'PATCH', corps })
      : await envoyer('/config/transitaires', { methode: 'POST', corps })
    if (ok) {
      onFait()
      onClose()
    }
  }
  const departs = DEPARTS.includes(v.pays_depart) ? DEPARTS : [v.pays_depart, ...DEPARTS]
  return (
    <Modal
      open
      onClose={onClose}
      width="max-w-xl"
      title={f ? `Modifier ${f.nom}` : 'Nouveau transitaire'}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button
            variant="primary"
            disabled={enCours || !v.nom.trim() || (!v.avion && !v.bateau)}
            onClick={() => void go()}
          >
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3.5">
        <div className="grid gap-3 sm:grid-cols-2">
          <Champ libelle="Nom">
            <Input
              value={v.nom}
              onChange={(e) => setV({ ...v, nom: e.target.value })}
              placeholder="ex. Afrikargo"
            />
          </Champ>
          <Champ libelle="Pays de départ">
            <Select
              label="Départ"
              value={v.pays_depart}
              onChange={(x) => setV({ ...v, pays_depart: x })}
              options={departs.map((x) => [x, x])}
            />
          </Champ>
          <div className="sm:col-span-2">
            <Champ libelle="Contact">
              <Input
                value={v.contact}
                onChange={(e) => setV({ ...v, contact: e.target.value })}
                placeholder="téléphone, WeChat, e-mail"
              />
            </Champ>
          </div>
        </div>
        <div className="flex flex-col gap-1.5 text-[13px]">
          Pays livrés
          <div className="flex flex-wrap gap-1.5">
            {codes.map(([c, n]) => {
              const on = v.marches.includes(c ?? '')
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    setV({
                      ...v,
                      marches: on ? v.marches.filter((x) => x !== c) : [...v.marches, c ?? ''],
                    })
                  }
                  className={cx(
                    'rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold ring-1 ring-inset',
                    on ? 'bg-brand text-white ring-brand' : 'ring-line hover:bg-surface2',
                  )}
                >
                  {n}
                </button>
              )
            })}
          </div>
        </div>
        {(
          [
            ['avion', 'Avion', 'avion_prix_kg', 'Prix au kg (F)', 'avion_jours'],
            ['bateau', 'Bateau', 'bateau_prix_cbm', 'Prix au CBM (F)', 'bateau_jours'],
          ] as const
        ).map(([k, l, prix, libellePrix, jours]) => (
          <div key={k} className="flex flex-col gap-2.5 rounded-xl border border-line p-3">
            <div className="flex items-center justify-between text-[13px]">
              <b>{l}</b>
              <Toggle on={v[k]} onChange={(b) => setV({ ...v, [k]: b })} label={l} />
            </div>
            {v[k] && (
              <div className="grid grid-cols-2 gap-3">
                <Montant
                  libelle={libellePrix}
                  valeur={v[prix]}
                  onChange={(x) => setV({ ...v, [prix]: x })}
                />
                <Montant
                  libelle="Délai porte à porte (jours)"
                  valeur={v[jours]}
                  onChange={(x) => setV({ ...v, [jours]: x })}
                />
              </div>
            )}
          </div>
        ))}
        <Champ libelle="Note">
          <Input value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} />
        </Champ>
        <p className="text-[12px] text-muted">
          Konfirm ajoute les jours de préparation chez le fournisseur (réglables dans Paramètres).
        </p>
        <MessageErreur texte={erreur} />
      </div>
    </Modal>
  )
}

// --- Comptes de trésorerie -------------------------------------------------------------------

export function Comptes() {
  const { peut } = useSession()
  const voir = peut('tresorerie.voir')
  const gerer = peut('tresorerie.gerer')
  const comptes = useDonnees<Compte[]>(voir ? '/config/comptes' : null)
  const marches = useDonnees<Marche[]>('/config/marches')
  const { envoyer, erreur } = useEnvoi()
  const [ajout, setAjout] = useState(false)
  const changer = async (c: Compte, corps: Partial<Compte>) => {
    if (await envoyer(`/config/comptes/${c.id}`, { methode: 'PATCH', corps })) comptes.recharger()
  }
  if (!voir)
    return (
      <>
        <PageHeader title="Comptes" />
        <Card>
          <Empty text="Ton rôle ne donne pas accès à la trésorerie." />
        </Card>
      </>
    )
  const parPays = (marches.donnees ?? [])
    .map((m) => ({ m, liste: (comptes.donnees ?? []).filter((c) => c.marche_id === m.id) }))
    .filter((x) => x.liste.length > 0)
  return (
    <>
      <PageHeader
        title="Comptes"
        sub="Tes comptes Mobile Money et bancaires, pays par pays. « Paie » : compte utilisé par défaut pour la pub, le stock et les frais. « Reçoit » : compte où arrivent les reversements des agences."
        right={
          gerer && (
            <Button
              variant="primary"
              onClick={() => setAjout(true)}
              disabled={!marches.donnees?.length}
            >
              <Plus size={15} />
              Ajouter un compte
            </Button>
          )
        }
      />
      <MessageErreur texte={erreur ?? comptes.erreur} />
      {!comptes.donnees && <Chargement />}
      {comptes.donnees?.length === 0 && (
        <Card>
          <Empty text="Aucun compte pour l’instant." />
        </Card>
      )}
      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {parPays.map(({ m, liste }) => (
          <div
            key={m.id}
            className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4"
          >
            <div className="flex items-center gap-3">
              <Code c={m.code} />
              <b className="flex-1 text-[15px]">{m.nom}</b>
              <span className="text-[12px] text-muted">
                {liste.length} compte{liste.length > 1 ? 's' : ''}
              </span>
            </div>
            {liste.map((c) => {
              const I = c.type === 'mobile_money' ? Smartphone : Landmark
              return (
                <div
                  key={c.id}
                  className={cx(
                    'flex items-center gap-3 rounded-xl bg-surface2/60 px-3 py-2.5',
                    c.ferme && 'opacity-50',
                  )}
                >
                  <span
                    className={cx(
                      'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                      c.type === 'mobile_money' ? 'bg-c2/15 text-c2' : 'bg-c1/15 text-c1',
                    )}
                  >
                    <I size={16} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <b className="truncate text-[13px]">{c.nom}</b>
                    <span className="text-[11.5px] text-muted">
                      Solde d’ouverture {francs(c.solde_ouverture)}
                    </span>
                    {gerer && !c.ferme && (
                      <span className="flex gap-1 pt-1">
                        <button
                          onClick={() => void changer(c, { defaut_payer: !c.defaut_payer })}
                          className={cx(
                            'rounded-md px-1.5 py-px text-[11px] font-semibold',
                            c.defaut_payer
                              ? 'bg-c1 text-white'
                              : 'bg-surface text-muted hover:text-ink',
                          )}
                        >
                          {c.defaut_payer ? 'Paie' : 'Paie ?'}
                        </button>
                        <button
                          onClick={() => void changer(c, { defaut_recevoir: !c.defaut_recevoir })}
                          className={cx(
                            'rounded-md px-1.5 py-px text-[11px] font-semibold',
                            c.defaut_recevoir
                              ? 'bg-c2 text-white'
                              : 'bg-surface text-muted hover:text-ink',
                          )}
                        >
                          {c.defaut_recevoir ? 'Reçoit' : 'Reçoit ?'}
                        </button>
                      </span>
                    )}
                  </span>
                  {gerer && (
                    <button
                      onClick={() =>
                        void changer(
                          c,
                          c.ferme
                            ? { ferme: false }
                            : { ferme: true, defaut_payer: false, defaut_recevoir: false },
                        )
                      }
                      className="text-[11.5px] text-muted hover:text-ink"
                    >
                      {c.ferme ? 'Rouvrir' : 'Fermer'}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        ))}
      </div>
      <p className="text-[12.5px] text-muted">
        Les soldes du jour et les mouvements arrivent avec les finances.
      </p>
      {ajout && (
        <FormCompte
          marches={marches.donnees ?? []}
          onClose={() => setAjout(false)}
          onFait={comptes.recharger}
        />
      )}
    </>
  )
}

function FormCompte({
  marches,
  onClose,
  onFait,
}: {
  marches: Marche[]
  onClose: () => void
  onFait: () => void
}) {
  const { envoyer, enCours, erreur } = useEnvoi()
  const [v, setV] = useState({
    marche_id: marches[0]?.id ?? '',
    type: 'mobile_money' as Compte['type'],
    nom: '',
    solde: '',
  })
  const go = async () => {
    const pays = marches.find((m) => m.id === v.marche_id)?.nom ?? ''
    const nom =
      v.nom.trim() || (v.type === 'mobile_money' ? `Mobile Money ${pays}` : `Banque ${pays}`)
    const ok = await envoyer('/config/comptes', {
      methode: 'POST',
      corps: { marche_id: v.marche_id, type: v.type, nom, solde_ouverture: versEntier(v.solde) },
    })
    if (ok) {
      onFait()
      onClose()
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Ajouter un compte"
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" disabled={enCours || !v.marche_id} onClick={() => void go()}>
            Ajouter
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Champ libelle="Pays">
          <Select
            label="Pays"
            value={v.marche_id}
            onChange={(x) => setV({ ...v, marche_id: x })}
            options={marches.map((m) => [m.id, m.nom])}
          />
        </Champ>
        <Champ libelle="Type">
          <Seg
            value={v.type}
            onChange={(t) => setV({ ...v, type: t })}
            items={[
              ['mobile_money', 'Mobile Money'],
              ['banque', 'Banque'],
            ]}
          />
        </Champ>
        <Champ libelle="Nom">
          <Input
            value={v.nom}
            onChange={(e) => setV({ ...v, nom: e.target.value })}
            placeholder="ex. Wave CI pro"
          />
        </Champ>
        <Montant
          libelle="Solde aujourd’hui (F)"
          valeur={v.solde}
          onChange={(x) => setV({ ...v, solde: x })}
        />
      </div>
      <div className="pt-3">
        <MessageErreur texte={erreur} />
      </div>
    </Modal>
  )
}

// --- Intégrations ----------------------------------------------------------------------------

export function Integrations() {
  const items: {
    i: typeof ShoppingBag
    t: string
    s: 'manuel' | 'bientot'
    d: string
    to?: string
    cta?: string
  }[] = [
    {
      i: ShoppingBag,
      t: 'Shopify',
      s: 'bientot',
      d: 'Bouton « Connecter Shopify » : les commandes remontent toutes seules. La mise à jour du stock sur la boutique arrive avec le module Stock.',
      to: '/boutiques',
      cta: 'Boutiques',
    },
    {
      i: MessageCircle,
      t: 'WhatsApp',
      s: 'bientot',
      d: 'Un numéro par boutique et par pays, par QR code puis par l’API officielle de Meta. L’agent IA confirme, relance et répond.',
    },
    {
      i: Megaphone,
      t: 'Facebook Ads (Meta)',
      s: 'manuel',
      d: 'Pas de connexion, volontairement. Chaque semaine, tu recopies la dépense par produit, boutique et pays (5 à 10 minutes).',
      to: '/saisie',
      cta: 'Saisie de la semaine',
    },
    {
      i: Truck,
      t: 'Agences de livraison',
      s: 'manuel',
      d: 'Les lots partent par Google Sheet partagé ou export CSV ; les statuts reviennent par le Sheet ou par le message du livreur, validé par un humain.',
      to: '/agences',
      cta: 'Agences de livraison',
    },
    {
      i: Wallet,
      t: 'Mobile Money et banques',
      s: 'manuel',
      d: 'Pas de lecture automatique des relevés : chaque mouvement passe par une action dans Konfirm (saisie, expédition, reversement).',
      to: '/comptes',
      cta: 'Comptes',
    },
    {
      i: FileSpreadsheet,
      t: 'Import de l’export Facebook (CSV)',
      s: 'bientot',
      d: 'Plus tard : déposer l’export CSV du Gestionnaire de publicités pour remplir la pub de la semaine.',
    },
  ]
  const S = {
    manuel: ['Saisie manuelle', 'bg-gold/20 text-goldink dark:text-gold', CircleDashed],
    bientot: ['Bientôt', 'bg-surface2 text-muted', CircleDashed],
  } as const
  return (
    <>
      <PageHeader
        title="Intégrations"
        sub="Ce qui arrive tout seul dans Konfirm, et ce qui se saisit à la main."
      />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {items.map((x) => {
          const [l, cls, I] = S[x.s]
          return (
            <div
              key={x.t}
              className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface2">
                  <x.i size={19} />
                </span>
                <b className="text-[15px]">{x.t}</b>
                <span
                  className={cx(
                    'ml-auto inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11.5px] font-semibold',
                    cls,
                  )}
                >
                  <I size={12} />
                  {l}
                </span>
              </div>
              <p className="text-[13px] text-muted">{x.d}</p>
              {x.to && (
                <Link
                  to={x.to}
                  className="mt-auto text-[12.5px] font-semibold text-brandink hover:underline"
                >
                  {x.cta} →
                </Link>
              )}
            </div>
          )
        })}
      </div>
      <p className="flex items-center gap-1.5 text-[12px] text-muted">
        <CheckCircle2 size={13} />
        Rien ne vient de Facebook : la pub se saisit chaque semaine.
      </p>
    </>
  )
}
