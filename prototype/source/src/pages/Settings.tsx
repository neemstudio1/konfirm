import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, FileSpreadsheet, Plug, Webhook } from 'lucide-react'
import { useApp } from '../store'
import { STORES } from '../data/mock'
import { Button, Card, CardHead, PageHeader, Pill, Seg, Toggle, cx, hm } from '../components/ui'

export default function SettingsPage() {
  const { state, toast } = useApp()
  const [tab, setTab] = useState<'whatsapp' | '3pl' | 'webhooks' | 'billing'>('whatsapp')
  const [integ, setInteg] = useState<Record<string, boolean>>({ sheets: true, csv: true, api: false, meta: true })
  const msgs = state.orders.reduce((s, o) => s + o.messages.filter((m) => m.who === 'agent' || m.who === 'human').length, 0)
  return (
    <>
      <PageHeader title="Paramètres" right={<Seg value={tab} onChange={setTab} items={[['whatsapp', 'WhatsApp'], ['3pl', 'Intégrations'], ['webhooks', 'Webhooks'], ['billing', 'Facturation']]} />} />
      {tab === 'whatsapp' && (
        <Card className="overflow-hidden">
          <div className="px-5 py-4"><CardHead title="Numéros WhatsApp Business (API officielle)" sub="Numéros validés par Meta. Pour connecter un numéro par QR code, va dans Connexion WhatsApp." right={<Link to="/whatsapp" className="text-[13px] font-medium text-brandink hover:underline">Connexion WhatsApp →</Link>} /></div>
          {STORES.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center gap-4 border-t border-line px-5 py-3.5 text-[13px]">
              <div className="flex min-w-[200px] flex-1 flex-col"><b>{s.wa}</b><span className="text-xs text-muted">{s.name}</span></div>
              <span className="flex flex-col"><span className="text-xs text-muted">Note qualité</span><b className={s.quality === 'Élevée' ? 'text-emerald-600 dark:text-emerald-300' : 'text-amber-600 dark:text-amber-300'}>{s.quality}</b></span>
              <span className="flex flex-col"><span className="text-xs text-muted">Limite d’envoi</span><b>{s.tier}</b></span>
              <Pill className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"><CheckCircle2 size={12} />Connecté</Pill>
              <Button size="sm" onClick={() => toast('Profil professionnel ouvert (simulation)')}>Profil</Button>
            </div>
          ))}
          <p className="border-t border-line px-5 py-3 text-xs text-muted">Si la note qualité baisse (trop de blocages ou de signalements), Meta réduit la limite d’envoi. Konfirm ralentit alors automatiquement les relances sur ce numéro.</p>
        </Card>
      )}
      {tab === '3pl' && (
        <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(300px,1fr))]">
          {[
            ['sheets', FileSpreadsheet, 'Google Sheets', 'Chaque lot confirmé s’ajoute dans un Sheet partagé avec la 3PL. La 3PL met à jour la colonne statut, Konfirm la relit toutes les 15 min.'],
            ['csv', FileSpreadsheet, 'Export CSV', 'Téléchargement manuel d’un lot au format de ta 3PL.'],
            ['api', Plug, 'API 3PL', 'Envoi direct des colis et retour des statuts de livraison en temps réel (si ta 3PL a une API).'],
            ['meta', Plug, 'Meta Ads (Conversions API)', 'Renvoie les commandes confirmées et livrées à Meta pour optimiser les campagnes sur les vrais clients.'],
          ].map(([k, I, t, d]: any) => (
            <Card key={k} className="flex flex-col gap-3 p-5">
              <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brandsoft text-brandink"><I size={18} /></span><b className="flex-1">{t}</b><Toggle on={integ[k]} onChange={(v) => { setInteg({ ...integ, [k]: v }); toast(`${t} ${v ? 'activé' : 'désactivé'}`) }} label={t} /></div>
              <p className="text-[13px] text-muted">{d}</p>
            </Card>
          ))}
        </div>
      )}
      {tab === 'webhooks' && (
        <Card className="overflow-hidden">
          <div className="px-5 py-4"><CardHead title="Journal des webhooks" sub="Derniers appels reçus de Shopify et de WhatsApp" right={<Webhook size={16} className="text-muted" />} /></div>
          {state.orders.slice(0, 14).map((o, i) => (
            <div key={o.id} className="grid items-center gap-3 border-t border-line px-5 py-2.5 font-mono text-[12px]" style={{ gridTemplateColumns: '70px 1fr 1.4fr 80px 70px' }}>
              <span className="text-muted">{hm(o.createdAt)}</span><span>{i % 3 === 1 ? 'whatsapp/messages' : 'shopify/orders/create'}</span><span className="truncate text-muted">{o.id} · {o.store}</span>
              <span className={cx('font-semibold', i === 4 ? 'text-amber-600 dark:text-amber-300' : 'text-emerald-600 dark:text-emerald-300')}>{i === 4 ? '200 dup' : '200 OK'}</span><span className="text-muted">{40 + (i * 37) % 160} ms</span>
            </div>
          ))}
          <p className="border-t border-line px-5 py-3 text-xs text-muted">« dup » = webhook reçu deux fois par Shopify, ignoré grâce au dédoublonnage.</p>
        </Card>
      )}
      {tab === 'billing' && (
        <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(280px,1fr))]">
          {[['Starter', '1 boutique · 500 messages', false], ['Pro', '3 boutiques · 2 000 messages · équipe de 5', true], ['Scale', '10 boutiques · messages illimités · API 3PL', false], ['Business', 'Tout Scale + appels IA (WhatsApp et téléphone) · minutes d’appel facturées au réel', false]].map(([n, d, cur]: any) => (
            <Card key={n} className={cx('flex flex-col gap-3 p-5', cur && 'border-brand ring-2 ring-brand/20')}>
              <div className="flex items-center justify-between"><b className="text-lg">{n}</b>{cur && <Pill className="bg-brandsoft text-brandink">Forfait actuel</Pill>}</div>
              <span className="text-[13px] text-muted">{d}</span>
              <span className="text-2xl font-bold">[PRIX]</span>
              <Button variant={cur ? 'outline' : 'primary'} onClick={() => toast('Changement de forfait (simulation)')}>{cur ? 'Gérer' : 'Choisir'}</Button>
            </Card>
          ))}
          <Card className="flex flex-col gap-2 p-5"><b>Usage du mois</b><span className="text-[13px] text-muted">{msgs.toLocaleString('fr-FR')} messages envoyés par l’agent et l’équipe. Les frais Meta par message sont refacturés au coût réel, selon le pays.</span></Card>
        </div>
      )}
    </>
  )
}
