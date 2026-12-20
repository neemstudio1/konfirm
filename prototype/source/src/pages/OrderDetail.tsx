import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Bot, UserRound, StickyNote } from 'lucide-react'
import { useApp } from '../store'
import { SMAP, money } from '../data/mock'
import { Button, Card, CardHead, PageHeader, StatusBadge, ago, cx, dhm } from '../components/ui'
import { ChatPanel } from '../components/Chat'
import { OrderActions, OrderFacts } from '../components/OrderParts'

export default function OrderDetail() {
  const { id } = useParams()
  const { state, dispatch, toast } = useApp()
  const [note, setNote] = useState('')
  const o = state.orders.find((x) => x.id === decodeURIComponent(id || ''))
  if (!o) return <><Link to="/commandes" className="text-brandink">← Commandes</Link><p>Commande introuvable.</p></>
  const history = state.orders.filter((x) => x.phone === o.phone && x.id !== o.id)
  return (
    <>
      <Link to="/commandes" className="inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-ink"><ArrowLeft size={15} />Commandes</Link>
      <PageHeader title={`Commande ${o.id}`} sub={`${SMAP[o.store].name} · reçue ${ago(o.createdAt)} (${dhm(o.createdAt)}) · ${o.relances} relance(s)`}
        right={<>{o.test && <Link to="/tests" className="inline-flex items-center rounded-full bg-gold/25 px-2.5 py-1 text-[12px] font-semibold text-goldink dark:text-gold">Produit en test · liste d’attente</Link>}<StatusBadge s={o.status} className="text-[13px]" />
          <Button onClick={() => { dispatch({ type: 'takeover', id: o.id, on: !o.takeover }); toast(o.takeover ? 'Conversation rendue à l’agent' : 'Vous avez repris la main') }} className={cx(o.takeover && 'border-accent text-accent')}>
            {o.takeover ? <><Bot size={15} />Rendre la main à l’agent</> : <><UserRound size={15} />Reprendre la main</>}
          </Button></>} />
      <div className="grid items-start gap-4 [grid-template-columns:repeat(auto-fit,minmax(420px,1fr))]">
        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-4 p-5"><CardHead title="Détails" /><OrderFacts o={o} /></Card>
          <Card className="flex flex-col gap-3 p-5"><CardHead title="Actions" sub="Chaque action est tracée dans l’historique" /><OrderActions o={o} /></Card>
          <Card className="flex flex-col gap-3 p-5">
            <CardHead title="Historique" />
            <div className="flex flex-col">
              {[...o.events].sort((a, b) => a.at - b.at).map((e, i) => (
                <div key={i} className="flex gap-3">
                  <div className="flex flex-col items-center"><span className="mt-1 h-2.5 w-2.5 rounded-full bg-brand" /><span className="min-h-[22px] w-0.5 flex-1 bg-line" /></div>
                  <div className="flex flex-col gap-0.5 pb-3.5"><span className="text-[13px]">{e.text}</span><span className="text-[11.5px] text-muted">{dhm(e.at)} · {e.by}</span></div>
                </div>
              ))}
            </div>
          </Card>
          <Card className="flex flex-col gap-3 p-5">
            <CardHead title="Notes internes" sub="Visibles par l’équipe, jamais envoyées au client" />
            {o.notes.map((n, i) => <div key={i} className="rounded-xl bg-surface2 px-3 py-2 text-[13px]"><p>{n.text}</p><span className="text-[11.5px] text-muted">{n.by} · {ago(n.at)}</span></div>)}
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (!note.trim()) return; dispatch({ type: 'note', id: o.id, text: note.trim() }); setNote('') }}>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex. : client préfère être appelé après 17 h" className="h-10 flex-1 rounded-[10px] border border-line bg-surface px-3 text-[13px] outline-none focus:border-brand" />
              <Button type="submit"><StickyNote size={15} />Ajouter</Button>
            </form>
          </Card>
        </div>
        <div className="flex flex-col gap-4">
          <Card className="overflow-hidden"><div className="flex items-center justify-between border-b border-line px-5 py-3.5"><h3 className="text-[15px] font-semibold">Conversation WhatsApp</h3><span className="text-xs text-muted">{o.phone}</span></div><ChatPanel order={o} height="max-h-[600px] min-h-[380px]" /></Card>
          <Card className="flex flex-col gap-3 p-5">
            <CardHead title="Historique du client" sub="Commandes passées avec ce numéro, toutes boutiques" />
            {history.length === 0 ? <p className="text-[13px] text-muted">Première commande avec ce numéro.</p> : history.map((h) => (
              <Link key={h.id} to={`/commandes/${encodeURIComponent(h.id)}`} className="flex items-center justify-between rounded-xl bg-surface2 px-3 py-2 text-[13px] hover:ring-1 hover:ring-brand"><span>{h.id} · {h.product.name}</span><span className="flex items-center gap-2">{money(h)}<StatusBadge s={h.status} /></span></Link>
            ))}
          </Card>
        </div>
      </div>
    </>
  )
}
