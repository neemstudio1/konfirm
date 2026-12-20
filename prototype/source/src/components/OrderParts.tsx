import { useState } from 'react'
import { CalendarClock, Check, PhoneOff, RefreshCcw, Send, X, Phone, MessageCircle, MapPin, Sparkles, PackageCheck, Undo2 } from 'lucide-react'
import { CMAP, MOTIFS, Order, SMAP, STATUS, STATUS_ORDER, StatusKey, TEAM, money } from '../data/mock'
import { useApp } from '../store'
import { Button, CountryTag, Modal, Risk, Select, cx } from './ui'

export function OrderActions({ o, compact }: { o: Order; compact?: boolean }) {
  const { dispatch, toast, startCalls } = useApp()
  const [modal, setModal] = useState<null | 'report' | 'cancel'>(null)
  const [date, setDate] = useState('vendredi 4 déc.')
  const [motif, setMotif] = useState('change_avis')
  const set = (s: StatusKey, m?: string) => { dispatch({ type: 'status', ids: [o.id], status: s, motif: m }); toast(`${o.id} → statut mis à jour`) }
  const relance = () => {
    dispatch({ type: 'message', id: o.id, msg: { who: 'agent', at: Date.now(), tag: 'Relance manuelle', text: `Bonjour ${o.name.split(' ')[0]}, nous revenons vers vous pour votre commande ${o.id}. Pouvez-vous la confirmer ?`, btns: ['Je confirme', 'Annuler'] } })
    dispatch({ type: 'patch', id: o.id, patch: { relances: o.relances + 1 } })
    toast('Relance envoyée sur WhatsApp')
  }
  const items: [string, any, () => void, string?][] = [
    ['Confirmer', Check, () => set('confirmee'), 'primary'],
    ['Relancer', RefreshCcw, relance],
    ['Reporter', CalendarClock, () => setModal('report')],
    ['Envoyer 3PL', Send, () => set('envoyee')],
    ['Appel IA', Phone, () => startCalls([o.id])],
    ['Injoignable', PhoneOff, () => set('injoignable', 'pas_reponse')],
    ['Livrée et payée', PackageCheck, () => set('livree')],
    ['Refusée / retour', Undo2, () => set('refusee', 'refus_porte')],
    ['Annuler', X, () => setModal('cancel'), 'danger'],
  ]
  return (
    <>
      <div className={cx('grid gap-2', compact ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-3')}>
        {items.map(([l, I, f, v]) => <Button key={l} variant={(v as any) || 'outline'} onClick={f}><I size={15} />{l}</Button>)}
        <Select label="Autre statut" value="" onChange={(v) => { if (v) set(v as StatusKey) }} options={[['', 'Autre statut…'], ...STATUS_ORDER.filter((k) => k !== o.status).map((k) => [k, STATUS[k].label] as [string, string])]} />
      </div>
      {o.status === 'livree' && <p className="text-[12px] text-pos">Livrée : compte dans le CA livré de la semaine, la carte produit et la baisse du stock.</p>}
      <Modal open={modal === 'report'} onClose={() => setModal(null)} title="Reporter la livraison"
        footer={<><Button onClick={() => setModal(null)}>Annuler</Button><Button variant="primary" onClick={() => { dispatch({ type: 'patch', id: o.id, patch: { reportDate: date } }); set('reportee'); setModal(null) }}>Reporter</Button></>}>
        <div className="flex flex-col gap-3 text-[13px]">
          <p className="text-muted">L’agent enverra le template « rappel_report » la veille à 18 h (heure locale {CMAP[o.country].tzL}).</p>
          <Select label="Date" value={date} onChange={setDate} options={['demain', 'vendredi 4 déc.', 'samedi 5 déc.', 'lundi 7 déc.', 'mardi 8 déc.'].map((d) => [d, d])} />
        </div>
      </Modal>
      <Modal open={modal === 'cancel'} onClose={() => setModal(null)} title="Annuler la commande"
        footer={<><Button onClick={() => setModal(null)}>Retour</Button><Button variant="danger" onClick={() => { set('annulee', motif); setModal(null) }}>Annuler la commande</Button></>}>
        <div className="flex flex-col gap-3 text-[13px]">
          <p className="text-muted">Le motif alimente l’analyse par créa et par marché.</p>
          <Select label="Motif" value={motif} onChange={setMotif} options={['pas_commande', 'prix', 'change_avis', 'doublon', 'hors_zone'].map((k) => [k, MOTIFS[k]])} />
        </div>
      </Modal>
    </>
  )
}

export function OrderFacts({ o }: { o: Order }) {
  const { dispatch, toast } = useApp()
  const c = CMAP[o.country]
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="flex flex-col gap-1 rounded-xl bg-surface2 px-3 py-2.5">
          <span className="text-xs font-medium text-muted">Client</span><b className="text-[13.5px]">{o.name}</b>
          <span className="text-[12.5px] text-muted">{o.phone}</span>
          <div className="mt-1 flex gap-1.5"><a href={`https://wa.me/${o.phone.replace(/\D/g, '')}`} target="_blank" className="inline-flex items-center gap-1 rounded-full bg-brandsoft px-2 py-0.5 text-[11.5px] font-semibold text-brandink"><MessageCircle size={12} />WhatsApp</a><a href={`tel:${o.phone.replace(/\s/g, '')}`} className="inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-[11.5px] font-semibold"><Phone size={12} />Appeler</a></div>
        </div>
        <div className="flex flex-col gap-1 rounded-xl bg-surface2 px-3 py-2.5">
          <span className="text-xs font-medium text-muted">Livraison</span><b className="text-[13.5px]">{o.area}</b>
          <span className="flex items-center gap-2 text-[12.5px] text-muted"><CountryTag c={o.country} />{c.n} · {c.tzL}</span>
          {o.gps ? <span className="mt-1 inline-flex items-center gap-1 text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-300"><MapPin size={12} />Position GPS reçue</span> : <span className="mt-1 text-[11.5px] text-muted">Pas encore de position GPS</span>}
        </div>
        <div className="flex flex-col gap-1 rounded-xl bg-surface2 px-3 py-2.5">
          <span className="text-xs font-medium text-muted">Produit · {SMAP[o.store].name}</span><b className="text-[13.5px]">{o.product.name} × {o.qty}</b>
          <span className="text-[12.5px] text-muted">Total COD <b className="text-ink">{money(o)}</b> · créa : {o.creative}</span>
        </div>
        <div className="flex flex-col gap-1 rounded-xl bg-surface2 px-3 py-2.5">
          <span className="text-xs font-medium text-muted">Score de risque · {o.risk}/100</span><Risk v={o.risk} />
          <span className="text-[12.5px] text-muted">{o.risk >= 60 ? 'Historique de refus ou numéro suspect' : o.risk >= 30 ? 'Nouveau numéro ou panier élevé' : 'Profil fiable'}</span>
        </div>
      </div>
      <div className="flex flex-col gap-1.5 rounded-xl border border-line bg-brandsoft px-3.5 py-3">
        <span className="flex items-center gap-1.5 text-[11.5px] font-bold tracking-wide text-brandink"><Sparkles size={13} />ANALYSE DE L’AGENT</span>
        <span className="text-[13px]"><b>Intention :</b> {o.intent}</span>
        <span className="text-[13px]"><b>Confiance :</b> {o.confidence ? `${o.confidence} %` : '—'}{o.motif && <> · <b>Motif :</b> {MOTIFS[o.motif]}</>}{o.reportDate && o.status === 'reportee' && <> · <b>Nouvelle date :</b> {o.reportDate}</>}</span>
        <span className="text-[13px]"><b>Prochaine action :</b> {o.next}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <span className="text-muted">Assignée à</span>
        <Select label="Assigner" value={o.assignee || ''} onChange={(v) => { dispatch({ type: 'assign', ids: [o.id], to: v || undefined }); toast('Commande assignée') }} options={[['', 'Personne'], ...TEAM.filter((t) => t.active).map((t) => [t.id, `${t.name} · ${t.role}`] as [string, string])]} className="h-9" />
        {o.courier && <span className="text-muted">· Livreur : <b className="text-ink">{o.courier}</b> · lot {o.batch}</span>}
      </div>
    </div>
  )
}
