import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PackageCheck, Send, Truck } from 'lucide-react'
import { useApp, useCat } from '../store'
import { CMAP, DAY_MS } from '../data/mock'
import { Shipment, ShipStatus, lateDays } from '../data/lifecycle'
import { Button, CountryTag, PageHeader, Seg, cx } from '../components/ui'
import { HeroKpis, Panel, TH, compact, nf } from '../components/viz'
import { Cover, ModeIcon, NewShipment, ProdCell, ReceiveShipment } from '../components/catalog'

const SST: Record<ShipStatus, { label: string; cls: string }> = {
  commandee: { label: 'Commandée', cls: 'bg-gold/25 text-goldink dark:text-gold' },
  transit: { label: 'En transit', cls: 'bg-info/10 text-info' },
  recue: { label: 'Reçue', cls: 'bg-pos/10 text-pos' },
}

export default function Shipments() {
  const { cat, ix, set } = useCat()
  const { filters, toast } = useApp()
  const [tab, setTab] = useState<'open' | 'late' | 'recue' | 'all'>('open')
  const [create, setCreate] = useState(false)
  const [rec, setRec] = useState<Shipment | null>(null)
  const [view, setView0] = useState<'rows' | 'cards'>(() => { try { return (localStorage.getItem('konfirm.shipView') as any) || 'rows' } catch { return 'rows' } })
  const setView = (v: 'rows' | 'cards') => { setView0(v); try { localStorage.setItem('konfirm.shipView', v) } catch { /* rien */ } }
  const list = useMemo(() => cat.shipments.filter((s) => !filters.markets.length || filters.markets.includes(s.market)).sort((a, b) => (a.status === 'recue' ? 1 : 0) - (b.status === 'recue' ? 1 : 0) || (a.status === 'recue' ? b.rec!.at - a.rec!.at : a.eta - b.eta)), [cat.shipments, filters])
  const open = list.filter((s) => s.status !== 'recue'), recd = list.filter((s) => s.status === 'recue')
  const last60 = recd.filter((s) => s.rec!.at > Date.now() - 60 * DAY_MS)
  const estT = last60.reduce((a, s) => a + s.estCost, 0), realT = last60.reduce((a, s) => a + s.rec!.shipCost, 0)
  const units = last60.reduce((a, s) => a + s.rec!.units, 0), def = last60.reduce((a, s) => a + s.rec!.defective, 0)
  const now = Date.now()
  const late = open.filter((s) => lateDays(s, now) > 0)
  const onTime = last60.filter((s) => lateDays(s, now) <= 1).length, avgLate = last60.length ? last60.reduce((a, s) => a + Math.max(0, lateDays(s, now)), 0) / last60.length : 0
  const fname = (id: string) => cat.forwarders.find((f) => f.id === id)?.name ?? id
  const shown = tab === 'open' ? open : tab === 'late' ? late : tab === 'recue' ? recd : list
  const COLS = 'minmax(190px,1.5fr) minmax(140px,1fr) 56px 70px 84px 96px minmax(110px,.9fr) 90px 128px'

  return (
    <>
      <PageHeader title="Expéditions" sub="On achète du stock pour un marché, il voyage, puis on le réceptionne. C’est à la réception qu’on connaît le vrai poids, le vrai coût et les unités abîmées, et que l’argent sort de la trésorerie."
        right={<Button variant="primary" onClick={() => setCreate(true)}><Truck size={15} />Créer une expédition</Button>} />
      <HeroKpis items={[
        { label: 'Expéditions en cours', v: nf(open.length), sub: late.length ? `dont ${late.length} en retard` : `${nf(open.reduce((a, s) => a + s.units, 0))} unités en route` },
        { label: 'Valeur en route', info: 'Achat + transport estimés des expéditions pas encore reçues. Pas encore sorti de la trésorerie.', v: compact(open.reduce((a, s) => a + s.units * s.unitPrice + s.estCost, 0)), u: 'FCFA' },
        { label: 'Transit réel vs estimé', info: 'Expéditions reçues sur 60 jours : coût réel du transport comparé à l’estimation faite à la création.', v: `${realT >= estT ? '+' : '−'}${nf(Math.abs(estT ? ((realT - estT) / estT) * 100 : 0), 1)}`, u: '%', sub: `${nf(last60.length)} reçues sur 60 jours` },
        { label: 'Arrivées à l’heure', info: 'Expéditions reçues sur 60 jours au plus 1 jour après la date prévue (délai du transitaire + 3 jours de préparation).', v: nf(last60.length ? (onTime / last60.length) * 100 : 0, 0), u: '%', sub: `retard moyen ${nf(avgLate, 1)} j · ${nf(units ? (def / units) * 100 : 0, 1)} % d’unités abîmées` },
      ]} />
      <Panel title="Expéditions" sub="de la commande au fournisseur jusqu’à la réception"
        right={<span className="flex flex-wrap gap-2"><Seg value={tab} onChange={setTab} items={[['open', `En cours · ${open.length}`], ['late', `En retard · ${late.length}`], ['recue', `Reçues · ${recd.length}`], ['all', 'Toutes']]} /><Seg value={view} onChange={setView} items={[['rows', 'Lignes'], ['cards', 'Cartes']]} /></span>}
        foot="Coût de revient / unité = (achat + transport) ÷ unités vendables. C’est ce coût réel que la carte produit utilise pour calculer le bénéfice.">
        {view === 'cards' ? <ShipCards list={shown} onRec={setRec} /> : <div className="-mx-2 overflow-x-auto"><div className="min-w-[1060px] px-2">
          <div className="grid items-center gap-3 border-b border-line pb-2.5" style={{ gridTemplateColumns: COLS }}>
            <TH>Produit</TH><TH>Trajet</TH><TH right>Unités</TH><TH right>Achat / u.</TH><TH right>Poids (kg)</TH><TH right>Transit (F)</TH><TH>Arrivée</TH><TH>Statut</TH><span />
          </div>
          {shown.map((s) => { const p = ix.pmap[s.productId]; const r = s.rec; const good = r ? r.units - r.defective : 0
            const late = !r && s.eta < Date.now()
            return (
              <div key={s.id} className="grid items-center gap-3 border-b border-line py-2.5 text-[13px] last:border-0" style={{ gridTemplateColumns: COLS }}>
                <Link to={`/produits/${p.id}`} className="min-w-0 hover:underline"><ProdCell p={p} size={36} sub={<span className="font-mono">{s.id}</span>} /></Link>
                <span className="flex flex-col gap-0.5"><span className="flex items-center gap-1.5"><span className="text-muted">{s.origin}</span><span className="text-muted">→</span><CountryTag c={s.market} /></span><span className="inline-flex items-center gap-1 text-[11.5px] text-muted"><ModeIcon m={s.mode} />{s.mode === 'avion' ? 'Aérien' : 'Maritime'} · {fname(s.forwarder)}</span></span>
                <span className="tnum text-right"><b>{nf(r ? good : s.units)}</b>{r && r.defective > 0 && <span className="block text-[11px] text-neg">{r.defective} abîmées</span>}</span>
                <span className="tnum text-right">{nf(s.unitPrice)}</span>
                <span className="tnum text-right">{r ? <><b>{nf(r.weight, 1)}</b><span className="block text-[11px] text-muted">est. {nf(s.estWeight, 1)}</span></> : <span className="text-muted">est. {nf(s.estWeight, 1)}</span>}</span>
                <span className="tnum text-right">{r ? <><b className={cx(r.shipCost > s.estCost * 1.1 && 'text-neg')}>{nf(r.shipCost)}</b><span className="block text-[11px] text-muted">est. {nf(s.estCost)}</span></> : <span className="text-muted">est. {nf(s.estCost)}</span>}</span>
                <span className="flex flex-col gap-1 text-[12.5px]">{(() => { const ld = lateDays(s, now); const tot = Math.max(1, s.eta - s.createdAt); const el = Math.min(1, ((r ? r.at : now) - s.createdAt) / tot)
                  return r ? <>reçue le {new Date(r.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}<span className={cx('text-[11.5px]', ld > 1 ? 'font-semibold text-warn' : 'text-muted')}>{ld > 1 ? `${ld} j de retard` : 'à l’heure'} · revient {nf((r.purchase + r.shipCost) / Math.max(1, good))} F/u</span></>
                    : <><span className={cx(ld > 0 ? 'font-semibold text-neg' : '')}>{ld > 0 ? `en retard de ${ld} j` : `arrive dans ${-ld} j`}</span>
                      <span className="h-1.5 w-full overflow-hidden rounded-full bg-surface2"><span className={cx('block h-full rounded-full', ld > 0 ? 'bg-neg' : 'bg-info')} style={{ width: `${el * 100}%` }} /></span>
                      <span className="text-[11px] text-muted">prévue le {new Date(s.eta).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span></> })()}</span>
                <span><span className={cx('rounded-md px-2 py-[3px] text-[11.5px] font-semibold', SST[s.status].cls)}>{SST[s.status].label}</span></span>
                <span className="flex justify-end">
                  {s.status === 'commandee' && <Button size="sm" onClick={() => { set((c) => ({ ...c, shipments: c.shipments.map((x) => x.id === s.id ? { ...x, status: 'transit' } : x) })); toast(`${s.id} : en transit vers ${CMAP[s.market].n}`) }}><Send size={13} />Partie</Button>}
                  {s.status === 'transit' && <Button size="sm" variant="primary" onClick={() => setRec(s)}><PackageCheck size={13} />Réceptionner</Button>}
                  {s.status === 'recue' && <span className="tnum text-[12px] text-muted">−{compact(r!.purchase + r!.shipCost)} F</span>}
                </span>
              </div>
            ) })}
          {!shown.length && <p className="py-6 text-center text-[13px] text-muted">Aucune expédition ici.</p>}
        </div></div>}
      </Panel>
      {create && <NewShipment open onClose={() => setCreate(false)} />}
      {rec && <ReceiveShipment s={rec} onClose={() => setRec(null)} />}
    </>
  )
}

// Vue en cartes : le voyage de chaque expédition
function ShipCards({ list, onRec }: { list: Shipment[]; onRec: (s: Shipment) => void }) {
  const { cat, ix, set } = useCat()
  const { toast } = useApp()
  const now = Date.now()
  const flag = (m: string) => String.fromCodePoint(...[...m.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {list.map((s) => { const p = ix.pmap[s.productId], r = s.rec, ld = lateDays(s, now), f = cat.forwarders.find((x) => x.id === s.forwarder)
        const tot = Math.max(1, s.eta - s.createdAt), el = Math.min(1, ((r ? r.at : now) - s.createdAt) / tot)
        const step = r ? 2 : s.status === 'transit' ? 1 : 0
        const good = r ? r.units - r.defective : s.units
        const transit = r ? r.shipCost : s.estCost, buy = s.units * s.unitPrice
        return (
          <div key={s.id} className={cx('flex flex-col overflow-hidden rounded-2xl border bg-surface', !r && ld > 0 ? 'border-neg/40' : 'border-line')}>
            <div className="relative h-20 overflow-hidden"><Cover p={p} />
              <span className={cx('absolute right-2.5 top-2.5 rounded-full bg-surface/95 px-2.5 py-0.5 text-[11.5px] font-bold', SST[s.status].cls)}>{!r && ld > 0 ? `En retard · ${ld} j` : SST[s.status].label}</span>
              <span className="absolute left-2.5 top-2.5 rounded-full bg-surface/90 px-2 py-0.5 font-mono text-[11px]">{s.id}</span></div>
            <div className="flex flex-1 flex-col gap-3 p-4">
              <Link to={`/produits/${p.id}`} className="truncate text-[15px] font-bold hover:underline">{p.name}</Link>
              <div className="flex items-center gap-2 rounded-xl bg-surface2/60 px-3 py-2.5 text-[12.5px]">
                <span className="flex flex-col items-center"><b>{s.origin}</b><span className="text-[10.5px] text-muted">départ</span></span>
                <span className="relative mx-1 flex-1">
                  <span className="block h-1.5 rounded-full bg-line"><span className={cx('block h-full rounded-full', !r && ld > 0 ? 'bg-neg' : r ? 'bg-pos' : 'bg-info')} style={{ width: `${el * 100}%` }} /></span>
                  <span className="absolute -top-[9px] flex h-6 w-6 -translate-x-1/2 items-center justify-center rounded-full border border-line bg-surface" style={{ left: `${el * 100}%` }}><ModeIcon m={s.mode} /></span>
                </span>
                <span className="flex flex-col items-center"><span className="text-[18px] leading-none">{flag(s.market)}</span><span className="text-[10.5px] text-muted">{CMAP[s.market].n}</span></span>
              </div>
              <div className="flex justify-between text-[11px]">{['Commandée', 'En route', 'Reçue'].map((x, i) => <span key={x} className={cx('flex items-center gap-1', i <= step ? 'font-semibold text-ink' : 'text-muted')}><span className={cx('h-2 w-2 rounded-full', i <= step ? 'bg-brand' : 'bg-line')} />{x}</span>)}</div>
              <div className="grid grid-cols-3 gap-px overflow-hidden rounded-xl bg-line text-[12px]">
                {[['Unités', `${nf(good)}${r && r.defective ? ` (−${r.defective})` : ''}`], ['Achat', `${compact(buy)} F`], [r ? 'Transit réel' : 'Transit est.', `${compact(transit)} F`], ['Coût / unité', `${nf((buy + transit) / Math.max(1, good))} F`], [r ? 'Poids réel' : 'Poids est.', `${nf(r ? r.weight : s.estWeight, 1)} kg`], ['Transitaire', f?.name.split(' ')[0] ?? '—']].map(([l, v]) => <span key={l} className="flex min-w-0 flex-col gap-0.5 bg-surface px-2.5 py-1.5"><span className="text-[10.5px] text-muted">{l}</span><b className="tnum truncate">{v}</b></span>)}
              </div>
              <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-3 text-[12px]">
                <span className={cx(!r && ld > 0 ? 'font-semibold text-neg' : 'text-muted')}>{r ? `reçue le ${new Date(r.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}` : ld > 0 ? `prévue le ${new Date(s.eta).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}` : `arrive dans ${-ld} j · ${new Date(s.eta).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`}</span>
                {s.status === 'commandee' && <Button size="sm" onClick={() => { set((c) => ({ ...c, shipments: c.shipments.map((x) => x.id === s.id ? { ...x, status: 'transit' } : x) })); toast(`${s.id} : en transit vers ${CMAP[s.market].n}`) }}><Send size={13} />Partie</Button>}
                {s.status === 'transit' && <Button size="sm" variant="primary" onClick={() => onRec(s)}><PackageCheck size={13} />Réceptionner</Button>}
              </div>
            </div>
          </div>
        ) })}
      {!list.length && <p className="py-6 text-center text-[13px] text-muted">Aucune expédition ici.</p>}
    </div>
  )
}
