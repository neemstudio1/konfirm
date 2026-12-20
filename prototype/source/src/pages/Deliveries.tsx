import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, PackageCheck, Send, Truck } from 'lucide-react'
import { useApp, useOrders } from '../store'
import { COURIERS, MOTIFS, money } from '../data/mock'
import { openStatusImport } from '../components/StatusImport'
import { Sparkles } from 'lucide-react'
import { Button, Card, CardHead, CountryTag, Kpi, Modal, PageHeader, Seg, StatusBadge, ago, pct } from '../components/ui'
import { TargetBar, nf } from '../components/viz'

export default function Deliveries() {
  const orders = useOrders({ ignorePeriod: true })
  const { dispatch, toast, state } = useApp()
  const goalDeliv = Math.min(95, state.settings.goals.deliv + 20) // objectif sur les colis confirmés
  const [tab, setTab] = useState<'ready' | 'transit' | 'done'>('ready')
  const [confirmSend, setConfirmSend] = useState(false)
  const ready = orders.filter((o) => o.status === 'confirmee')
  const transit = orders.filter((o) => ['envoyee', 'en_livraison'].includes(o.status))
  const done = orders.filter((o) => ['livree', 'refusee'].includes(o.status))
  const shown = tab === 'ready' ? ready : tab === 'transit' ? transit : done
  const delivR = (done.filter((o) => o.status === 'livree').length / (done.length || 1)) * 100

  const batches = useMemo(() => {
    const m: Record<string, { id: string; n: number; livr: number; ref: number; at: number }> = {}
    orders.filter((o) => o.batch).forEach((o) => { const b = (m[o.batch!] ||= { id: o.batch!, n: 0, livr: 0, ref: 0, at: o.createdAt }); b.n++; if (o.status === 'livree') b.livr++; if (o.status === 'refusee') b.ref++; b.at = Math.max(b.at, o.createdAt) })
    return Object.values(m).sort((a, b) => b.at - a.at).slice(0, 8)
  }, [orders])
  const couriers = COURIERS.map((c) => { const l = done.filter((o) => o.courier === c); return { c, n: l.length, r: (l.filter((o) => o.status === 'livree').length / (l.length || 1)) * 100 } }).filter((x) => x.n).sort((a, b) => b.r - a.r)

  return (
    <>
      <PageHeader title="Livraisons" sub="Après la confirmation : envoi à la 3PL, suivi des colis et retours." right={<><Button onClick={() => openStatusImport()}><Sparkles size={15} />Mettre à jour avec l’agent IA</Button><Button variant="primary" disabled={!ready.length} onClick={() => setConfirmSend(true)}><Send size={15} />Envoyer {ready.length} confirmées à la 3PL</Button></>} />
      <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(200px,1fr))]">
        <Kpi label="Prêtes pour la 3PL" value={String(ready.length)} sub="Confirmées par l’agent" />
        <Kpi label="En cours de livraison" value={String(transit.length)} sub="Envoyées ou en tournée" />
        <Kpi label="Taux de livraison (confirmées)" value={pct(delivR)} delta="+5,2 pts" sub="Livrées / (livrées + refusées)" />
        <Kpi label="Refus à la porte" value={String(done.filter((o) => o.status === 'refusee').length)} good={false} delta="−2,1 pts" sub="Motifs remontés par la 3PL" />
      </div>
      <div className="grid items-start gap-4 [grid-template-columns:repeat(auto-fit,minmax(380px,1fr))]">
        <Card className="flex flex-col gap-3 p-5">
          <CardHead title="Derniers lots envoyés" sub="Un lot = un export vers la 3PL (CSV, Google Sheet ou API)" />
          {batches.map((b) => (
            <div key={b.id} className="flex items-center gap-3 rounded-xl bg-surface2 px-3 py-2.5 text-[13px]">
              <Truck size={16} className="text-brandink" /><b className="w-16">{b.id}</b><span className="flex-1 text-muted">{b.n} colis · {ago(b.at)}</span>
              <span className="text-xs"><b className="text-emerald-600 dark:text-emerald-300">{b.livr}</b> livrés · <b className="text-rose-600 dark:text-rose-300">{b.ref}</b> refusés</span>
              <Button size="sm" variant="ghost" aria-label="Télécharger le lot" onClick={() => toast(`Lot ${b.id} téléchargé`)}><Download size={14} /></Button>
            </div>
          ))}
        </Card>
        <Card className="flex flex-col gap-3 p-5">
          <CardHead title="Performance des livreurs" sub="Taux de livraison des colis confirmés · trait vertical : objectif" />
          {couriers.map((c) => (
            <div key={c.c} className="flex items-center gap-3 border-b border-line py-2 text-[13px] last:border-0"><span className="flex flex-1 flex-col"><b className="text-[13.5px]">{c.c}</b><span className="tnum text-[12px] text-muted">{c.n} colis</span></span><TargetBar value={c.r} target={goalDeliv} scale={100} tolerance={5} fmt={(v) => `${nf(v, 0)} %`} w={110} /></div>
          ))}
        </Card>
      </div>
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><CardHead title="Colis" /><Seg value={tab} onChange={setTab} items={[['ready', `À envoyer (${ready.length})`], ['transit', `En cours (${transit.length})`], ['done', `Terminés (${done.length})`]]} /></div>
        <div className="overflow-x-auto"><div className="min-w-[900px]">
          <div className="grid gap-3 border-y border-line bg-surface2 px-5 py-2.5" style={{ gridTemplateColumns: '1fr 1.4fr 1.6fr .7fr 1fr 1.2fr 1.2fr' }}>{['Commande', 'Client', 'Adresse', 'Pays', 'Montant', 'Livreur / lot', 'Statut'].map((h) => <span key={h} className="th">{h}</span>)}</div>
          {shown.slice(0, 60).map((o) => (
            <Link key={o.id} to={`/commandes/${encodeURIComponent(o.id)}`} className="grid items-center gap-3 border-b border-line px-5 py-2.5 text-[13px] hover:bg-surface2" style={{ gridTemplateColumns: '1fr 1.4fr 1.6fr .7fr 1fr 1.2fr 1.2fr' }}>
              <b>{o.id}</b><span>{o.name}<span className="block text-xs text-muted">{o.phone}</span></span><span>{o.area}{o.gps && <span className="block text-xs text-emerald-600 dark:text-emerald-300">GPS reçu</span>}</span><CountryTag c={o.country} /><b>{money(o)}</b>
              <span className="text-muted">{o.courier ? `${o.courier} · ${o.batch}` : '—'}</span><span className="flex flex-col items-start gap-0.5"><StatusBadge s={o.status} />{o.motif && <span className="text-[11.5px] text-muted">{MOTIFS[o.motif]}</span>}</span>
            </Link>
          ))}
        </div></div>
      </Card>
      <Modal open={confirmSend} onClose={() => setConfirmSend(false)} title="Envoyer à la 3PL"
        footer={<><Button onClick={() => setConfirmSend(false)}>Annuler</Button><Button variant="primary" onClick={() => { dispatch({ type: 'status', ids: ready.map((o) => o.id), status: 'envoyee' }); toast(`${ready.length} commandes envoyées à la 3PL`); setConfirmSend(false); setTab('transit') }}><PackageCheck size={15} />Créer le lot et envoyer</Button></>}>
        <div className="flex flex-col gap-2 text-[13px]">
          <p>{ready.length} commandes confirmées vont être regroupées dans un nouveau lot.</p>
          <p className="text-muted">Intégration actuelle : export Google Sheet partagé avec la 3PL. Les adresses avec position GPS incluent un lien Google Maps pour le livreur.</p>
        </div>
      </Modal>
    </>
  )
}
