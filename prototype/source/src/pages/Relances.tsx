import { useMemo, useState } from 'react'
import { BarsChart, C, nf } from '../components/viz'
import { Send } from 'lucide-react'
import { useApp, useOrders } from '../store'
import { CMAP, COUNTRIES } from '../data/mock'
import { Button, Card, CardHead, CountryTag, PageHeader, Select, Toggle, cx, hm } from '../components/ui'


export default function Relances() {
  const { state, dispatch, toast } = useApp()
  const orders = useOrders({ ignorePeriod: true })
  const s = state.settings
  const [market, setMarket] = useState('default')
  const [done, setDone] = useState<Record<string, boolean>>({})
  const setStep = (i: number, patch: any) => dispatch({ type: 'settings', patch: { steps: s.steps.map((st, j) => (j === i ? { ...st, ...patch } : st)) } })
  const setRule = (k: string, v: boolean) => dispatch({ type: 'settings', patch: { rules: { ...s.rules, [k]: v } } })

  const queue = useMemo(() => orders.filter((o) => ['contactee', 'reportee'].includes(o.status) || (o.status === 'injoignable' && o.motif === 'pas_reponse')).slice(0, 14).map((o, i) => {
    const c = CMAP[o.country]
    const local = new Date(Date.now() + (i + 1) * 23 * 60000)
    const step = o.status === 'reportee' ? 'Rappel report' : o.status === 'injoignable' ? 'Archivage' : `Relance ${o.relances + 1}`
    return { o, c, step, when: `${hm(local.getTime())} heure locale (${c.tzL})` }
  }), [orders])
  const clocks = [[0, 'Abidjan · Dakar · Bamako · Conakry'], [1, 'Douala · Kinshasa · Casablanca · Niamey'], [2, 'Lusaka · Lubumbashi'], [3, 'Nairobi']] as [number, string][]
  const utcNow = new Date()

  return (
    <>
      <PageHeader title="Relances" sub="La cadence que suit l’agent quand le client ne répond pas. Tout est calé sur l’heure locale du client." />
      <div className="grid items-start gap-4 [grid-template-columns:repeat(auto-fit,minmax(420px,1fr))]">
        <Card className="flex flex-col gap-3.5 p-5">
          <CardHead title="Cadence de relance" sub="Les délais sont modifiables. La colonne de droite indique la part des réponses obtenues à chaque étape."
            right={<Select label="Marché" value={market} onChange={setMarket} options={[['default', 'Tous les marchés (défaut)'], ...COUNTRIES.map((c) => [c.c, c.n] as [string, string])]} />} />
          {market !== 'default' && <p className="rounded-xl bg-accentsoft px-3 py-2 text-xs text-accent">Surcharge pour {CMAP[market].n} : modifie un délai pour ne l’appliquer qu’à ce marché.</p>}
          {s.steps.map((st, i) => (
            <div key={i} className={cx('flex items-center gap-3 rounded-xl bg-surface2 px-3 py-2.5', !st.on && 'opacity-55')}>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brandsoft text-xs font-bold text-brandink">{i + 1}</span>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-[13px] font-semibold">{st.label}</span>
                <input value={st.delay} onChange={(e) => setStep(i, { delay: e.target.value })} aria-label={`Délai étape ${i + 1}`} className="h-8 w-full max-w-[220px] rounded-lg border border-line bg-surface px-2 text-xs outline-none focus:border-brand" />
              </div>
              <span className="w-12 text-right text-xs text-muted">{st.resp ? `${st.resp} %` : '—'}</span>
              <Toggle on={st.on} onChange={(v) => setStep(i, { on: v })} label={`Activer ${st.label}`} />
            </div>
          ))}
        </Card>

        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-3.5 p-5">
            <CardHead title="Règles d’envoi" />
            {[
              ['quiet', 'Heures calmes 20 h – 8 h', 'Aucun message la nuit, en heure locale du client'],
              ['local', 'Fuseau du client', 'Chaque relance est calée sur le fuseau du pays de livraison'],
              ['weekend', 'Pas de relance le dimanche matin', 'Décale les envois de 8 h à 11 h le dimanche'],
              ['stop', 'Respecter « STOP »', 'Le client qui écrit STOP n’est plus relancé. Protège la note qualité du numéro.'],
              ['sms', 'Repli SMS', 'Si le numéro n’a pas WhatsApp, envoyer le récapitulatif par SMS'],
            ].map(([k, l, d]) => (
              <div key={k} className="flex items-center gap-3"><div className="flex flex-1 flex-col gap-0.5"><span className="text-[13px] font-semibold">{l}</span><span className="text-xs text-muted">{d}</span></div><Toggle on={!!s.rules[k]} onChange={(v) => setRule(k, v)} label={l} /></div>
            ))}
          </Card>
          <Card className="flex flex-col gap-3 p-5">
            <CardHead title="Heure locale maintenant" />
            <div className="grid grid-cols-2 gap-2">
              {clocks.map(([tz, l]) => { const d = new Date(utcNow.getTime() + (tz * 60 + utcNow.getTimezoneOffset()) * 60000); const h = d.getHours(); const quiet = h >= 20 || h < 8; return (
                <div key={tz} className="flex flex-col gap-0.5 rounded-xl bg-surface2 px-3 py-2.5"><span className="text-xs font-medium text-muted">UTC+{tz}</span><b className="text-[16px]">{hm(d.getTime())}</b><span className="text-[11.5px] text-muted">{l}</span>{quiet && <span className="text-[11px] font-semibold text-accent">Heures calmes</span>}</div>) })}
            </div>
          </Card>
          <Card className="flex flex-col gap-3 p-5">
            <CardHead title="Réponses par étape" sub="Part des clients qui répondent à chaque message" />
            <BarsChart data={s.steps.filter((x) => x.resp).map((x, i) => ({ label: i === 0 ? 'Template' : `Relance ${i}`, v: x.resp }))} height={190} yFmt={(v) => `${v} %`} tipFmt={(v) => `${nf(v)} %`} series={[{ key: 'v', name: 'Clients qui répondent', color: C.c1 }]} />
          </Card>
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4"><CardHead title="File des prochains envois" sub={`${queue.filter((x) => !done[x.o.id]).length} messages planifiés`} /></div>
        <div className="overflow-x-auto"><div className="min-w-[860px]">
          <div className="grid gap-3 border-y border-line bg-surface2 px-5 py-2.5" style={{ gridTemplateColumns: '1fr 1.4fr .8fr 1fr 1.8fr 1.2fr' }}>{['Commande', 'Client', 'Pays', 'Étape', 'Envoi prévu', ''].map((h) => <span key={h} className="th">{h}</span>)}</div>
          {queue.map(({ o, step, when }) => (
            <div key={o.id} className="grid items-center gap-3 border-b border-line px-5 py-2.5 text-[13px]" style={{ gridTemplateColumns: '1fr 1.4fr .8fr 1fr 1.8fr 1.2fr' }}>
              <b>{o.id}</b><span>{o.name}</span><CountryTag c={o.country} /><span>{step}</span><span className="text-muted">{done[o.id] ? 'Envoyée à l’instant' : when}</span>
              {done[o.id] ? <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-300">Envoyée</span> :
                <Button size="sm" variant="soft" onClick={() => { setDone({ ...done, [o.id]: true }); dispatch({ type: 'message', id: o.id, msg: { who: 'agent', at: Date.now(), tag: step, text: `Bonjour ${o.name.split(' ')[0]}, votre commande ${o.id} vous attend. Un clic suffit pour la confirmer.`, btns: ['Je confirme', 'Annuler'] } }); toast(`${step} envoyée à ${o.name}`) }}><Send size={13} />Envoyer maintenant</Button>}
            </div>
          ))}
        </div></div>
      </Card>
    </>
  )
}
