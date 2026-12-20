import { useState } from 'react'
import { Pencil, Plane, Plus, Ship } from 'lucide-react'
import { useApp, useCat } from '../store'
import { CMAP } from '../data/mock'
import { Forwarder, ORIGINS, lateDays } from '../data/lifecycle'
import { Button, CountryTag, Input, Modal, PageHeader, Select, Toggle, cx } from '../components/ui'
import { nf } from '../components/viz'

export default function Forwarders() {
  const { cat } = useCat()
  const [edit, setEdit] = useState<Forwarder | 'new' | null>(null)
  const now = Date.now()
  return (
    <>
      <PageHeader title="Transitaires" sub="Ceux qui font venir le stock jusqu’au pays. Leurs tarifs calculent le coût de transit d’un test et d’une expédition ; leurs délais disent si une expédition est en retard."
        right={<Button variant="primary" onClick={() => setEdit('new')}><Plus size={15} />Ajouter un transitaire</Button>} />
      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {cat.forwarders.map((f) => {
          const sh = cat.shipments.filter((s) => s.forwarder === f.id)
          const done = sh.filter((s) => s.rec), open = sh.filter((s) => !s.rec)
          const onTime = done.filter((s) => lateDays(s, now) <= 1).length
          const avgLate = done.length ? done.reduce((a, s) => a + Math.max(0, lateDays(s, now)), 0) / done.length : 0
          const lateNow = open.filter((s) => lateDays(s, now) > 0).length
          const rel = done.length ? onTime / done.length : null
          return (
            <div key={f.id} className="flex flex-col gap-3.5 rounded-2xl border border-line bg-surface p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="flex flex-col"><b className="text-[15px]">{f.name}</b><span className="text-[12px] text-muted">Depuis {f.origin} · {f.contact}</span></span>
                <Button size="sm" aria-label={`Modifier ${f.name}`} onClick={() => setEdit(f)}><Pencil size={13} /></Button>
              </div>
              <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-line text-[12.5px]">
                <span className="flex flex-col gap-0.5 bg-surface p-2.5"><span className="flex items-center gap-1.5 text-muted"><Plane size={13} />Avion</span>{f.air ? <><b className="tnum text-[15px]">{nf(f.air.kg)} F / kg</b><span className="text-muted">{f.air.days} jours</span></> : <span className="text-muted">non proposé</span>}</span>
                <span className="flex flex-col gap-0.5 bg-surface p-2.5"><span className="flex items-center gap-1.5 text-muted"><Ship size={13} />Bateau</span>{f.sea ? <><b className="tnum text-[15px]">{nf(f.sea.cbm)} F / CBM</b><span className="text-muted">{f.sea.days} jours</span></> : <span className="text-muted">non proposé</span>}</span>
              </div>
              <div className="flex flex-wrap gap-1">{f.markets.map((m) => <CountryTag key={m} c={m} />)}</div>
              <div className="grid grid-cols-3 gap-2 border-t border-line pt-3 text-[12px]">
                <span className="flex flex-col"><span className="text-muted">À l’heure</span><b className={cx('tnum text-[16px]', rel !== null && rel < 0.7 && 'text-neg')}>{rel === null ? '—' : `${nf(rel * 100, 0)} %`}</b><span className="text-muted">{done.length} reçues</span></span>
                <span className="flex flex-col"><span className="text-muted">Retard moyen</span><b className={cx('tnum text-[16px]', avgLate > 4 && 'text-warn')}>{nf(avgLate, 1)} j</b></span>
                <span className="flex flex-col"><span className="text-muted">En cours</span><b className="tnum text-[16px]">{open.length}</b><span className={cx(lateNow ? 'font-semibold text-neg' : 'text-muted')}>{lateNow ? `${lateNow} en retard` : 'aucun retard'}</span></span>
              </div>
            </div>
          )
        })}
      </div>
      {edit && <EditForwarder f={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </>
  )
}

function EditForwarder({ f, onClose }: { f: Forwarder | null; onClose: () => void }) {
  const { set } = useCat()
  const { toast } = useApp()
  const [v, setV] = useState({ name: f?.name ?? '', origin: f?.origin ?? 'Chine', contact: f?.contact ?? '', markets: f?.markets ?? ['CI'], air: !!f?.air || !f, airKg: String(f?.air?.kg ?? 7500), airDays: String(f?.air?.days ?? 12), sea: !!f?.sea, seaCbm: String(f?.sea?.cbm ?? 330000), seaDays: String(f?.sea?.days ?? 45) })
  const num = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value.replace(/\D/g, '') })
  const go = () => {
    const x: Forwarder = { id: f?.id ?? `fw${Date.now().toString(36)}`, name: v.name.trim(), origin: v.origin, contact: v.contact, markets: v.markets, air: v.air ? { kg: +v.airKg, days: +v.airDays } : null, sea: v.sea ? { cbm: +v.seaCbm, days: +v.seaDays } : null }
    set((c) => ({ ...c, forwarders: f ? c.forwarders.map((y) => (y.id === f.id ? x : y)) : [...c.forwarders, x] }))
    toast(f ? `${x.name} mis à jour` : `${x.name} ajouté`); onClose()
  }
  return (
    <Modal open onClose={onClose} title={f ? `Modifier ${f.name}` : 'Nouveau transitaire'} width="max-w-xl" footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" disabled={!v.name.trim() || !v.markets.length || (!v.air && !v.sea)} onClick={go}>Enregistrer</Button></>}>
      <div className="flex flex-col gap-3.5 text-[13px]">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">Nom<Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="ex. Afrikargo" /></label>
          <label className="flex flex-col gap-1.5">Pays de départ<Select label="Départ" value={v.origin} onChange={(o) => setV({ ...v, origin: o })} options={ORIGINS.map((o) => [o, o])} /></label>
          <label className="flex flex-col gap-1.5 sm:col-span-2">Contact<Input value={v.contact} onChange={(e) => setV({ ...v, contact: e.target.value })} placeholder="téléphone, WeChat, e-mail" /></label>
        </div>
        <div className="flex flex-col gap-1.5">Pays livrés<div className="flex flex-wrap gap-1.5">{Object.keys(CMAP).map((m) => { const on = v.markets.includes(m)
          return <button key={m} type="button" aria-pressed={on} onClick={() => setV({ ...v, markets: on ? v.markets.filter((x) => x !== m) : [...v.markets, m] })} className={cx('rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold ring-1 ring-inset', on ? 'bg-brand text-white ring-brand' : 'ring-line hover:bg-surface2')}>{m}</button> })}</div></div>
        {([['air', 'Avion', 'airKg', 'Prix au kg (F)', 'airDays'], ['sea', 'Bateau', 'seaCbm', 'Prix au CBM (F)', 'seaDays']] as const).map(([k, l, rk, rl, dk]) => (
          <div key={k} className="flex flex-col gap-2.5 rounded-xl border border-line p-3">
            <div className="flex items-center justify-between"><b>{l}</b><Toggle on={v[k]} onChange={(b) => setV({ ...v, [k]: b })} label={l} /></div>
            {v[k] && <div className="grid grid-cols-2 gap-3"><label className="flex flex-col gap-1.5">{rl}<Input inputMode="numeric" value={v[rk]} onChange={num(rk)} /></label><label className="flex flex-col gap-1.5">Délai porte à porte (jours)<Input inputMode="numeric" value={v[dk]} onChange={num(dk)} /></label></div>}
          </div>
        ))}
        <p className="text-[12px] text-muted">Le délai compte du départ chez le fournisseur jusqu’à la réception dans le pays. Konfirm ajoute 3 jours de préparation chez le fournisseur.</p>
      </div>
    </Modal>
  )
}
