import { useState } from 'react'
import { Bot, FlaskConical, Send } from 'lucide-react'
import { classify, useApp } from '../store'
import { STATUS, TEMPLATES } from '../data/mock'
import { Bubble } from '../components/Chat'
import { Button, Card, CardHead, PageHeader, Pill, StatusBadge, Toggle, cx } from '../components/ui'

const EXAMPLES = ['Oui je confirme', 'C’est combien la livraison ?', 'Je n’ai rien commandé', 'Sur la pub c’était moins cher', 'Livrez-moi lundi svp', 'Je suis à Yaoundé maintenant, vous pouvez livrer chez mon frère ?', 'hmm']

export default function Agent() {
  const { state, dispatch, toast } = useApp()
  const s = state.settings
  const [tpl, setTpl] = useState(TEMPLATES[0].name)
  const [sim, setSim] = useState('')
  const [simLog, setSimLog] = useState<{ q: string; r: ReturnType<typeof classify> }[]>([])
  const setAgent = (k: string, v: boolean) => dispatch({ type: 'settings', patch: { agent: { ...s.agent, [k]: v } } })
  const t = TEMPLATES.find((x) => x.name === tpl)!
  const greet = s.tone === 'pro' ? 'Bonjour Madame Kouassi,' : s.tone === 'direct' ? 'Aya, commande reçue.' : 'Bonjour Aya, merci pour votre commande !'
  const preview = t.name === 'confirmation_commande'
    ? `${greet}\n\nWhey Protein 2 kg × 1\nTotal à payer à la livraison : 32 500 FCFA\nAdresse : Cocody Angré, Abidjan\n\nVotre commande est en préparation. Nos livreurs vous appelleront pour fixer l’heure.`
    : t.body.replace('{{1}}', 'Aya').replace('{{2}}', '#KO-2481').replace('{{3}}', 'Kola Nutrition')
  const run = (q: string) => { if (!q.trim()) return; setSimLog([{ q, r: classify(q, { amountXof: 32500, country: 'CI' } as any, s.threshold) }, ...simLog].slice(0, 6)); setSim('') }

  return (
    <>
      <PageHeader title="Agent IA" sub="L’agent n’agit qu’à travers des actions définies : il ne peut ni modifier un prix ni inventer une promotion." />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-3 p-5">
            <CardHead title="Comportement" />
            {[
              ['auto', 'Confirmation automatique', 'Le bouton « Je confirme » passe la commande en Confirmée sans validation humaine'],
              ['loc', 'Demander la position GPS', 'Après confirmation, demande au client de partager sa position pour le livreur'],
              ['voice', 'Comprendre les messages vocaux', 'Transcription automatique avant analyse (français, anglais, darija ; langues locales en test)'],
              ['reminder', 'Rappel la veille des reports', 'Template « rappel_report » à 18 h heure locale'],
              ['ship', 'Message « livreur en route »', 'Envoyé quand la 3PL passe le colis en tournée'],
              ['upsell', 'Proposer un 2e produit à la confirmation', 'Offre « 2 produits » quand le client confirme. Augmente le panier, peut baisser le taux de confirmation.'],
            ].map(([k, l, d]) => (
              <div key={k} className="flex items-center gap-3 rounded-xl bg-surface2 px-3 py-2.5"><div className="flex flex-1 flex-col gap-0.5"><span className="text-[13px] font-semibold">{l}</span><span className="text-xs text-muted">{d}</span></div><Toggle on={!!s.agent[k]} onChange={(v) => { setAgent(k, v); toast(`${l} : ${v ? 'activé' : 'désactivé'}`) }} label={l} /></div>
            ))}
          </Card>

          <Card className="flex flex-col gap-3 p-5">
            <CardHead title="Escalade et ton" />
            <label className="flex flex-col gap-2 text-[13px]">Seuil de confiance : <b>{s.threshold} %</b>
              <input type="range" min={50} max={95} step={5} value={s.threshold} onChange={(e) => dispatch({ type: 'settings', patch: { threshold: +e.target.value } })} className="accent-[#1D5FD6]" />
            </label>
            <p className="text-xs text-muted">En dessous de ce seuil, la commande passe dans « À traiter » au lieu d’être mise à jour automatiquement.</p>
            <div className="flex flex-wrap items-center gap-2"><span className="text-xs font-medium text-muted">Ton</span>
              {([['chaleureux', 'Chaleureux'], ['pro', 'Professionnel'], ['direct', 'Direct et court']] as const).map(([k, l]) => <button key={k} onClick={() => dispatch({ type: 'settings', patch: { tone: k } })} className={cx('h-9 rounded-full border px-3.5 text-[12.5px] font-semibold', s.tone === k ? 'border-brand bg-brand text-white' : 'border-line bg-surface')}>{l}</button>)}
            </div>
          </Card>

          <Card className="flex flex-col gap-3 p-5">
            <CardHead title="Tester l’agent" sub="Tape une réponse de client : tu vois l’intention détectée, le statut appliqué et la réponse envoyée." right={<FlaskConical size={16} className="text-muted" />} />
            <div className="flex flex-wrap gap-1.5">{EXAMPLES.map((e) => <button key={e} onClick={() => run(e)} className="rounded-full border border-line px-2.5 py-1 text-xs hover:border-brand">{e}</button>)}</div>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); run(sim) }}>
              <input value={sim} onChange={(e) => setSim(e.target.value)} placeholder="Message du client…" className="h-10 flex-1 rounded-[10px] border border-line bg-surface px-3 text-[13px] outline-none focus:border-brand" />
              <Button variant="primary" type="submit"><Send size={15} />Tester</Button>
            </form>
            {simLog.map(({ q, r }, i) => (
              <div key={i} className="grid gap-3 rounded-xl border border-line p-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5 text-[13px]"><span className="text-xs text-muted">Client</span><span>« {q} »</span>
                  <span className="mt-1 flex flex-wrap items-center gap-2"><Pill className="bg-brandsoft text-brandink">{r.intent}</Pill><span className="text-xs text-muted">confiance {r.confidence} %</span></span>
                  <span className="flex items-center gap-2"><span className="text-xs text-muted">Statut →</span><StatusBadge s={r.status} />{r.escalate && <span className="text-xs font-semibold text-accent">escaladé (sous le seuil de {s.threshold} %)</span>}</span>
                </div>
                <div className="flex flex-col gap-1.5"><span className="text-xs text-muted">Réponse de l’agent</span>{r.reply ? <Bubble m={{ who: 'agent', at: Date.now(), text: r.reply }} /> : <span className="text-[13px] text-muted">Pas de réponse automatique : un humain prend le relais.</span>}</div>
              </div>
            ))}
          </Card>

          <Card className="overflow-hidden">
            <div className="px-5 py-4"><CardHead title="Templates WhatsApp" sub="Les messages qui ouvrent une conversation doivent être approuvés par Meta" /></div>
            {TEMPLATES.map((x) => (
              <button key={x.name} onClick={() => setTpl(x.name)} className={cx('flex w-full items-center gap-3 border-t border-line px-5 py-3 text-left hover:bg-surface2', tpl === x.name && 'bg-brandsoft')}>
                <div className="flex flex-1 flex-col gap-0.5"><span className="font-mono text-[12.5px] font-semibold">{x.name}</span><span className="text-xs text-muted">{x.desc}</span></div>
                <span className="text-xs text-muted">{x.cat} · {x.lang}</span>
                <Pill className={x.status === 'Approuvé' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'}>{x.status}</Pill>
              </button>
            ))}
          </Card>
        </div>

        <Card className="sticky top-4 flex flex-col items-center gap-3 p-5">
          <span className="self-start text-[15px] font-semibold">Aperçu côté client</span>
          <div className="flex w-[290px] max-w-full flex-col overflow-hidden rounded-[34px] border-[8px] border-[#0A1222] bg-surface2">
            <div className="flex items-center gap-2.5 bg-[#0A1222] px-3.5 py-3 text-white"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1D5FD6] text-[11px] font-bold">KO</span><span className="flex flex-col"><span className="text-[13px] font-semibold">Kola Nutrition</span><span className="text-[10.5px] text-[#8494AD]">Compte professionnel</span></span></div>
            <div className="flex min-h-[420px] flex-col gap-2 p-3">
              <div className="flex max-w-[92%] flex-col gap-1.5 self-start rounded-xl rounded-bl-sm border border-line bg-surface p-2.5">
                {t.name === 'confirmation_commande' && <div className="mb-1 flex h-24 items-center justify-center rounded-lg bg-brandsoft text-xs font-semibold text-brandink">Photo du produit</div>}
                <span className="whitespace-pre-line text-[12px] leading-[1.45]">{preview}</span>
                {t.btns.length > 0 && <div className="flex flex-col border-t border-line pt-1">{t.btns.map((b) => <span key={b} className="py-1 text-center text-[12px] font-semibold text-brandink">{b}</span>)}</div>}
              </div>
              {t.name === 'confirmation_commande' && <>
                <div className="self-end rounded-xl rounded-br-sm bg-brand px-2.5 py-2 text-[12px] text-white">Je confirme</div>
                <div className="max-w-[92%] self-start rounded-xl rounded-bl-sm border border-line bg-surface p-2.5 text-[12px]">{s.agent.loc ? 'Merci ! Pour aider le livreur, partagez votre position.' : 'Merci, votre commande est confirmée.'}{s.agent.upsell && <span className="mt-1.5 block text-muted">Ajoutez un shaker pour 3 000 FCFA seulement ?</span>}</div>
              </>}
            </div>
          </div>
          <span className="flex items-center gap-1.5 text-center text-xs text-muted"><Bot size={13} />Ton : {s.tone} · {STATUS.confirmee.label} en 1 clic</span>
        </Card>
      </div>
    </>
  )
}
