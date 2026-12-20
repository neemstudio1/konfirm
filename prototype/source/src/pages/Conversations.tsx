import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bot, ExternalLink, Search, UserRound } from 'lucide-react'
import { useApp, useOrders } from '../store'
import { SMAP, money, CMAP } from '../data/mock'
import { Button, Card, CountryTag, PageHeader, Seg, StatusBadge, ago, cx, initials } from '../components/ui'
import { ChatPanel } from '../components/Chat'
import { OrderActions } from '../components/OrderParts'

export default function Conversations() {
  const all = useOrders({ ignorePeriod: true })
  const { dispatch, toast } = useApp()
  const [filter, setFilter] = useState<'all' | 'unread' | 'human' | 'agent'>('all')
  const [q, setQ] = useState('')
  const threads = useMemo(() => all
    .filter((o) => o.messages.some((m) => m.who !== 'sys'))
    .filter((o) => filter === 'all' || (filter === 'unread' ? o.unread : filter === 'human' ? o.takeover || o.status === 'a_traiter' : !o.takeover))
    .filter((o) => !q || `${o.name} ${o.phone} ${o.id}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.messages[b.messages.length - 1].at - a.messages[a.messages.length - 1].at), [all, filter, q])
  const [cur, setCur] = useState<string | null>(null)
  const o = all.find((x) => x.id === cur) || threads[0]

  return (
    <>
      <PageHeader title="Conversations" sub="Tous les échanges WhatsApp de l’agent. Reprends la main quand tu veux." right={<Seg value={filter} onChange={setFilter} items={[['all', 'Toutes'], ['unread', 'Non lues'], ['human', 'Humain requis'], ['agent', 'Agent actif']]} />} />
      <div className="grid items-stretch gap-4 lg:grid-cols-[340px_minmax(0,1fr)_300px]">
        <Card className="flex max-h-[78vh] flex-col overflow-hidden">
          <label className="m-3 flex h-10 items-center gap-2 rounded-[10px] border border-line px-3 text-muted"><Search size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un client…" className="flex-1 bg-transparent text-[13px] text-ink outline-none" /></label>
          <div className="flex-1 overflow-y-auto border-t border-line">
            {threads.slice(0, 80).map((t) => {
              const last = t.messages[t.messages.length - 1]
              return (
                <button key={t.id} onClick={() => setCur(t.id)} className={cx('flex w-full gap-2.5 border-b border-line px-4 py-3 text-left hover:bg-surface2', o?.id === t.id && 'bg-brandsoft')}>
                  <span className="relative"><span className="flex h-9 w-9 items-center justify-center rounded-full bg-brandsoft text-xs font-bold text-brandink">{initials(t.name)}</span>{t.unread && <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-surface bg-brand" />}</span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex justify-between gap-2"><b className={cx('text-[13px]', t.unread ? 'font-bold' : 'font-semibold')}>{t.name}</b><span className="text-[11px] text-muted">{ago(last.at)}</span></span>
                    <span className="truncate text-xs text-muted">{last.who === 'agent' ? 'Agent : ' : last.who === 'human' ? 'Vous : ' : ''}{last.voice ? 'Message vocal' : last.text.replace(/\n/g, ' ')}</span>
                    <span className="flex items-center gap-1.5"><StatusBadge s={t.status} className="px-2 py-0.5 text-[11px]" />{t.takeover && <span className="text-[11px] font-semibold text-accent">Humain</span>}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </Card>

        {o ? (
          <Card className="flex max-h-[78vh] min-w-0 flex-col overflow-hidden">
            <div className="flex flex-wrap items-center gap-2.5 border-b border-line px-5 py-3.5">
              <div className="flex flex-1 flex-col"><b className="text-[15px]">{o.name}</b><span className="text-xs text-muted">{o.phone} · {o.id} · {CMAP[o.country].n}</span></div>
              <StatusBadge s={o.status} />
              <Button onClick={() => { dispatch({ type: 'takeover', id: o.id, on: !o.takeover }); toast(o.takeover ? 'Conversation rendue à l’agent' : 'Vous avez repris la main') }} className={cx(o.takeover && 'border-accent text-accent')}>
                {o.takeover ? <><Bot size={15} />Rendre à l’agent</> : <><UserRound size={15} />Reprendre la main</>}
              </Button>
            </div>
            <div className="flex-1 overflow-hidden"><ChatPanel order={o} height="h-[calc(78vh-230px)] min-h-[300px]" /></div>
          </Card>
        ) : <Card className="p-10 text-center text-muted">Aucune conversation.</Card>}

        {o && (
          <Card className="flex flex-col gap-3 p-4 lg:max-h-[78vh] lg:overflow-y-auto">
            <span className="text-[13px] font-semibold">Commande</span>
            <div className="flex flex-col gap-1 rounded-xl bg-surface2 p-3 text-[13px]">
              <span className="font-semibold">{o.product.name} × {o.qty}</span><span className="text-muted">{SMAP[o.store].name}</span>
              <span className="flex items-center justify-between pt-1"><CountryTag c={o.country} /><b>{money(o)}</b></span>
              <span className="text-xs text-muted">{o.area}</span>
            </div>
            <div className="rounded-xl border border-line bg-brandsoft p-3 text-[12.5px]"><b className="text-brandink">Agent :</b> {o.intent}{o.confidence ? ` · ${o.confidence} %` : ''}<br /><b className="text-brandink">Ensuite :</b> {o.next}</div>
            <OrderActions o={o} compact />
            <Link to={`/commandes/${encodeURIComponent(o.id)}`} className="inline-flex items-center gap-1 text-[13px] font-medium text-brandink hover:underline"><ExternalLink size={14} />Ouvrir la fiche complète</Link>
          </Card>
        )}
      </div>
    </>
  )
}
