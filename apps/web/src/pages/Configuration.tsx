// Configuration du business (J04), portage de Stores, Markets, Agencies, Forwarders et Config
// (Comptes, Intégrations) du prototype, sur les vraies données de l'API. Aucun calcul ici :
// les coûts appliqués par pays viennent de /config/couts-pays (packages/chiffres).
import {
  Check,
  CheckCircle2,
  CircleDashed,
  FileSpreadsheet,
  Globe,
  Landmark,
  Megaphone,
  MessageCircle,
  Pencil,
  Plane,
  Plus,
  Search,
  Settings2,
  Ship,
  ShoppingBag,
  Smartphone,
  Truck,
  Users,
  Wallet,
  Warehouse,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Button,
  Card,
  CountryTag,
  Empty,
  Input,
  Modal,
  PageHeader,
  Etiquette,
  Seg,
  ago,
  Select,
  Toggle,
  cx,
} from '../components/ui'
import { Chargement, MessageErreur, francs, useDonnees, useEnvoi, versEntier } from '../lib/donnees'
import { useSession } from '../lib/session'
import { useToast } from '../lib/toast'
import { C, HeroKpis, Legend, Panel, TargetBar, nf } from '../components/viz'
import { STATUTS, type Statut } from '../lib/statuts'
import { supabase } from '../lib/supabase'

// --- Types renvoyés par l'API ----------------------------------------------------

type Pays = {
  code: string
  nom: string
  devise: string
  fuseau: string
  indicatif: string
  langue: string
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

// --- Marchés ---------------------------------------------------------------------------
// Portage de pages/Markets.tsx et de MarketCosts (components/catalog.tsx). Le tableau ne montre
// que les marchés choisis : « Ajouter un marché » ouvre tous les pays du monde ; l'interrupteur
// « Actif » met un marché en pause. Les coûts se saisissent directement dans le tableau du haut.

type CoutSaisi = { id: string; marche_id: string; valide_depuis: string }
type Activite = {
  code: string
  commandes: number
  confirmees: number
  taux_confirmation: string | null
}
type Reglages = { seuil_low: number; seuil_middle: number; objectif_confirmation: string }

const LANGUES: Record<string, string> = { fr: 'Français', en: 'Anglais' }
const aujourdhui = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Champ du tableau des coûts : enregistré quand on le quitte, s'il a changé. L'appelant lui donne
// key={valeur} pour qu'il reparte de la valeur enregistrée.
function Cellule({
  valeur,
  libelle,
  onSave,
  decimal,
  className,
}: {
  valeur: string
  libelle: string
  onSave: (v: string) => void
  decimal?: boolean
  className?: string
}) {
  const [v, setV] = useState(valeur)
  return (
    <input
      aria-label={libelle}
      inputMode={decimal ? 'decimal' : 'numeric'}
      value={v}
      onChange={(e) =>
        setV(decimal ? e.target.value.replace(/[^\d.,]/g, '') : e.target.value.replace(/\D/g, ''))
      }
      onBlur={() => {
        if (v !== valeur) onSave(v)
      }}
      className={cx(
        'tnum w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-right text-[13px] outline-none focus:border-brand',
        className,
      )}
    />
  )
}

function MarketCosts({
  marches,
  couts,
  saisis,
  agences,
  transitaires,
  reglages,
  modifiable,
  onFait,
}: {
  marches: Marche[]
  couts: CoutPays[]
  saisis: CoutSaisi[]
  agences: Agence[]
  transitaires: Transitaire[]
  reglages: Reglages | null
  modifiable: boolean
  onFait: () => void
}) {
  const { envoyer, erreur } = useEnvoi()
  const toast = useToast()
  const COLS = 'minmax(150px,1.1fr) repeat(3, minmax(100px,.8fr)) minmax(220px,1.6fr)'
  const enregistrer = async (
    m: Marche,
    champ: 'livraison' | 'colis_refuse' | 'commission_pct',
    v: string,
  ) => {
    const c = couts.find((x) => x.marche_id === m.id)
    const valeurs = {
      livraison: c && c.source === 'marche' ? c.livraison : 0,
      colis_refuse: c && c.source === 'marche' ? c.colis_refuse : 0,
      commission_pct: c && c.source === 'marche' ? c.commission_pct : '0',
      [champ]: champ === 'commission_pct' ? nombre(v) || '0' : versEntier(v),
    }
    // Un tarif saisi aujourd'hui se corrige ; sinon un nouveau tarif part d'aujourd'hui et
    // l'ancien reste pour les commandes d'avant.
    const dernier = saisis.find((x) => x.marche_id === m.id)
    const ok =
      dernier && dernier.valide_depuis === aujourdhui()
        ? await envoyer(`/config/couts-marche/${dernier.id}`, {
            methode: 'PATCH',
            corps: { [champ]: valeurs[champ] },
          })
        : await envoyer('/config/couts-marche', {
            methode: 'POST',
            corps: { marche_id: m.id, ...valeurs },
          })
    if (ok) {
      toast(`${m.nom} : coûts enregistrés`)
      onFait()
    }
  }
  const seuil = async (champ: 'seuil_low' | 'seuil_middle', v: string) => {
    if (
      await envoyer('/config/reglages', { methode: 'PATCH', corps: { [champ]: versEntier(v) } })
    ) {
      toast('Catégories de prix enregistrées')
      onFait()
    }
  }
  const agenceDe = (m: Marche) => {
    const c = couts.find((x) => x.marche_id === m.id)
    return c?.source === 'agence' ? agences.find((a) => a.id === c.agence_id) : undefined
  }
  const cell = (m: Marche, k: 'livraison' | 'colis_refuse' | 'commission_pct') => {
    const c = couts.find((x) => x.marche_id === m.id)
    const ag = agenceDe(m)
    const valeur = c && c.source !== 'aucun' ? String(c[k]) : ''
    if (ag || !modifiable)
      return (
        <span
          className="tnum pr-2 text-right text-[13px]"
          title={ag ? `Tarif de ${ag.nom}` : undefined}
        >
          {valeur === '' ? '—' : k === 'commission_pct' ? valeur : nf(Number(valeur))}
        </span>
      )
    return (
      <Cellule
        key={valeur}
        libelle={`${k} ${m.code}`}
        valeur={valeur}
        decimal={k === 'commission_pct'}
        onSave={(v) => void enregistrer(m, k, v)}
      />
    )
  }
  return (
    <div className="flex flex-col gap-4">
      <MessageErreur texte={erreur} />
      <div className="-mx-2 overflow-x-auto">
        <div className="min-w-[760px] px-2">
          <div
            className="grid items-end gap-2.5 border-b border-line pb-2 text-[12px] font-semibold text-muted"
            style={{ gridTemplateColumns: COLS }}
          >
            <span>Marché</span>
            <span className="text-right">Livraison client / commande</span>
            <span className="text-right">Colis refusé (retour)</span>
            <span className="text-right">Commission encaissement %</span>
            <span>Transitaires qui livrent ce pays</span>
          </div>
          {marches.length === 0 && (
            <p className="py-3 text-[13px] text-muted">
              Active un pays dans le tableau ci-dessous pour saisir ses coûts.
            </p>
          )}
          {marches.map((m) => {
            const ag = agenceDe(m)
            const tr = transitaires.filter((x) => x.marches.includes(m.code))
            return (
              <div
                key={m.id}
                className="grid items-center gap-2.5 border-b border-line py-1.5 last:border-0"
                style={{ gridTemplateColumns: COLS }}
              >
                <span className="flex items-center gap-2 text-[13px]">
                  <CountryTag c={m.code} />
                  {m.nom}
                  {ag && (
                    <span className="rounded-md bg-c1/10 px-1.5 py-0.5 text-[11px] font-semibold">
                      {ag.nom}
                    </span>
                  )}
                </span>
                {cell(m, 'livraison')}
                {cell(m, 'colis_refuse')}
                {cell(m, 'commission_pct')}
                <span className="flex flex-wrap gap-1">
                  {tr.map((x) => (
                    <span
                      key={x.id}
                      className="rounded-md bg-surface2 px-1.5 py-0.5 text-[11px] font-semibold"
                    >
                      {x.nom.split(' ')[0]} · {x.pays_depart}
                    </span>
                  ))}
                  {!tr.length && <span className="text-[11.5px] text-warn">aucun</span>}
                </span>
              </div>
            )
          })}
        </div>
      </div>
      {reglages && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-surface2 p-3 text-[13px]">
          <b>Catégories de prix</b>
          <span>Low ticket : moins de</span>
          {modifiable ? (
            <Cellule
              key={reglages.seuil_low}
              libelle="Seuil low ticket"
              valeur={String(reglages.seuil_low)}
              onSave={(v) => void seuil('seuil_low', v)}
              className="w-24 py-1"
            />
          ) : (
            <b className="tnum">{nf(reglages.seuil_low)}</b>
          )}
          <span>· Middle : jusqu’à</span>
          {modifiable ? (
            <Cellule
              key={reglages.seuil_middle}
              libelle="Seuil high ticket"
              valeur={String(reglages.seuil_middle)}
              onSave={(v) => void seuil('seuil_middle', v)}
              className="w-24 py-1"
            />
          ) : (
            <b className="tnum">{nf(reglages.seuil_middle)}</b>
          )}
          <span>· High : au-delà. En FCFA.</span>
        </div>
      )}
    </div>
  )
}

export function Marches() {
  const { peut } = useSession()
  const toast = useToast()
  const modifiable = peut('configuration.modifier')
  const marches = useDonnees<Marche[]>('/config/marches')
  const couts = useDonnees<CoutPays[]>('/config/couts-pays')
  const saisis = useDonnees<CoutSaisi[]>('/config/couts-marche')
  const agences = useDonnees<Agence[]>('/config/agences')
  const transitaires = useDonnees<Transitaire[]>('/config/transitaires')
  const boutiques = useDonnees<Boutique[]>('/config/boutiques')
  const activite = useDonnees<Activite[]>('/config/marches/activite')
  const reglages = useDonnees<Reglages>('/config/reglages')
  const { envoyer, erreur } = useEnvoi()
  const [edit, setEdit] = useState<Marche | null>(null)
  const [ajout, setAjout] = useState(false)
  const tout = () => {
    marches.recharger()
    couts.recharger()
    saisis.recharger()
    reglages.recharger()
  }
  const basculer = async (m: Marche, v: boolean) => {
    if (!(await envoyer(`/config/marches/${m.id}`, { methode: 'PATCH', corps: { actif: v } })))
      return
    toast(`${m.nom} : agent ${v ? 'activé' : 'en pause'}`)
    tout()
  }
  const objectif = Number(reglages.donnees?.objectif_confirmation ?? 75)
  const COLS = '1.6fr .9fr .8fr 1.9fr 1.1fr .5fr 1.6fr .6fr .5fr'
  return (
    <>
      <PageHeader
        title="Marchés"
        sub="Fuseau, devise, langue de l’agent et cadence propre à chaque pays. Désactiver un marché met l’agent en pause pour ce pays."
        right={
          modifiable && (
            <Button variant="primary" onClick={() => setAjout(true)}>
              <Plus size={15} />
              Ajouter un marché
            </Button>
          )
        }
      />
      <MessageErreur texte={erreur ?? marches.erreur} />
      <Panel
        title="Coûts logistiques par marché"
        sub="saisis une fois, utilisés partout"
        foot="Livraison, retours et commission servent au coût de chaque commande livrée. Le transit vient des tarifs des transitaires (Configuration › Transitaires) : poids × prix au kg en avion, volume × prix au CBM en bateau."
      >
        {marches.donnees && couts.donnees ? (
          <MarketCosts
            marches={marches.donnees}
            couts={couts.donnees}
            saisis={saisis.donnees ?? []}
            agences={agences.donnees ?? []}
            transitaires={transitaires.donnees ?? []}
            reglages={reglages.donnees}
            modifiable={modifiable}
            onFait={tout}
          />
        ) : (
          <Chargement />
        )}
      </Panel>
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[1080px]">
            <div
              className="grid gap-3 border-b border-line bg-surface2 px-5 py-2.5"
              style={{ gridTemplateColumns: COLS }}
            >
              {[
                'Pays',
                'Fuseau',
                'Devise',
                'Langues de l’agent',
                'Boutiques',
                'Cmd',
                'Confirmation / objectif',
                'Actif',
                '',
              ].map((h) => (
                <span key={h} className="th">
                  {h}
                </span>
              ))}
            </div>
            {!marches.donnees && !marches.erreur && <Chargement />}
            {marches.donnees?.length === 0 && (
              <Empty
                text={
                  modifiable
                    ? 'Aucun marché pour l’instant. Clique sur « Ajouter un marché » et choisis le pays où tu vends.'
                    : 'Aucun marché pour l’instant.'
                }
              />
            )}
            {marches.donnees?.map((m) => {
              const r = activite.donnees?.find((x) => x.code === m.code)
              const bs = (boutiques.donnees ?? []).filter((b) => b.marches.includes(m.code))
              return (
                <div
                  key={m.id}
                  className={cx(
                    'grid items-center gap-3 border-b border-line px-5 py-2.5 text-[13px]',
                    !m.actif && 'opacity-50',
                  )}
                  style={{ gridTemplateColumns: COLS }}
                >
                  <CountryTag c={m.code} nom={m.nom} />
                  <span className="truncate" title={m.fuseau}>
                    {m.fuseau}
                  </span>
                  <span>
                    {m.devise}
                    {!FCFA.has(m.devise) && (
                      <span className="block text-[11px] text-muted">
                        1 {m.devise} = {m.taux_vers_xof} F
                      </span>
                    )}
                  </span>
                  <span className="text-muted">{LANGUES[m.langue] ?? m.langue}</span>
                  <span className="text-xs text-muted">
                    {bs.map((b) => b.initiales || b.nom.slice(0, 2).toUpperCase()).join(' · ')}
                  </span>
                  <span className="tnum">{r?.commandes ?? 0}</span>
                  {r && r.taux_confirmation !== null ? (
                    <TargetBar
                      value={Number(r.taux_confirmation)}
                      target={objectif}
                      scale={100}
                      tolerance={5}
                      fmt={(v) => `${nf(v, 0)} %`}
                      w={54}
                    />
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                  {modifiable ? (
                    <Toggle
                      on={m.actif}
                      onChange={(v) => void basculer(m, v)}
                      label={`Activer ${m.nom}`}
                    />
                  ) : (
                    <span>{m.actif ? 'Oui' : 'Non'}</span>
                  )}
                  {modifiable ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Régler ${m.nom}`}
                      onClick={() => setEdit(m)}
                    >
                      <Settings2 size={15} />
                    </Button>
                  ) : (
                    <span />
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </Card>
      {ajout && <AjouterMarche onClose={() => setAjout(false)} onFait={tout} />}
      {edit && <ReglagesMarche marche={edit} onClose={() => setEdit(null)} onFait={tout} />}
    </>
  )
}

// Sans accents ni majuscules, pour chercher « benin » et trouver « Bénin ».
const simple = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

// Taux fixes officiels vers le F CFA (parités garanties) ; les autres se saisissent.
const TAUX_CONNUS: Record<string, string> = { EUR: '655.957', XOF: '1', XAF: '1' }

// « Ajouter un marché » : n'importe quel pays du monde, cherché par son nom, son code ou son
// indicatif. Devise, fuseau, indicatif et langue viennent du référentiel.
function AjouterMarche({ onClose, onFait }: { onClose: () => void; onFait: () => void }) {
  const pays = useDonnees<Pays[]>('/config/pays')
  const { envoyer, enCours, erreur } = useEnvoi()
  const toast = useToast()
  const [q, setQ] = useState('')
  const [choix, setChoix] = useState<Pays | null>(null)
  const [langue, setLangue] = useState('fr')
  const [taux, setTaux] = useState('')
  const cherche = simple(q.trim())
  const liste = (pays.donnees ?? []).filter(
    (p) =>
      !cherche ||
      simple(p.nom).includes(cherche) ||
      p.code.toLowerCase() === cherche ||
      p.indicatif.replace('+', '').startsWith(cherche.replace('+', '')),
  )
  const choisir = (p: Pays) => {
    setChoix(p)
    setLangue(p.langue)
    setTaux(TAUX_CONNUS[p.devise] ?? '')
  }
  const fcfa = choix ? FCFA.has(choix.devise) : true
  const go = async () => {
    if (!choix) return
    const corps: Record<string, unknown> = { code: choix.code, langue }
    if (!fcfa) corps.taux_vers_xof = nombre(taux)
    if (await envoyer('/config/marches', { methode: 'POST', corps })) {
      toast(`${choix.nom} ajouté à tes marchés`)
      onFait()
      onClose()
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      width="max-w-xl"
      title={choix ? `Ajouter · ${choix.nom}` : 'Ajouter un marché'}
      footer={
        <>
          {choix && <Button onClick={() => setChoix(null)}>Retour</Button>}
          <span className="flex-1" />
          <Button onClick={onClose}>Annuler</Button>
          <Button
            variant="primary"
            disabled={!choix || enCours || (!fcfa && !(Number(nombre(taux)) > 0))}
            onClick={() => void go()}
          >
            <Plus size={15} />
            Ajouter
          </Button>
        </>
      }
    >
      {!choix ? (
        <div className="flex flex-col gap-3 text-[13px]">
          <label className="flex h-10 items-center gap-2 rounded-[10px] border border-line bg-surface px-3 text-muted">
            <Search size={15} />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cherche un pays : Bénin, France, +229…"
              aria-label="Chercher un pays"
              className="flex-1 bg-transparent text-[13px] text-ink outline-none"
            />
          </label>
          <MessageErreur texte={pays.erreur} />
          {!pays.donnees && !pays.erreur && <Chargement />}
          <div
            role="listbox"
            aria-label="Pays"
            className="flex max-h-[360px] flex-col overflow-y-auto"
          >
            {liste.map((p) => (
              <button
                key={p.code}
                type="button"
                role="option"
                aria-selected={false}
                disabled={p.deja_cree}
                onClick={() => choisir(p)}
                className={cx(
                  'grid grid-cols-[1fr_60px_60px] items-center gap-3 border-b border-line px-2 py-2 text-left last:border-0',
                  p.deja_cree ? 'opacity-50' : 'hover:bg-surface2',
                )}
              >
                <CountryTag c={p.code} nom={p.nom} />
                <span className="text-muted">{p.devise}</span>
                <span className="tnum text-right text-muted">
                  {p.deja_cree ? 'déjà ajouté' : p.indicatif}
                </span>
              </button>
            ))}
            {pays.donnees && liste.length === 0 && (
              <p className="py-4 text-center text-muted">Aucun pays ne correspond à « {q} ».</p>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 text-[13px]">
          <label className="flex flex-col gap-1.5">
            Devise
            <Input value={choix.devise} disabled />
          </label>
          <label className="flex flex-col gap-1.5">
            Indicatif
            <Input value={choix.indicatif} disabled />
          </label>
          <label className="col-span-2 flex flex-col gap-1.5">
            Fuseau
            <Input value={choix.fuseau} disabled />
            <span className="text-[11.5px] text-muted">
              Modifiable ensuite dans les réglages du marché.
            </span>
          </label>
          <label className="col-span-2 flex flex-col gap-1.5">
            Langue principale de l’agent
            <Select
              label="Langue"
              value={langue}
              onChange={setLangue}
              options={Object.entries(LANGUES)}
            />
          </label>
          {!fcfa && (
            <label className="col-span-2 flex flex-col gap-1.5">
              Taux : 1 {choix.devise} vaut combien de F CFA ?
              <Input
                inputMode="decimal"
                value={taux}
                onChange={(e) => setTaux(e.target.value.replace(/[^\d.,]/g, ''))}
                placeholder="ex. 60"
              />
              <span className="text-[11.5px] text-muted">
                Taux fixe que tu saisis : il convertit les montants de ce pays en F CFA.
              </span>
            </label>
          )}
          <div className="col-span-2">
            <MessageErreur texte={erreur} />
          </div>
        </div>
      )}
    </Modal>
  )
}

// Fuseaux connus du navigateur, pour le réglage d'un marché.
const FUSEAUX_MONDE: string[] =
  typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : []

function ReglagesMarche({
  marche,
  onClose,
  onFait,
}: {
  marche: Marche
  onClose: () => void
  onFait: () => void
}) {
  const { envoyer, enCours, erreur } = useEnvoi()
  const toast = useToast()
  const [langue, setLangue] = useState(marche.langue)
  const [fuseau, setFuseau] = useState(marche.fuseau)
  const [taux, setTaux] = useState(marche.taux_vers_xof)
  const [villes, setVilles] = useState(marche.villes.join(', '))
  const fuseaux = FUSEAUX_MONDE.includes(marche.fuseau)
    ? FUSEAUX_MONDE
    : [marche.fuseau, ...FUSEAUX_MONDE]
  const go = async () => {
    const corps: Record<string, unknown> = {
      langue,
      fuseau,
      villes: villes
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
    }
    if (!FCFA.has(marche.devise)) corps.taux_vers_xof = nombre(taux)
    if (await envoyer(`/config/marches/${marche.id}`, { methode: 'PATCH', corps })) {
      toast('Réglages du marché enregistrés')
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
      <div className="grid grid-cols-2 gap-3 text-[13px]">
        <label className="flex flex-col gap-1.5">
          Fuseau
          <Select
            label="Fuseau"
            value={fuseau}
            onChange={setFuseau}
            options={fuseaux.map((f) => [f, f.replace(/_/g, ' ')])}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          Devise affichée
          <Input value={marche.devise} disabled />
        </label>
        <label className="col-span-2 flex flex-col gap-1.5">
          Langue principale de l’agent
          <Select
            label="Langue"
            value={langue}
            onChange={setLangue}
            options={Object.entries(LANGUES)}
          />
        </label>
        {!FCFA.has(marche.devise) && (
          <label className="col-span-2 flex flex-col gap-1.5">
            Taux : 1 {marche.devise} vaut combien de F CFA ?
            <Input inputMode="decimal" value={taux} onChange={(e) => setTaux(e.target.value)} />
          </label>
        )}
        <label className="col-span-2 flex flex-col gap-1.5">
          Villes livrées par la 3PL
          <Input
            value={villes}
            onChange={(e) => setVilles(e.target.value)}
            placeholder="Abidjan, Bouaké, Yamoussoukro"
          />
        </label>
        <p className="col-span-2 text-xs text-muted">
          Une adresse hors de ces villes passe en « À traiter ».
        </p>
        <div className="col-span-2">
          <MessageErreur texte={erreur} />
        </div>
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

type ActiviteBoutique = {
  boutique_id: string
  commandes: number
  taux_confirmation: string | null
  taux_livraison: string | null
  derniere: string | null
}

const PILLS: Record<Boutique['etat'], { texte: string; cls: string; point: string }> = {
  connectee: {
    texte: 'Connectée',
    cls: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    point: 'bg-emerald-500',
  },
  en_attente: { texte: 'Pas encore connectée', cls: 'bg-surface2 text-muted', point: 'bg-muted' },
  a_reconnecter: {
    texte: 'À reconnecter',
    cls: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
    point: 'bg-amber-500',
  },
  deconnectee: {
    texte: 'Déconnectée',
    cls: 'bg-red-500/10 text-red-700 dark:text-red-300',
    point: 'bg-red-500',
  },
}
const taux = (t: string | null | undefined) =>
  t === null || t === undefined ? '—' : `${Number(t).toLocaleString('fr-FR')} %`

export function Boutiques() {
  const { peut } = useSession()
  const boutiques = useDonnees<Boutique[]>('/config/boutiques')
  const marches = useDonnees<Marche[]>('/config/marches')
  const activite = useDonnees<ActiviteBoutique[]>('/config/boutiques/activite')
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
        sub="Chaque boutique Shopify envoie ses commandes à Konfirm et aura son propre numéro WhatsApp Business."
        right={
          gerer && (
            <Button variant="primary" onClick={() => setConnexion('')}>
              <Plus size={15} />
              Connecter une boutique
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
                ? 'Aucune boutique pour l’instant. Clique sur « Connecter une boutique ».'
                : 'Aucune boutique pour l’instant. Seuls le propriétaire et l’administrateur peuvent en connecter une.'
            }
          />
        </Card>
      )}
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]">
        {boutiques.donnees?.map((b) => {
          const r = activite.donnees?.find((x) => x.boutique_id === b.id)
          const pill = PILLS[b.etat]
          return (
            <Card key={b.id} className="flex flex-col gap-4 p-5">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brandsoft font-bold text-brandink">
                  {b.initiales || b.nom.slice(0, 2).toUpperCase()}
                </span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <b className="truncate">{b.nom}</b>
                  <span className="truncate text-xs text-muted">{b.domaine_shopify}</span>
                </div>
                <span title={ETATS[b.etat].texte}>
                  <Etiquette className={pill.cls}>
                    <span className={cx('h-1.5 w-1.5 rounded-full', pill.point)} />
                    {pill.texte}
                  </Etiquette>
                </span>
                {gerer && (
                  <Button size="sm" aria-label={`Modifier ${b.nom}`} onClick={() => setEdit(b)}>
                    <Pencil size={13} />
                  </Button>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[
                  ['Commandes', String(r?.commandes ?? 0)],
                  ['Confirmation', taux(r?.taux_confirmation)],
                  ['Livraison', taux(r?.taux_livraison)],
                ].map(([a, v]) => (
                  <div key={a} className="flex flex-col rounded-xl bg-surface2 px-3 py-2">
                    <span className="text-xs text-muted">{a}</span>
                    <b>{v}</b>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {b.marches.length ? (
                  b.marches.map((m) => (
                    <span key={m} title={m}>
                      <CountryTag c={m} />
                    </span>
                  ))
                ) : (
                  <span className="text-[12px] text-muted">
                    Aucun pays choisi : clique sur le crayon pour les ajouter
                  </span>
                )}
              </div>
              <div className="flex flex-col gap-1 rounded-xl border border-line p-3 text-[12.5px]">
                {(
                  [
                    ['WhatsApp Business', '—'],
                    ['Note qualité Meta', '—'],
                    ['Limite d’envoi', '—'],
                    ['Dernière commande', r?.derniere ? ago(Date.parse(r.derniere)) : '—'],
                    ['Connectée le', b.connectee_le ? jour(b.connectee_le) : '—'],
                  ] as const
                ).map(([a, v]) => (
                  <span key={a} className="flex justify-between">
                    <span className="text-muted">{a}</span>
                    <b>{v}</b>
                  </span>
                ))}
              </div>
              {b.etat !== 'connectee' && (
                <div className="flex items-center justify-between gap-2">
                  <span className={cx('text-[12.5px]', ETATS[b.etat].cls)}>
                    {ETATS[b.etat].texte}
                  </span>
                  {gerer && (
                    <Button size="sm" onClick={() => setConnexion(b.domaine_shopify)}>
                      {b.etat === 'en_attente' ? 'Connecter' : 'Reconnecter'}
                    </Button>
                  )}
                </div>
              )}
              {b.etat === 'connectee' && (
                <HistoriqueBoutique
                  h={historique.donnees?.find((h) => h.boutique_id === b.id)}
                  gerer={gerer}
                  onRelance={rechargerHistorique}
                />
              )}
            </Card>
          )
        })}
      </div>
      <CommentCaMarche />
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

// Reprend la partie droite de WebhookSetup (prototype) : comment Konfirm range chaque commande.
// La connexion se fait par Shopify (décision du 20 déc.) : pas d'adresse à coller à la main.
function CommentCaMarche() {
  const regles = [
    {
      icon: Truck,
      t: 'Agence de la commande',
      d: 'Si la commande est confiée à une agence, elle va dans le pays de cette agence.',
    },
    {
      icon: ShoppingBag,
      t: 'Marché de la boutique',
      d: 'Sinon, si la boutique ne vend que dans un pays, toutes ses commandes vont dans ce marché.',
    },
  ]
  return (
    <Panel
      title="Comment Konfirm relie tes commandes"
      sub="connexion Shopify, sans adresse à coller"
      foot="Konfirm vérifie la signature de chaque webhook envoyé par Shopify et ignore les doublons. La clé d’accès à ta boutique est chiffrée et ne sort jamais du serveur."
    >
      <div className="grid gap-4 xl:grid-cols-2">
        <div className="flex flex-col gap-2.5 rounded-xl border border-line p-4">
          <b className="flex items-center gap-2 text-[14px]">
            <Globe size={15} className="text-brandink" />
            Comment Konfirm trouve le pays
          </b>
          <span className="text-[12.5px] text-muted">
            Dans cet ordre, la première règle qui répond gagne :
          </span>
          {regles.map((r) => (
            <div key={r.t} className="flex gap-3 text-[13px]">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brandsoft text-brandink">
                <r.icon size={14} />
              </span>
              <span>
                <b>{r.t}</b> <span className="text-muted">· {r.d}</span>
              </span>
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-2 rounded-xl border border-line p-4 text-[13px]">
          <b className="text-[14px]">Comment Konfirm reconnaît le produit</b>
          <span className="text-muted">
            Par l’<b className="text-ink">ID produit Shopify</b> : le nombre à la fin de l’adresse
            de la page produit dans l’admin (…/products/
            <b className="font-mono text-ink">16012559221119</b>).
          </span>
          <span className="text-muted">
            Pas besoin que le nom soit identique. Un produit inconnu n’est jamais perdu : la
            commande arrive et le produit attend dans « Produits reçus sans fiche ».
          </span>
        </div>
      </div>
    </Panel>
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
  const [step, setStep] = useState(1)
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
      title={`Connecter une boutique · étape ${step} / 2`}
      width="max-w-xl"
      footer={
        <>
          {step > 1 && <Button onClick={() => setStep(step - 1)}>Retour</Button>}
          {step < 2 ? (
            <Button variant="primary" disabled={!domaine.trim()} onClick={() => setStep(2)}>
              Continuer
            </Button>
          ) : (
            <Button variant="primary" disabled={enCours} onClick={() => void go()}>
              <Check size={15} />
              Continuer sur Shopify
            </Button>
          )}
        </>
      }
    >
      <div className="mb-4 flex gap-2">
        {[1, 2].map((i) => (
          <span
            key={i}
            className={cx('h-1.5 flex-1 rounded-full', i <= step ? 'bg-brand' : 'bg-line')}
          />
        ))}
      </div>
      {step === 1 && (
        <div className="flex flex-col gap-3 text-[13px]">
          <label className="flex flex-col gap-1.5">
            Domaine Shopify
            <Input
              autoFocus
              value={domaine}
              onChange={(e) => setDomaine(e.target.value)}
              placeholder="ma-boutique.myshopify.com"
            />
          </label>
          <p className="text-muted">
            L’adresse en .myshopify.com, visible dans Shopify › Paramètres › Domaines. Konfirm
            demande l’accès aux commandes, aux produits et au stock, et aux données client
            (téléphone, adresse).
          </p>
        </div>
      )}
      {step === 2 && (
        <div className="flex flex-col gap-3 text-[13px]">
          <p>
            Shopify va te demander d’autoriser Konfirm. Accepte, et tu reviens ici avec ta boutique
            connectée.
          </p>
          <div className="flex flex-col gap-2 rounded-xl border border-line p-3">
            <b>Ce qui sera configuré</b>
            <span className="text-muted">· Les webhooks des commandes, créés tout seuls</span>
            <span className="text-muted">· L’import de l’historique des commandes</span>
            <span className="text-muted">· Le nom de la boutique, repris de Shopify</span>
          </div>
          <MessageErreur texte={erreur} />
        </div>
      )}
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
    <Panel
      title="Dernières commandes reçues"
      sub="elles arrivent toutes seules, sans recharger la page"
    >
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
    </Panel>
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
    <Panel
      title="Produits reçus sans fiche"
      sub={`${produits.donnees.length} à compléter`}
      foot="Konfirm les a créés depuis tes commandes Shopify. Il manque leur niche et leur prix d’achat pour calculer ta marge."
    >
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
    </Panel>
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
  const nomPays = (code: string) => marches.donnees?.find((m) => m.code === code)?.nom
  const toutes = agences.donnees ?? []
  const actives = toutes.filter((a) => a.active)
  const sansAgence = actifs.filter((m) => !actives.some((a) => a.marche_id === m.id))
  return (
    <>
      <PageHeader
        title="Agences de livraison"
        sub="Les agences (ou tes livreurs maison) qui livrent dans chaque pays, avec leurs tarifs : livraison par commande, colis refusé, commission d’encaissement, stockage, et d’autres frais si besoin (0 par défaut). Ces tarifs servent dans tous les calculs : CPA max, bénéfice, reversements. Ce sont aussi elles qui te reversent l’argent des colis livrés."
        right={
          peut('configuration.modifier') && (
            <Button variant="primary" onClick={() => setEdit('nouvelle')} disabled={!actifs.length}>
              <Plus size={15} />
              Nouvelle agence
            </Button>
          )
        }
      />
      {/* Livraisons, frais et reversements arrivent avec l'espace livreur (M7) et la saisie
          de la semaine (M11) : leurs cases restent à « — » d'ici là. */}
      <HeroKpis
        items={[
          {
            label: 'Agences actives',
            v: String(actives.length),
            sub: `${new Set(actives.map((a) => a.marche_id)).size} pays couverts`,
          },
          { label: 'Livrées par les agences', v: '—' },
          {
            label: 'Frais d’agence',
            info: 'Livraisons, colis refusés et commission, sur la période.',
            v: '—',
            u: 'FCFA',
          },
          { label: 'Argent chez les agences', v: '—', u: 'FCFA', sub: 'à reverser' },
        ]}
      />
      <MessageErreur texte={agences.erreur} />
      {agences.donnees && sansAgence.length > 0 && (
        <p className="rounded-xl bg-warn/10 p-3 text-[13px] text-warn">
          Pas d’agence pour {sansAgence.map((m) => m.nom).join(', ')} : les coûts de « Marchés »
          sont utilisés pour ces pays.
        </p>
      )}
      {!agences.donnees && <Chargement />}
      {agences.donnees?.length === 0 && (
        <Card>
          <Empty text="Aucune agence pour l’instant." />
        </Card>
      )}
      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {toutes.map((a) => (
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
                  {!a.active && ' · en pause'}
                </span>
              </span>
              {peut('configuration.modifier') && (
                <Button size="sm" onClick={() => setEdit(a)}>
                  Modifier
                </Button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-surface2 px-2 py-0.5 text-[12px]">
                <CountryTag c={a.marche} nom={nomPays(a.marche)} />
                <span className="tnum text-muted">
                  · {nf(a.livraison + a.frais_par_commande)} F
                </span>
              </span>
            </div>
            <div className="grid grid-cols-3 gap-px overflow-hidden rounded-xl bg-line text-[12px]">
              {[
                ['Livrées', '—'],
                ['Taux de livraison', '—'],
                ['CA livré', '—'],
                ['Frais d’agence', '—'],
                ['À reverser', '—'],
                ['Stock chez eux', '—'],
              ].map(([l, v]) => (
                <span key={l} className="flex flex-col gap-0.5 bg-surface px-2.5 py-1.5">
                  <span className="text-[10.5px] text-muted">{l}</span>
                  <b className="tnum">{v}</b>
                </span>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted">
              <span className="inline-flex items-center gap-1">
                <Warehouse size={13} />
                Stockage {nf(a.stockage_par_unite_mois)} F / unité / mois
              </span>
              <span>
                Colis refusé : {nf(a.colis_refuse)} F · commission {a.commission_pct} %
              </span>
              {a.frais_par_commande > 0 && (
                <span>Autres frais : {nf(a.frais_par_commande)} F / commande</span>
              )}
              <span>· dernier reversement —</span>
            </div>
            <Link
              to="/saisie/reversements"
              className="mt-auto text-[12.5px] font-semibold text-brandink hover:underline"
            >
              Reversements →
            </Link>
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
  const nomPays = (code: string) => marches.find((m) => m.code === code)?.nom
  const toast = useToast()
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
      const pays = marches.find((x) => x.id === v.marche_id)?.nom ?? a?.marche
      toast(`${v.nom.trim()} enregistrée : ses tarifs sont utilisés pour ${pays}`)
      onFait()
      onClose()
    }
  }
  const m = (k: keyof typeof v) => (x: string) => setV({ ...v, [k]: x })
  const num = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) =>
    m(k)(e.target.value.replace(k === 'commission_pct' ? /[^\d.,]/g : /\D/g, ''))
  const pays = a ? marches.filter((x) => x.id === a.marche_id) : marches
  return (
    <Modal
      open
      onClose={onClose}
      width="max-w-3xl"
      title={a ? `Modifier ${a.nom}` : 'Nouvelle agence de livraison'}
      footer={
        <>
          <span className="flex flex-1 items-center gap-2 text-[13px]">
            <Toggle
              on={v.active}
              onChange={(x) => setV({ ...v, active: x })}
              label="Agence active"
            />
            {v.active ? 'Active' : 'En pause : les coûts du marché reprennent la main'}
          </span>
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
      <div className="flex flex-col gap-4 text-[13px]">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1.5">
            Nom
            <Input
              value={v.nom}
              onChange={(e) => m('nom')(e.target.value)}
              placeholder="ex. Rapido Express"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            Type
            <Seg
              value={v.type}
              onChange={(t) => setV({ ...v, type: t })}
              items={[
                ['agence', 'Agence'],
                ['equipe', 'Livreurs maison'],
              ]}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            Contact
            <Input
              value={v.contact}
              onChange={(e) => m('contact')(e.target.value)}
              placeholder="téléphone ou e-mail"
            />
          </label>
        </div>
        <div className="flex flex-col gap-1.5">
          <b>Pays où elle livre pour toi</b>
          <div className="flex flex-wrap gap-1.5">
            {(a && !pays.length ? [] : pays).map((x) => (
              <button
                key={x.id}
                type="button"
                disabled={!!a}
                aria-pressed={v.marche_id === x.id}
                onClick={() => setV({ ...v, marche_id: x.id })}
                className={cx(
                  'rounded-lg border px-2 py-1 text-[12px]',
                  v.marche_id === x.id
                    ? 'border-brand bg-brandsoft font-semibold text-brandink'
                    : 'border-line hover:border-muted',
                )}
              >
                {x.nom}
              </button>
            ))}
            {a && !pays.length && <CountryTag c={a.marche} nom={nomPays(a.marche)} />}
          </div>
          <span className="text-[11.5px] text-muted">
            Une agence travaille dans un seul pays : si elle en couvre plusieurs, crée-la une fois
            par pays.
          </span>
        </div>
        <div className="flex flex-col gap-1.5">
          <b>Tarifs (FCFA)</b>
          <div className="grid grid-cols-3 gap-2 text-[12px] font-semibold text-muted">
            <span>Livraison / commande</span>
            <span>Colis refusé</span>
            <span>Commission %</span>
          </div>
          <div className="grid grid-cols-3 items-center gap-2">
            <Input
              aria-label="Livraison"
              inputMode="numeric"
              value={v.livraison}
              onChange={num('livraison')}
              className="tnum text-right"
            />
            <Input
              aria-label="Colis refusé"
              inputMode="numeric"
              value={v.colis_refuse}
              onChange={num('colis_refuse')}
              className="tnum text-right"
            />
            <Input
              aria-label="Commission"
              inputMode="decimal"
              value={v.commission_pct}
              onChange={num('commission_pct')}
              className="tnum text-right"
            />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            Stockage (F par unité et par mois)
            <Input
              inputMode="numeric"
              value={v.stockage_par_unite_mois}
              onChange={num('stockage_par_unite_mois')}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            Délai de reversement (jours)
            <Input
              inputMode="numeric"
              value={v.delai_reversement_jours}
              onChange={num('delai_reversement_jours')}
            />
          </label>
        </div>
        <div className="flex flex-col gap-1.5">
          <b>Autres frais</b>
          <div className="grid grid-cols-[1fr_150px] items-center gap-2">
            <span className="text-muted">Par commande (emballage, appel de confirmation…)</span>
            <Input
              aria-label="Autres frais par commande"
              inputMode="numeric"
              value={v.frais_par_commande}
              onChange={num('frais_par_commande')}
              className="tnum text-right"
            />
          </div>
          <span className="text-[12px] text-muted">
            0 par défaut. Un frais par commande s’ajoute au coût de livraison dans tous les calculs.
          </span>
        </div>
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
            {/* Ponctualité : calculée sur les expéditions (M9), « — » d'ici là. */}
            <div className="grid grid-cols-3 gap-2 border-t border-line pt-3 text-[12px]">
              <span className="flex flex-col">
                <span className="text-muted">À l’heure</span>
                <b className="tnum text-[16px]">—</b>
                <span className="text-muted">0 reçues</span>
              </span>
              <span className="flex flex-col">
                <span className="text-muted">Retard moyen</span>
                <b className="tnum text-[16px]">—</b>
              </span>
              <span className="flex flex-col">
                <span className="text-muted">En cours</span>
                <b className="tnum text-[16px]">—</b>
                <span className="text-muted">aucun retard</span>
              </span>
            </div>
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
  const toast = useToast()
  const comptes = useDonnees<Compte[]>(voir ? '/config/comptes' : null)
  const marches = useDonnees<Marche[]>('/config/marches')
  const { envoyer, erreur } = useEnvoi()
  const [ajout, setAjout] = useState(false)
  const changer = async (c: Compte, corps: Partial<Compte>, texte: string) => {
    if (await envoyer(`/config/comptes/${c.id}`, { methode: 'PATCH', corps })) {
      toast(texte)
      comptes.recharger()
    }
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
  const rows = (marches.donnees ?? [])
    .map((m) => ({ m, accs: (comptes.donnees ?? []).filter((c) => c.marche_id === m.id) }))
    .filter((x) => x.accs.length > 0)
  const n = rows.reduce((s, r) => s + r.accs.length, 0)
  return (
    <>
      <PageHeader
        title="Comptes"
        sub="Où est la trésorerie, pays par pays et compte par compte. Chaque entrée ou sortie touche l’un de ces comptes. « Paie » : compte utilisé par défaut pour la pub, le stock et les frais. « Reçoit » : compte où arrivent les reversements des agences."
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
      {/* Les soldes se calculent à partir des mouvements (M11) : « — » d'ici là. */}
      <HeroKpis
        items={[
          {
            label: 'Trésorerie disponible',
            v: '—',
            u: 'FCFA',
            sub: `${rows.length} pays · ${n} comptes`,
          },
          { label: 'Mobile Money', v: '—', u: 'FCFA' },
          { label: 'Banques', v: '—', u: 'FCFA' },
          { label: 'Comptes à découvert', v: '—', sub: 'avec les mouvements' },
        ]}
      />
      <MessageErreur texte={erreur ?? comptes.erreur} />
      <Panel
        title="Où dort la trésorerie"
        sub="par pays · Mobile Money et banques"
        right={
          <Legend
            items={[
              { label: 'Mobile Money', color: C.c2, kind: 'square' },
              { label: 'Banque', color: C.c1, kind: 'square' },
            ]}
          />
        }
        foot="Les soldes du jour arrivent avec les finances : solde d’ouverture plus chaque entrée et sortie."
      >
        {!comptes.donnees && <Chargement />}
        {comptes.donnees?.length === 0 && (
          <span className="text-[13px] text-muted">Aucun compte pour l’instant.</span>
        )}
        <div className="grid gap-x-8 gap-y-2 lg:grid-cols-2">
          {rows.map((r) => (
            <div
              key={r.m.id}
              className="grid grid-cols-[150px_1fr_90px] items-center gap-3 text-[13px]"
            >
              <span className="truncate">
                <CountryTag c={r.m.code} nom={r.m.nom} />
              </span>
              <span className="flex h-3 overflow-hidden rounded-full bg-surface2" />
              <b className="tnum text-right text-muted">—</b>
            </div>
          ))}
        </div>
      </Panel>
      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {rows.map((r) => (
          <div
            key={r.m.id}
            className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4"
          >
            <div className="flex items-center gap-3">
              <CountryTag c={r.m.code} />
              <span className="flex flex-1 flex-col">
                <b className="text-[15px]">{r.m.nom}</b>
                <span className="text-[12px] text-muted">
                  {r.accs.length} compte{r.accs.length > 1 ? 's' : ''}
                </span>
              </span>
              <b className="tnum text-[20px] leading-tight text-muted">— F</b>
            </div>
            <div className="flex flex-col gap-2">
              {r.accs.map((a) => {
                const I = a.type === 'mobile_money' ? Smartphone : Landmark
                return (
                  <div
                    key={a.id}
                    className={cx(
                      'flex items-center gap-3 rounded-xl bg-surface2/60 px-3 py-2.5',
                      a.ferme && 'opacity-50',
                    )}
                  >
                    <span
                      className={cx(
                        'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                        a.type === 'mobile_money' ? 'bg-c2/15 text-c2' : 'bg-c1/15 text-c1',
                      )}
                    >
                      <I size={16} />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <b className="truncate text-[13px]">{a.nom}</b>
                      <span className="flex flex-wrap gap-1 pt-0.5">
                        <button
                          disabled={!gerer || a.ferme}
                          onClick={() =>
                            void changer(
                              a,
                              { defaut_payer: !a.defaut_payer },
                              'Compte par défaut pour payer (pub, stock, frais)',
                            )
                          }
                          className={cx(
                            'rounded-full px-1.5 py-px text-[10.5px] font-semibold',
                            a.defaut_payer
                              ? 'bg-c1 text-white'
                              : 'bg-surface text-muted hover:text-ink',
                          )}
                        >
                          {a.defaut_payer ? '✓ Paie' : 'Paie ?'}
                        </button>
                        <button
                          disabled={!gerer || a.ferme}
                          onClick={() =>
                            void changer(
                              a,
                              { defaut_recevoir: !a.defaut_recevoir },
                              'Compte par défaut pour recevoir les reversements',
                            )
                          }
                          className={cx(
                            'rounded-full px-1.5 py-px text-[10.5px] font-semibold',
                            a.defaut_recevoir
                              ? 'bg-c2 text-white'
                              : 'bg-surface text-muted hover:text-ink',
                          )}
                        >
                          {a.defaut_recevoir ? '✓ Reçoit' : 'Reçoit ?'}
                        </button>
                      </span>
                    </span>
                    <span className="flex flex-col items-end">
                      <b className="tnum text-[15px]" title="Solde d’ouverture">
                        {nf(a.solde_ouverture)}
                      </b>
                      <span className="flex gap-2 text-[11px]">
                        <Link
                          to={`/finances/mouvements?account=${a.id}`}
                          className="font-semibold text-brandink hover:underline"
                        >
                          Mouvements
                        </Link>
                        {gerer && (
                          <button
                            onClick={() =>
                              void changer(
                                a,
                                a.ferme
                                  ? { ferme: false }
                                  : { ferme: true, defaut_payer: false, defaut_recevoir: false },
                                a.ferme ? 'Compte réactivé' : 'Compte fermé',
                              )
                            }
                            className="text-muted hover:text-ink"
                          >
                            {a.ferme ? 'Réactiver' : 'Fermer'}
                          </button>
                        )}
                      </span>
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </div>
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
    s: 'on' | 'manuel' | 'bientot'
    d: string
    to?: string
    cta?: string
  }[] = [
    {
      i: ShoppingBag,
      t: 'Shopify',
      s: 'on',
      d: 'Bouton « Connecter une boutique » : les commandes remontent toutes seules et l’historique est importé. Le produit est reconnu par son ID Shopify. La mise à jour du stock sur la boutique arrive avec le module Stock.',
      to: '/boutiques',
      cta: 'Boutiques',
    },
    {
      i: MessageCircle,
      t: 'WhatsApp',
      s: 'bientot',
      d: 'Un numéro par boutique et par pays, par QR code puis par l’API officielle de Meta. L’agent IA confirme, relance et répond.',
      to: '/whatsapp',
      cta: 'Numéros WhatsApp',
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
    on: ['Connecté', 'bg-pos/10 text-pos', CheckCircle2],
    manuel: ['Saisie manuelle', 'bg-gold/20 text-goldink dark:text-gold', CircleDashed],
    bientot: ['Bientôt', 'bg-surface2 text-muted', CircleDashed],
  } as const
  return (
    <>
      <PageHeader
        title="Intégrations"
        sub="Ce qui arrive tout seul dans Konfirm, et ce qui se saisit à la main. Rien ne vient de Facebook : la pub se saisit chaque semaine."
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
                    'ml-auto inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-semibold',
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
    </>
  )
}
