import { useState } from 'react'
import { CheckCircle2, Copy, Globe, Hash, MapPin, Phone, ShieldCheck, Store } from 'lucide-react'
import { useApp } from '../store'
import { STORES } from '../data/mock'
import { Button, Input, Select, cx } from './ui'
import { Panel } from './viz'

// Connexion d'une boutique SANS l'app Shopify : webhook créé à la main dans Shopify (comme chez ML Ship Africa),
// mais sans clé en clair dans l'adresse : Konfirm vérifie la signature Shopify.
export default function WebhookSetup() {
  const { toast } = useApp()
  const [store, setStore] = useState(STORES[0].id)
  const [key, setKey] = useState('')
  const [tested, setTested] = useState<Record<string, boolean>>({ kola: true })
  const token = (id: string) => `whk_${id}_${(id.length * 7919).toString(36)}9f2a`
  const url = `https://api.konfirm.app/webhooks/shopify/${token(store)}`
  const steps = [
    <>Dans Shopify, ouvre <b>Paramètres › Notifications</b>, puis tout en bas <b>Webhooks</b>.</>,
    <>Clique <b>Créer un webhook</b>.</>,
    <>Événement : <b>Création de commande</b>. Format : <b>JSON</b>.</>,
    <>Colle l’adresse Konfirm ci-dessous dans le champ <b>URL</b>.</>,
    <>Version de l’API : <b>la plus récente</b>, puis <b>Enregistrer</b>.</>,
    <>Sous la liste des webhooks, Shopify affiche une <b>clé de signature</b> : copie-la et colle-la ici.</>,
    <>Clique <b>Envoyer une notification test</b> dans Shopify : Konfirm doit l’afficher comme reçue.</>,
  ]
  const rules = [
    { icon: Store, t: 'Marché de la boutique', d: 'Si la boutique ne vend que dans un pays, toutes ses commandes vont dans ce marché.' },
    { icon: MapPin, t: 'Pays de l’adresse de livraison', d: 'Sinon, Konfirm lit le pays de l’adresse saisie par le client.' },
    { icon: Hash, t: 'Champ « Fournisseur » du produit', d: 'Comme chez ML Ship Africa : CI, SN, MA… dans le champ Fournisseur du produit Shopify.' },
    { icon: Phone, t: 'Indicatif du téléphone', d: 'En dernier recours : +225 → Côte d’Ivoire, +221 → Sénégal…' },
  ]
  return (
    <Panel title="Connexion sans app : webhook Shopify" sub="pour démarrer avant que l’app Konfirm COD soit sur l’App Store"
      foot="Différence avec la méthode de ta 3PL : la clé n’est jamais écrite en clair dans l’adresse (elle finirait dans des journaux et des captures). Konfirm vérifie la signature de chaque webhook avec la clé de Shopify, et ignore les doublons.">
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <Select label="Boutique" value={store} onChange={setStore} options={STORES.map((s) => [s.id, s.name])} />
            {tested[store] ? <span className="inline-flex items-center gap-1.5 rounded-full bg-pos/10 px-2.5 py-1 text-[12px] font-semibold text-pos"><CheckCircle2 size={13} />Dernier webhook reçu il y a 4 min</span>
              : <span className="inline-flex items-center gap-1.5 rounded-full bg-warn/15 px-2.5 py-1 text-[12px] font-semibold text-warn">En attente du premier webhook</span>}
          </div>
          <ol className="flex flex-col gap-2.5">
            {steps.map((s, i) => <li key={i} className="flex gap-3 text-[13px] leading-relaxed"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gold text-[12px] font-bold text-goldink">{i + 1}</span><span>{s}</span></li>)}
          </ol>
          <label className="flex flex-col gap-1.5 text-[13px]"><span className="text-muted">Adresse à coller dans Shopify (propre à cette boutique)</span>
            <span className="flex items-center gap-2 rounded-xl bg-surface2 p-2.5 font-mono text-[12px]"><span className="flex-1 break-all">{url}</span><Button size="sm" onClick={() => { navigator.clipboard?.writeText(url); toast('Adresse copiée') }}><Copy size={13} />Copier</Button></span></label>
          <label className="flex flex-col gap-1.5 text-[13px]"><span className="text-muted">Clé de signature Shopify</span>
            <span className="flex items-center gap-2"><Input value={key} onChange={(e) => setKey(e.target.value)} placeholder="affichée sous la liste des webhooks dans Shopify" className="font-mono" />
              <Button variant="brand" disabled={!key} onClick={() => { setTested({ ...tested, [store]: true }); toast('Clé enregistrée · notification test reçue et vérifiée') }}><ShieldCheck size={14} />Vérifier</Button></span></label>
        </div>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2.5 rounded-xl border border-line p-4">
            <b className="flex items-center gap-2 text-[14px]"><Globe size={15} className="text-brandink" />Comment Konfirm trouve le pays</b>
            <span className="text-[12.5px] text-muted">Dans cet ordre, la première règle qui répond gagne :</span>
            {rules.map((r, i) => <div key={r.t} className="flex gap-3 text-[13px]"><span className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg', i === 2 ? 'bg-gold/25 text-goldink dark:text-gold' : 'bg-brandsoft text-brandink')}><r.icon size={14} /></span><span><b>{r.t}</b> <span className="text-muted">· {r.d}</span></span></div>)}
          </div>
          <div className="flex flex-col gap-2 rounded-xl border border-line p-4 text-[13px]">
            <b className="text-[14px]">Comment Konfirm reconnaît le produit</b>
            <span className="text-muted">Par l’<b className="text-ink">ID produit Shopify</b> : le nombre à la fin de l’adresse de la page produit dans l’admin (…/products/<b className="font-mono text-ink">16012559221119</b>). On le range dans la fiche du produit, page Produits et marchés.</span>
            <span className="text-muted">Pas besoin que le nom soit identique. Un produit inconnu n’est jamais perdu : la commande arrive et le produit attend dans « Produits reçus sans fiche ».</span>
          </div>
        </div>
      </div>
    </Panel>
  )
}
