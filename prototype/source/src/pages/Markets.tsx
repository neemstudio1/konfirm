import { useState } from 'react'
import { Settings2 } from 'lucide-react'
import { useApp, useOrders } from '../store'
import { COUNTRIES, Country, STORES } from '../data/mock'
import { MarketCosts } from '../components/catalog'
import { Panel } from '../components/viz'
import { Button, Card, CountryTag, Modal, PageHeader, Select, Toggle, cx, pct } from '../components/ui'
import { rates } from './Dashboard'
import { TargetBar, nf } from '../components/viz'

export default function Markets() {
  const { state, dispatch, toast } = useApp()
  const orders = useOrders()
  const [edit, setEdit] = useState<Country | null>(null)
  const [f, setF] = useState<Record<string, string>>({})
  const v = (k: string, d: string) => f[k] ?? d
  const sf = (k: string) => (x: string) => setF({ ...f, [k]: x })
  const off = state.settings.marketsOff
  const COLS = '1.6fr .9fr .8fr 1.9fr 1.1fr .5fr 1.6fr .6fr .5fr'
  return (
    <>
      <PageHeader title="Marchés" sub="Fuseau, devise, langue de l’agent et cadence propre à chaque pays. Désactiver un marché met l’agent en pause pour ce pays." />
      <Panel title="Coûts logistiques par marché" sub="saisis une fois, utilisés partout" foot="Livraison, retours et commission servent au coût de chaque commande livrée. Le transit vient des tarifs des transitaires (Configuration › Transitaires) : poids × prix au kg en avion, volume × prix au CBM en bateau.">
        <MarketCosts />
      </Panel>
      <Card className="overflow-hidden"><div className="overflow-x-auto"><div className="min-w-[1080px]">
        <div className="grid gap-3 border-b border-line bg-surface2 px-5 py-2.5" style={{ gridTemplateColumns: COLS }}>{['Pays', 'Fuseau', 'Devise', 'Langues de l’agent', 'Boutiques', 'Cmd', 'Confirmation / objectif', 'Actif', ''].map((h) => <span key={h} className="th">{h}</span>)}</div>
        {COUNTRIES.map((c) => {
          const r = rates(orders.filter((o) => o.country === c.c))
          return (
            <div key={c.c} className={cx('grid items-center gap-3 border-b border-line px-5 py-2.5 text-[13px]', off[c.c] && 'opacity-50')} style={{ gridTemplateColumns: COLS }}>
              <CountryTag c={c.c} full /><span>{c.tzL}</span><span>{c.iso}</span><span className="text-muted">{c.lang}</span>
              <span className="text-xs text-muted">{STORES.filter((s) => s.markets.includes(c.c)).map((s) => s.ini).join(' · ')}</span>
              <span className="tnum">{r.n}</span>{r.n ? <TargetBar value={r.confR} target={state.settings.goals.conf} scale={100} tolerance={5} fmt={(v) => `${nf(v, 0)} %`} w={54} /> : <span className="text-muted">—</span>}
              <Toggle on={!off[c.c]} onChange={(v) => { dispatch({ type: 'settings', patch: { marketsOff: { ...off, [c.c]: !v } } }); toast(`${c.n} : agent ${v ? 'activé' : 'en pause'}`) }} label={`Activer ${c.n}`} />
              <Button size="sm" variant="ghost" aria-label={`Régler ${c.n}`} onClick={() => { setF({}); setEdit(c) }}><Settings2 size={15} /></Button>
            </div>
          )
        })}
      </div></div></Card>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit ? `Réglages · ${edit.n}` : ''} footer={<><Button onClick={() => setEdit(null)}>Annuler</Button><Button variant="primary" onClick={() => { toast('Réglages du marché enregistrés'); setEdit(null) }}>Enregistrer</Button></>}>
        {edit && <div className="grid grid-cols-2 gap-3 text-[13px]">
          <label className="flex flex-col gap-1.5">Fuseau<Select label="Fuseau" value={v("tz", edit.tzL)} onChange={sf("tz")} options={[[edit.tzL, edit.tzL], ['UTC+0', 'UTC+0'], ['UTC+1', 'UTC+1'], ['UTC+2', 'UTC+2'], ['UTC+3', 'UTC+3']]} /></label>
          <label className="flex flex-col gap-1.5">Devise affichée<Select label="Devise" value={v("cur", edit.iso)} onChange={sf("cur")} options={[[edit.iso, edit.iso], ['XOF', 'XOF'], ['XAF', 'XAF'], ['USD', 'USD'], ['EUR', 'EUR']]} /></label>
          <label className="col-span-2 flex flex-col gap-1.5">Langue principale de l’agent<Select label="Langue" value={v("lang", "fr")} onChange={sf("lang")} options={[['fr', 'Français'], ['en', 'Anglais'], ['ar', 'Arabe / Darija'], ['sw', 'Swahili']]} /></label>
          <label className="flex flex-col gap-1.5">Fenêtre d’envoi<Select label="Fenêtre" value={v("win", "8-20")} onChange={sf("win")} options={[['8-20', '8 h – 20 h'], ['9-21', '9 h – 21 h'], ['7-19', '7 h – 19 h']]} /></label>
          <label className="flex flex-col gap-1.5">Nombre max. de relances<Select label="Relances" value={v("max", "4")} onChange={sf("max")} options={[['2', '2'], ['3', '3'], ['4', '4'], ['5', '5']]} /></label>
          <p className="col-span-2 text-xs text-muted">Villes livrées par la 3PL : {edit.cities.join(', ')}. Une adresse hors de ces villes passe en « À traiter ».</p>
        </div>}
      </Modal>
    </>
  )
}
