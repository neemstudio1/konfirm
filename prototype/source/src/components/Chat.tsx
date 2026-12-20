import { useEffect, useRef, useState } from 'react'
import { MapPin, Mic, Send, Sparkles, Bot, UserRound } from 'lucide-react'
import { Msg, Order } from '../data/mock'
import { useApp } from '../store'
import { Button, cx, hm } from './ui'

const WAVE = [30, 55, 80, 45, 70, 95, 60, 40, 75, 50, 85, 35, 65, 90, 45, 70, 30, 55, 40, 25]

export function Bubble({ m, compact }: { m: Msg; compact?: boolean }) {
  if (m.who === 'sys') return <div className="mx-auto max-w-[90%] rounded-lg bg-surface2 px-3 py-1.5 text-center text-[11.5px] text-muted">{m.text}</div>
  const mine = m.who === 'agent' || m.who === 'human'
  return (
    <div className={cx('flex max-w-[84%] flex-col gap-2 px-3 py-2.5', mine ? 'self-end rounded-[14px] rounded-br-[4px] bg-brand text-white' : 'self-start rounded-[14px] rounded-bl-[4px] border border-line bg-surface')}>
      {m.tag && <span className="text-[10.5px] font-bold uppercase tracking-wide opacity-80">{m.tag}</span>}
      {m.voice && (
        <>
          <div className="flex items-center gap-2"><Mic size={15} /><div aria-hidden className="flex items-center gap-[2px]">{WAVE.map((v, i) => <span key={i} className="w-[3px] rounded-sm bg-muted" style={{ height: v * 0.18 }} />)}</div><span className="text-[11.5px] text-muted">{m.voice}</span></div>
          <span className="text-[10.5px] font-bold text-brandink">TRANSCRIPTION AUTOMATIQUE</span>
        </>
      )}
      {m.loc && <span className="flex items-center gap-1.5 text-xs font-semibold text-brandink"><MapPin size={14} />Position GPS partagée</span>}
      <span className={cx('whitespace-pre-line leading-[1.45]', compact ? 'text-[12.5px]' : 'text-[13px]')}>{m.text}</span>
      {m.btns && m.btns.length > 0 && <div className="flex flex-wrap gap-1.5">{m.btns.map((b) => <span key={b} className="rounded-full border border-white/35 bg-white/15 px-2.5 py-1 text-xs font-semibold">{b}</span>)}</div>}
      <span className={cx('flex items-center gap-1 text-[10.5px]', mine ? 'opacity-80' : 'text-muted')}>
        {m.who === 'agent' && <><Bot size={11} />Agent IA ·</>}{m.who === 'human' && <><UserRound size={11} />Vous ·</>} {hm(m.at)}
      </span>
    </div>
  )
}

const QUICK = ['Bonjour, je confirme votre commande pour aujourd’hui ?', 'Pouvez-vous partager votre position pour le livreur ?', 'Le livreur va vous appeler dans l’heure.', 'Quelle date vous arrange pour la livraison ?']

export function ChatPanel({ order, height = 'max-h-[520px]', composer = true }: { order: Order; height?: string; composer?: boolean }) {
  const { dispatch, toast } = useApp()
  const [draft, setDraft] = useState('')
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }) }, [order.messages.length, order.id])
  useEffect(() => { if (order.unread) dispatch({ type: 'read', id: order.id }) }, [order.id])
  const send = (text: string) => {
    if (!text.trim()) return
    dispatch({ type: 'message', id: order.id, msg: { who: 'human', at: Date.now(), text: text.trim() }, markRead: true })
    if (!order.takeover) dispatch({ type: 'takeover', id: order.id, on: true })
    setDraft('')
    toast('Message envoyé sur WhatsApp')
  }
  return (
    <div className="flex flex-col">
      <div className={cx('flex flex-col gap-2.5 overflow-y-auto bg-surface2/60 p-4', height)}>
        {order.messages.map((m, i) => <Bubble key={i} m={m} />)}
        <div ref={end} />
      </div>
      {composer && (
        <div className="flex flex-col gap-2 border-t border-line p-3">
          <div className="flex items-center gap-2 text-xs text-muted">
            {order.takeover ? <><UserRound size={14} className="text-accent" />Vous avez la main : l’agent est en pause sur cette conversation.</> : <><Sparkles size={14} className="text-brandink" />L’agent IA répond automatiquement. Écrire ici vous donne la main.</>}
          </div>
          <div className="flex flex-wrap gap-1.5">{QUICK.map((q) => <button key={q} onClick={() => send(q)} className="rounded-full border border-line px-2.5 py-1 text-[11.5px] text-muted hover:border-brand hover:text-ink">{q.slice(0, 38)}…</button>)}</div>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); send(draft) }}>
            <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Écrire au client sur WhatsApp…" aria-label="Message" className="h-11 flex-1 rounded-[10px] border border-line bg-surface px-3 text-[13px] outline-none focus:border-brand" />
            <Button variant="primary" className="h-11" type="submit"><Send size={15} />Envoyer</Button>
          </form>
        </div>
      )}
    </div>
  )
}
