import WebhookSetup from '../components/WebhookSetup'
import { useState } from 'react'
import { Check, Copy, Plus, Store as StoreIcon } from 'lucide-react'
import { useApp, useOrders } from '../store'
import { STORES, CMAP } from '../data/mock'
import { Button, Card, CountryTag, Input, Modal, PageHeader, Pill, cx, pct, ago } from '../components/ui'
import { rates } from './Dashboard'

export default function Stores() {
  const { state, dispatch, toast } = useApp()
  const orders = useOrders()
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState(1)
  const [domain, setDomain] = useState('')
  const [name, setName] = useState('')
  const hook = `https://api.konfirm.app/webhooks/shopify/${(domain || 'ma-boutique').split('.')[0]}`
  const finish = () => { dispatch({ type: 'store', store: { id: domain, name: name || domain, domain } }); toast('Boutique connectée · les prochaines commandes remonteront ici'); setOpen(false); setStep(1); setDomain(''); setName('') }
  return (
    <>
      <PageHeader title="Boutiques" sub="Chaque boutique Shopify envoie ses commandes par webhook et a son propre numéro WhatsApp Business." right={<Button variant="primary" onClick={() => setOpen(true)}><Plus size={15} />Connecter une boutique</Button>} />
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]">
        {STORES.map((s) => {
          const l = state.orders.filter((o) => o.store === s.id); const r = rates(l)
          return (
            <Card key={s.id} className="flex flex-col gap-4 p-5">
              <div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brandsoft font-bold text-brandink">{s.ini}</span><div className="flex flex-1 flex-col"><b>{s.name}</b><span className="text-xs text-muted">{s.domain}</span></div><Pill className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />Webhook actif</Pill></div>
              <div className="grid grid-cols-3 gap-2">{[['Commandes', String(l.length)], ['Confirmation', pct(r.confR)], ['Livraison', pct(r.delivR)]].map(([a, b]) => <div key={a} className="flex flex-col rounded-xl bg-surface2 px-3 py-2"><span className="text-xs text-muted">{a}</span><b>{b}</b></div>)}</div>
              <div className="flex flex-wrap gap-1.5">{s.markets.map((m) => <span key={m} title={CMAP[m].n}><CountryTag c={m} /></span>)}</div>
              <div className="flex flex-col gap-1 rounded-xl border border-line p-3 text-[12.5px]">
                <span className="flex justify-between"><span className="text-muted">WhatsApp Business</span><b>{s.wa}</b></span>
                <span className="flex justify-between"><span className="text-muted">Note qualité Meta</span><b className={cx(s.quality === 'Élevée' ? 'text-emerald-600 dark:text-emerald-300' : 'text-amber-600 dark:text-amber-300')}>{s.quality}</b></span>
                <span className="flex justify-between"><span className="text-muted">Limite d’envoi</span><b>{s.tier}</b></span>
                <span className="flex justify-between"><span className="text-muted">Dernière commande</span><b>{l[0] ? ago(l[0].createdAt) : '—'}</b></span>
                <span className="flex justify-between"><span className="text-muted">Connectée le</span><b>{s.connectedAt}</b></span>
              </div>
            </Card>
          )
        })}
        {state.storesExtra.map((s) => (
          <Card key={s.id} className="flex flex-col gap-3 p-5"><div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brandsoft text-brandink"><StoreIcon size={18} /></span><div className="flex flex-1 flex-col"><b>{s.name}</b><span className="text-xs text-muted">{s.domain}</span></div></div><p className="text-[13px] text-muted">En attente de la première commande… Utilise « Simuler une commande » pour tester.</p></Card>
        ))}
      </div>
      <WebhookSetup />
      <Modal open={open} onClose={() => setOpen(false)} title={`Connecter une boutique · étape ${step} / 3`} width="max-w-xl"
        footer={<>{step > 1 && <Button onClick={() => setStep(step - 1)}>Retour</Button>}{step < 3 ? <Button variant="primary" disabled={step === 1 && !domain} onClick={() => setStep(step + 1)}>Continuer</Button> : <Button variant="primary" onClick={finish}><Check size={15} />Terminer</Button>}</>}>
        <div className="mb-4 flex gap-2">{[1, 2, 3].map((i) => <span key={i} className={cx('h-1.5 flex-1 rounded-full', i <= step ? 'bg-brand' : 'bg-line')} />)}</div>
        {step === 1 && <div className="flex flex-col gap-3 text-[13px]">
          <label className="flex flex-col gap-1.5">Nom de la boutique<Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Kola Nutrition" /></label>
          <label className="flex flex-col gap-1.5">Domaine Shopify<Input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="ma-boutique.myshopify.com" /></label>
          <p className="text-muted">En production : connexion OAuth Shopify. L’app demande l’accès aux commandes et aux données client (téléphone, adresse).</p>
        </div>}
        {step === 2 && <div className="flex flex-col gap-3 text-[13px]">
          <p>Le webhook <b>orders/create</b> est créé automatiquement. Pour une boutique sans app, colle cette URL dans Shopify › Paramètres › Notifications › Webhooks :</p>
          <div className="flex items-center gap-2 rounded-xl bg-surface2 p-3 font-mono text-xs"><span className="flex-1 break-all">{hook}</span><Button size="sm" onClick={() => { navigator.clipboard?.writeText(hook); toast('URL copiée') }}><Copy size={13} />Copier</Button></div>
          <p className="text-muted">Chaque appel est vérifié par signature HMAC et dédoublonné.</p>
        </div>}
        {step === 3 && <div className="flex flex-col gap-3 text-[13px]">
          <p>Connecte le numéro WhatsApp Business de la boutique via l’inscription intégrée de Meta (Embedded Signup).</p>
          <div className="flex flex-col gap-2 rounded-xl border border-line p-3"><b>Ce qui sera configuré</b><span className="text-muted">· Numéro et profil professionnel (nom, logo)</span><span className="text-muted">· 6 templates de confirmation soumis à Meta</span><span className="text-muted">· Webhook des messages entrants vers l’agent</span></div>
          <Button variant="soft" onClick={() => toast('Fenêtre Meta simulée : numéro vérifié')}>Continuer avec Facebook (simulation)</Button>
        </div>}
      </Modal>
    </>
  )
}
