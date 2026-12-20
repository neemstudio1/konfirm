import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2, CircleAlert, Headphones, MessageCircle, Phone, PhoneCall, PhoneOutgoing, Play, Sparkles } from 'lucide-react'
import { useApp, useOrders } from '../store'
import { COUNTRIES, DAY_MS } from '../data/mock'
import { Call, CallResult, LANGS, PHONE_USD, RESULT, USD_XOF, VOICE_AI_USD, fmtDur, marketName, phoneRate, waRate } from '../data/calls'
import { Button, CountryTag, Drawer, Modal, PageHeader, Seg, Select, Toggle, cx } from '../components/ui'
import { C, HeroKpis, Legend, Panel, StatStrip, TH, TrendChart, nf } from '../components/viz'
import { buckets } from '../lib/analytics'

const toneCls = { pos: 'bg-pos/10 text-pos', neg: 'bg-neg/10 text-neg', warn: 'bg-warn/15 text-warn', info: 'bg-info/10 text-info', muted: 'bg-surface2 text-muted ring-1 ring-inset ring-line' }
const ResultPill = ({ r }: { r: CallResult }) => <span className={cx('inline-flex whitespace-nowrap rounded-md px-2 py-[3px] text-[11.5px] font-semibold', toneCls[RESULT[r].tone])}>{RESULT[r].label}</span>
const ChannelTag = ({ c }: { c: 'whatsapp' | 'phone' }) => (
  <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px]">{c === 'whatsapp' ? <MessageCircle size={13} className="text-c2" /> : <Phone size={13} className="text-c3" />}{c === 'whatsapp' ? 'WhatsApp' : 'Téléphone'}</span>
)

export default function Calls() {
  const { state, dispatch, filters, startCalls, openAssistant } = useApp()
  const cs = state.settings.calls
  const setCs = (p: any) => dispatch({ type: 'settings', patch: { calls: { ...cs, ...p } } })
  const orders = useOrders()
  const all = useOrders({ ignorePeriod: true })
  const ids = useMemo(() => new Set(orders.map((o) => o.id)), [orders])
  const omap = useMemo(() => Object.fromEntries(all.map((o) => [o.id, o])), [all])
  const calls = state.calls.filter((c) => ids.has(c.orderId) && c.at >= filters.period.from && c.at <= filters.period.to)
  const [open, setOpen] = useState<Call | null>(null)
  const [wave, setWave] = useState(false)
  const [params] = useSearchParams()
  const [tab, setTab] = useState<'history' | 'settings' | 'costs'>((params.get('tab') as any) || 'history')

  const answered = calls.filter((c) => c.dur > 0 && c.result !== 'messagerie')
  const conf = calls.filter((c) => c.result === 'confirmee')
  const cost = calls.reduce((s, c) => s + c.cost, 0)
  const wa = calls.filter((c) => c.channel === 'whatsapp'), ph = calls.filter((c) => c.channel === 'phone')
  const rate = (a: number, b: number) => (b ? (a / b) * 100 : 0)
  const bs = useMemo(() => buckets(Math.max(filters.period.from, Date.now() - 30 * DAY_MS), filters.period.to, 'day'), [filters.period])
  const pts = bs.map((b) => {
    const l = calls.filter((c) => c.at >= b.from && c.at <= b.to)
    return { label: b.label, n: l.length, ans: l.filter((c) => c.dur > 0 && c.result !== 'messagerie').length, conf: l.filter((c) => c.result === 'confirmee').length }
  })
  const results = (Object.keys(RESULT) as CallResult[]).map((k) => ({ k, n: calls.filter((c) => c.result === k).length })).filter((x) => x.n).sort((a, b) => b.n - a.n)

  // cibles possibles pour une vague d'appels
  const targets = {
    injoignable: all.filter((o) => o.status === 'injoignable'),
    sans_reponse: all.filter((o) => ['contactee', 'discussion'].includes(o.status) && o.relances >= cs.afterRelances),
    gros: all.filter((o) => ['contactee', 'discussion', 'injoignable'].includes(o.status) && o.amountXof >= cs.bigBasket),
    reportee: all.filter((o) => o.status === 'reportee'),
  }
  const [target, setTarget] = useState<keyof typeof targets>('injoignable')
  const cloud = state.sessions.some((s) => s.mode === 'cloud' && s.status === 'connecte')

  return (
    <>
      <PageHeader title="Appels IA"
        sub="L’agent vocal appelle les clients qui ne répondent pas aux messages, sur WhatsApp ou sur leur numéro, et met la commande à jour tout seul"
        right={<><span className="rounded-md bg-c3/10 px-2 py-1 text-[11.5px] font-bold uppercase tracking-wide text-c3">Forfait Business</span><Button variant="primary" onClick={() => setWave(true)}><PhoneOutgoing size={15} />Lancer une vague d’appels</Button></>} />

      {state.live.length > 0 && (
        <Panel title="En ce moment" sub={`${state.live.filter((l) => l.stage !== 'done').length} / ${cs.concurrency} lignes occupées`}>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {state.live.map((l) => {
              const o = omap[l.orderId]
              return (
                <div key={l.id} className={cx('flex flex-col gap-2.5 rounded-xl p-4 ring-1 ring-inset transition', l.stage === 'done' ? 'bg-surface2/60 ring-line' : 'bg-brandsoft/50 ring-brand/30')}>
                  <div className="flex items-center justify-between gap-2"><b className="truncate text-[13.5px]">{o?.name}</b><ChannelTag c={l.channel} /></div>
                  <span className="text-[12px] text-muted">{o?.id} · {marketName(o?.country)} · {nf(o?.amountXof || 0)} FCFA</span>
                  <div className="flex h-7 items-center gap-[3px]">
                    {l.stage === 'talk' ? Array.from({ length: 22 }, (_, i) => <span key={i} className="w-[3px] animate-pulse rounded-full bg-c1" style={{ height: `${20 + ((i * 37) % 70)}%`, animationDelay: `${(i % 6) * 0.12}s` }} />)
                      : l.stage === 'done' ? <ResultPill r={l.result!} />
                      : <span className="flex items-center gap-2 text-[12.5px] font-semibold text-brandink"><PhoneCall size={14} className="animate-bounce" />{l.stage === 'permission' ? 'Demande d’autorisation d’appel envoyée…' : 'Ça sonne…'}</span>}
                  </div>
                </div>
              )
            })}
          </div>
        </Panel>
      )}

      <HeroKpis items={[
        { label: 'Appels passés', info: 'Tous les appels de l’agent vocal sur la période, décrochés ou non.', v: nf(calls.length), spark: pts.map((p) => p.n), sub: `${nf(wa.length)} WhatsApp · ${nf(ph.length)} téléphone` },
        { label: 'Taux de décroché', info: 'Appels où le client a parlé à l’agent ÷ appels passés.', v: nf(rate(answered.length, calls.length), 1), u: '%', spark: pts.map((p) => (p.n ? (p.ans / p.n) * 100 : null)) },
        { label: 'Confirmées par appel', info: 'Commandes confirmées pendant l’appel ÷ appels décrochés.', v: nf(rate(conf.length, answered.length), 1), u: '%', spark: pts.map((p) => (p.ans ? (p.conf / p.ans) * 100 : null)), sub: `${nf(conf.length)} commandes sauvées` },
        { label: 'Coût par commande confirmée', info: `Voix IA (${VOICE_AI_USD} $/min) + minutes WhatsApp ou téléphone, convertis à ${USD_XOF} FCFA le dollar.`, v: nf(conf.length ? cost / conf.length : 0), u: 'FCFA' },
      ]} />
      <StatStrip items={[
        { label: 'Décroché WhatsApp', v: nf(rate(wa.filter((c) => c.dur > 0 && c.result !== 'messagerie').length, wa.length), 0), u: '%' },
        { label: 'Décroché téléphone', v: nf(rate(ph.filter((c) => c.dur > 0 && c.result !== 'messagerie').length, ph.length), 0), u: '%' },
        { label: 'Durée moyenne', v: fmtDur(Math.round(answered.reduce((s, c) => s + c.dur, 0) / (answered.length || 1))) },
        { label: 'Appels WhatsApp refusés', v: nf(calls.filter((c) => c.result === 'sans_permission').length), title: 'Le client n’a pas autorisé les appels de la boutique sur WhatsApp' },
        { label: 'Rappels demandés', v: nf(calls.filter((c) => c.result === 'rappel').length) },
        { label: 'Coût total', v: nf(cost), u: 'FCFA' },
      ]} />

      <Seg value={tab} onChange={setTab} items={[['history', 'Historique'], ['settings', 'Réglages et connexions'], ['costs', 'Coûts par marché']]} />

      {tab === 'history' && <>
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <Panel title="Appels, décrochés et confirmées" sub="par jour">
            <Legend items={[{ label: 'Appels passés', color: C.c1 }, { label: 'Décrochés', color: C.c2 }, { label: 'Confirmées', color: C.c3, kind: 'dot' }]} />
            <TrendChart data={pts} height={240} tipFmt={(v) => nf(v)} series={[{ key: 'n', name: 'Appels passés', color: C.c1, kind: 'area' }, { key: 'ans', name: 'Décrochés', color: C.c2, kind: 'line' }, { key: 'conf', name: 'Confirmées', color: C.c3, kind: 'dots' }]} />
          </Panel>
          <Panel title="Issue des appels" sub={`${nf(calls.length)} appels`}>
            <div className="flex flex-col gap-3.5">
              {results.map((x) => (
                <div key={x.k} className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-[13px]"><span>{RESULT[x.k].label}</span><span className="tnum"><b>{nf(rate(x.n, calls.length), 0)} %</b> <span className="text-muted">· {x.n}</span></span></div>
                  <div className="h-[7px] rounded-full bg-surface2"><div className={cx('h-full rounded-full', x.k === 'confirmee' ? 'bg-c3' : 'bg-c1')} style={{ width: `${rate(x.n, results[0].n)}%` }} /></div>
                </div>
              ))}
            </div>
          </Panel>
        </div>

        <Panel title="Derniers appels" sub="clique sur une ligne pour écouter et lire la transcription">
          <div className="-mx-2 overflow-x-auto"><div className="min-w-[1000px] px-2">
            <div className="grid items-center gap-4 border-b border-line pb-2.5" style={{ gridTemplateColumns: COLS }}>
              <TH sort active>Date</TH><TH>Client · commande</TH><TH>Marché</TH><TH>Canal</TH><TH>Langue</TH><TH right>Durée</TH><TH>Issue</TH><TH right>Coût (FCFA)</TH>
            </div>
            {calls.slice(0, 40).map((c) => {
              const o = omap[c.orderId]
              return (
                <button key={c.id} onClick={() => setOpen(c)} className="grid w-full items-center gap-4 border-b border-line py-2.5 text-left text-[13px] last:border-0 hover:bg-surface2/60" style={{ gridTemplateColumns: COLS }}>
                  <span className="tnum text-muted">{new Date(c.at).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
                  <span className="flex flex-col"><b className="text-[13.5px]">{o?.name}</b><span className="text-[12px] text-muted">{c.orderId} · {nf(o?.amountXof || 0)} FCFA</span></span>
                  <span><CountryTag c={o?.country} /></span>
                  <ChannelTag c={c.channel} />
                  <span className="text-muted">{c.lang}</span>
                  <span className="tnum text-right">{fmtDur(c.dur)}</span>
                  <span><ResultPill r={c.result} /></span>
                  <span className="tnum text-right font-semibold">{c.cost ? nf(c.cost) : '0'}</span>
                </button>
              )
            })}
            {!calls.length && <p className="py-8 text-center text-[13px] text-muted">Aucun appel sur la période. Lance une vague d’appels pour voir l’agent au travail.</p>}
          </div></div>
        </Panel>
      </>}

      {tab === 'settings' && <Settings cs={cs} setCs={setCs} cloud={cloud} />}
      {tab === 'costs' && <Costs />}

      <Modal open={wave} onClose={() => setWave(false)} title="Lancer une vague d’appels" width="max-w-xl"
        footer={<><Button onClick={() => setWave(false)}>Annuler</Button><Button variant="primary" disabled={!targets[target].length} onClick={() => { startCalls(targets[target].slice(0, 30).map((o) => o.id)); setWave(false); setTab('history') }}><PhoneOutgoing size={15} />Appeler {Math.min(30, targets[target].length)} clients</Button></>}>
        <div className="flex flex-col gap-4">
          <span className="text-[13px] text-muted">Qui l’agent doit-il appeler ?</span>
          {([['injoignable', 'Injoignables sur WhatsApp', 'Aucune réponse après toutes les relances'], ['sans_reponse', `Sans réponse après ${cs.afterRelances} relances`, 'Pour ne pas attendre la fin des relances'], ['gros', `Gros paniers (≥ ${nf(cs.bigBasket)} FCFA)`, 'Pas encore confirmés : on appelle tout de suite'], ['reportee', 'Livraisons reportées', 'Pour caler la nouvelle date']] as [keyof typeof targets, string, string][]).map(([k, l, d]) => (
            <button key={k} onClick={() => setTarget(k)} className={cx('flex items-center gap-3 rounded-xl px-4 py-3 text-left ring-1 ring-inset', target === k ? 'bg-brandsoft ring-brand' : 'ring-line hover:bg-surface2')}>
              <span className="flex flex-1 flex-col"><b className="text-[13.5px]">{l}</b><span className="text-[12.5px] text-muted">{d}</span></span><b className="tnum text-[17px]">{targets[k].length}</b>
            </button>
          ))}
          <p className="flex items-start gap-2 text-[12.5px] text-muted"><CircleAlert size={14} className="mt-0.5 shrink-0" />Canal : {cs.strategy === 'wa_then_phone' ? 'WhatsApp d’abord, puis téléphone si le client n’autorise pas l’appel WhatsApp ou n’a pas WhatsApp' : cs.strategy === 'wa' ? 'WhatsApp uniquement' : 'téléphone uniquement'} · {cs.concurrency} appels en parallèle · entre {cs.window[0]} h et {cs.window[1]} h, heure locale du client.</p>
        </div>
      </Modal>

      {open && (
        <Drawer open onClose={() => setOpen(null)} title={<div className="flex flex-col"><b className="text-base">{omap[open.orderId]?.name} · {open.orderId}</b><span className="text-xs text-muted">{new Date(open.at).toLocaleString('fr-FR')} · {open.channel === 'whatsapp' ? 'Appel WhatsApp' : 'Appel téléphonique'} · {open.lang}</span></div>}>
          <div className="flex flex-col gap-4 p-5">
            <div className="flex flex-wrap items-center gap-3"><ResultPill r={open.result} /><span className="tnum text-[13px] text-muted">{fmtDur(open.dur)} · {nf(open.cost)} FCFA</span></div>
            {open.dur > 0 && cs.record && (
              <div className="flex items-center gap-3 rounded-xl bg-surface2 px-3 py-2.5">
                <button aria-label="Écouter l’enregistrement" className="flex h-9 w-9 items-center justify-center rounded-full bg-brand text-white"><Play size={15} /></button>
                <div className="flex h-8 flex-1 items-center gap-[2px]">{Array.from({ length: 60 }, (_, i) => <span key={i} className="flex-1 rounded-full bg-c1/40" style={{ height: `${15 + ((i * 53) % 80)}%` }} />)}</div>
                <span className="tnum text-xs text-muted">{fmtDur(open.dur)}</span>
              </div>
            )}
            <div className="flex flex-col gap-1.5 rounded-xl border border-line p-3.5"><span className="flex items-center gap-1.5 text-[12px] font-semibold text-brandink"><Sparkles size={13} />Résumé de l’agent</span><span className="text-[13px]">{open.summary}</span></div>
            {open.transcript.length > 0 && <div className="flex flex-col gap-2">
              <span className="text-[13px] font-semibold">Transcription</span>
              {open.transcript.map((l, i) => (
                <div key={i} className={cx('max-w-[85%] rounded-2xl px-3.5 py-2 text-[13px]', l.who === 'agent' ? 'self-start bg-brandsoft' : 'self-end bg-surface2')}><span className="mb-0.5 block text-[11px] font-semibold text-muted">{l.who === 'agent' ? 'Agent IA' : 'Client'}</span>{l.text}</div>
              ))}
            </div>}
            <div className="flex flex-wrap gap-2">
              <Link to={`/commandes/${encodeURIComponent(open.orderId)}`} className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-line px-3.5 text-[13px] font-medium hover:bg-surface2">Ouvrir la commande</Link>
              <Button onClick={() => { startCalls([open.orderId]); setOpen(null) }}><PhoneOutgoing size={15} />Rappeler</Button>
              <Button onClick={() => { setOpen(null); openAssistant(`Analyse cet appel de confirmation (${open.orderId}, issue : ${RESULT[open.result].label}). Qu’est-ce que l’agent aurait pu mieux faire ?`) }}><Sparkles size={15} />Analyser</Button>
            </div>
          </div>
        </Drawer>
      )}
    </>
  )
}
const COLS = '110px minmax(180px,1.4fr) 70px 110px .8fr 90px 150px 100px'

function Check({ ok, label, sub }: { ok: boolean; label: string; sub: string }) {
  return (
    <div className="flex items-start gap-3">
      {ok ? <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-pos" /> : <CircleAlert size={17} className="mt-0.5 shrink-0 text-warn" />}
      <span className="flex flex-col"><span className="text-[13.5px] font-semibold">{label}</span><span className="text-[12.5px] text-muted">{sub}</span></span>
    </div>
  )
}

function Settings({ cs, setCs, cloud }: { cs: any; setCs: (p: any) => void; cloud: boolean }) {
  return (
    <div className="grid items-start gap-5 xl:grid-cols-2">
      <Panel title="Quand appeler" sub="l’agent appelle seulement si les messages n’ont pas suffi">
        <div className="flex items-center justify-between gap-3"><span className="flex flex-col"><b className="text-[13.5px]">Appels IA activés</b><span className="text-[12.5px] text-muted">Facturés à la minute en plus du forfait</span></span><Toggle on={cs.on} onChange={(v) => setCs({ on: v })} label="Appels IA activés" /></div>
        <label className="flex flex-col gap-2 text-[13px]"><span className="flex justify-between"><span className="text-muted">Appeler après combien de relances WhatsApp sans réponse</span><b className="tnum">{cs.afterRelances}</b></span><input type="range" min={0} max={4} value={cs.afterRelances} onChange={(e) => setCs({ afterRelances: +e.target.value })} className="accent-[rgb(var(--c1))]" /></label>
        <label className="flex flex-col gap-2 text-[13px]"><span className="flex justify-between"><span className="text-muted">Appeler tout de suite les paniers à partir de</span><b className="tnum">{nf(cs.bigBasket)} FCFA</b></span><input type="range" min={10000} max={150000} step={5000} value={cs.bigBasket} onChange={(e) => setCs({ bigBasket: +e.target.value })} className="accent-[rgb(var(--c1))]" /></label>
        <div className="flex items-center justify-between gap-3 text-[13px]"><span className="text-muted">Appeler aussi les livraisons reportées la veille</span><Toggle on={cs.reportees} onChange={(v) => setCs({ reportees: v })} label="Livraisons reportées" /></div>
        <div className="grid grid-cols-3 gap-3 text-[13px]">
          <label className="flex flex-col gap-1.5"><span className="text-muted">Dès</span><Select label="Heure de début" value={String(cs.window[0])} onChange={(v) => setCs({ window: [+v, cs.window[1]] })} options={[8, 9, 10].map((h) => [String(h), `${h} h`])} /></label>
          <label className="flex flex-col gap-1.5"><span className="text-muted">Jusqu’à</span><Select label="Heure de fin" value={String(cs.window[1])} onChange={(v) => setCs({ window: [cs.window[0], +v] })} options={[18, 19, 20, 21].map((h) => [String(h), `${h} h`])} /></label>
          <label className="flex flex-col gap-1.5"><span className="text-muted">Essais max.</span><Select label="Essais" value={String(cs.maxTries)} onChange={(v) => setCs({ maxTries: +v })} options={[1, 2, 3].map((h) => [String(h), `${h}`])} /></label>
        </div>
        <label className="flex flex-col gap-2 text-[13px]"><span className="flex justify-between"><span className="text-muted">Appels en parallèle</span><b className="tnum">{cs.concurrency}</b></span><input type="range" min={2} max={40} value={cs.concurrency} onChange={(e) => setCs({ concurrency: +e.target.value })} className="accent-[rgb(var(--c1))]" /><span className="text-[12px] text-muted">Limité par l’abonnement du fournisseur de voix (6 à 40 selon l’offre ElevenLabs).</span></label>
      </Panel>

      <Panel title="Canal et voix" sub="la minute WhatsApp coûte 60 à 140 fois moins cher qu’une minute d’appel classique">
        <Seg value={cs.strategy} onChange={(v) => setCs({ strategy: v })} items={[['wa_then_phone', 'WhatsApp puis tél.'], ['wa', 'WhatsApp seul'], ['phone', 'Téléphone seul']]} />
        <div className="grid gap-3 text-[13px] sm:grid-cols-2">
          <label className="flex flex-col gap-1.5"><span className="text-muted">Voix de l’agent</span><Select label="Voix" value={cs.voice} onChange={(v) => setCs({ voice: v })} options={[['Awa · voix féminine, français d’Afrique de l’Ouest', 'Awa · féminine, Afrique de l’Ouest'], ['Koffi · voix masculine, français d’Afrique de l’Ouest', 'Koffi · masculine, Afrique de l’Ouest'], ['Grace · voix féminine, anglais d’Afrique de l’Est', 'Grace · féminine, anglais'], ['Voix clonée de la boutique', 'Voix clonée de la boutique']]} /></label>
          <label className="flex flex-col gap-1.5"><span className="text-muted">Téléphonie classique</span><Select label="Fournisseur téléphone" value={cs.phoneProvider} onChange={(v) => setCs({ phoneProvider: v })} options={[['twilio', 'Twilio (numéro international)'], ['sip', 'SIP d’un opérateur ou agrégateur local'], ['telnyx', 'Telnyx'], ['sinch', 'Sinch']]} /></label>
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-[13px] text-muted">Langues que l’agent peut parler (il répond dans la langue du client)</span>
          <div className="flex flex-wrap gap-2">
            {LANGS.map((l) => (
              <button key={l.k} onClick={() => setCs({ langs: { ...cs.langs, [l.k]: !cs.langs[l.k] } })} className={cx('rounded-full px-3 py-1.5 text-[12.5px] font-semibold ring-1 ring-inset', cs.langs[l.k] ? 'bg-brandsoft text-brandink ring-brand/40' : 'text-muted ring-line')}>
                {l.l}{l.s === 'test' && ' · à tester'}{l.s === 'partner' && ' · via partenaire local'}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 text-[13px]"><span className="flex flex-col"><span>Enregistrer les appels</span><span className="text-[12px] text-muted">Le client est prévenu en début d’appel</span></span><Toggle on={cs.record} onChange={(v) => setCs({ record: v })} label="Enregistrer" /></div>
      </Panel>

      <Panel title="Pour appeler sur WhatsApp" sub="exigences de Meta" className="xl:col-span-2"
        foot="Meta interdit les appels sortants depuis un numéro américain, canadien, égyptien, vietnamien ou nigérian. Les numéros de nos 15 marchés sont acceptés. Les appels que le client passe lui-même vers la boutique sont gratuits.">
        <div className="grid gap-5 md:grid-cols-2">
          <Check ok={cloud} label="Numéro connecté par l’API officielle (Cloud API)" sub={cloud ? 'OK' : 'Les numéros connectés par QR code ne peuvent pas passer d’appels : connecte un numéro par l’API officielle.'} />
          <Check ok={false} label="Limite d’au moins 2 000 destinataires par jour" sub="S’obtient avec la vérification de l’entreprise et un bon historique d’envoi." />
          <Check ok={false} label="Modèle « demande d’autorisation d’appel » approuvé" sub="Le client choisit : autoriser 7 jours, toujours autoriser, ou refuser. 1 demande par jour, 2 par semaine au maximum." />
          <Check ok={false} label="Moyen de paiement ajouté dans WhatsApp Manager" sub="Meta facture chaque minute d’appel sortant." />
        </div>
        <div className="flex flex-wrap gap-2"><Link to="/whatsapp" className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-brand px-3.5 text-[13px] font-medium text-white hover:brightness-110"><Headphones size={15} />Connecter un numéro officiel</Link></div>
      </Panel>
    </div>
  )
}

function Costs() {
  const mins = 1.5
  const rows = COUNTRIES.map((c) => {
    const w = waRate(c.c), p = phoneRate(c.c)
    return { c, w, p, waCall: (w + VOICE_AI_USD) * mins * USD_XOF, phCall: p === null ? null : (p + VOICE_AI_USD) * mins * USD_XOF }
  })
  const CC = 'minmax(170px,1.3fr) 1fr 1fr .9fr 1fr 1fr'
  return (
    <Panel title="Coût d’un appel de confirmation" sub={`appel type de ${nf(mins, 1)} min · voix IA comprise · 1 $ ≈ ${USD_XOF} FCFA`}
      foot={`Prix publics relevés le 2 décembre 2026 : minute WhatsApp facturée par Meta (grille relayée par Twilio), appel vers mobile (grille Twilio), voix IA ElevenLabs Agents à ${VOICE_AI_USD} $ la minute hors modèle de langage. « À demander » : pas de prix public relevé. Un appel non décroché n’est pas facturé. Un opérateur ou agrégateur local (SIP) coûte généralement bien moins cher que Twilio ; c’est à négocier.`}>
      <div className="-mx-2 overflow-x-auto"><div className="min-w-[860px] px-2">
        <div className="grid items-center gap-4 border-b border-line pb-2.5" style={{ gridTemplateColumns: CC }}>
          <TH>Marché</TH><TH right>WhatsApp ($/min)</TH><TH right>Téléphone ($/min)</TH><TH right>Écart (minute)</TH><TH right>Appel WhatsApp (FCFA)</TH><TH right>Appel téléphone (FCFA)</TH>
        </div>
        {rows.map((r) => (
          <div key={r.c.c} className="grid items-center gap-4 border-b border-line py-2.5 text-[13px] last:border-0" style={{ gridTemplateColumns: CC }}>
            <span className="flex items-center gap-3"><CountryTag c={r.c.c} /><b className="text-[13.5px]">{r.c.n}</b></span>
            <span className="tnum text-right">{r.w.toFixed(4).replace('.', ',')}</span>
            <span className="tnum text-right">{r.p === null ? <span className="text-muted">à demander</span> : r.p.toFixed(4).replace('.', ',')}</span>
            <span className="tnum text-right font-semibold text-c3">{r.p === null ? '—' : `× ${nf(r.p / r.w, 0)}`}</span>
            <span className="tnum text-right font-semibold">{nf(r.waCall)}</span>
            <span className="tnum text-right">{r.phCall === null ? <span className="text-muted">—</span> : nf(r.phCall)}</span>
          </div>
        ))}
      </div></div>
      <span className="text-[12px] text-muted">Marchés avec un tarif téléphone relevé : {Object.keys(PHONE_USD).map((k) => marketName(k)).join(', ')}.</span>
    </Panel>
  )
}
