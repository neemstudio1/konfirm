import { useMemo, useState } from 'react'
import { Baby, BellRing, Car, Dumbbell, Headphones, HeartPulse, ImagePlus, Package, PackageCheck, Plane, Ship, Sofa, Sparkles, Truck } from 'lucide-react'
import { NOW, useApp, useCat, useOrders } from '../store'
import { CMAP, DAY_MS } from '../data/mock'
import { Cat, DS, DState, Forwarder, Index, NICHES, ORIGINS, PREP_DAYS, Prod, Shipment, accFor, agencyOf, fwdDays, fwdFor, key, listingWeek, marginOf, mc, rateOf } from '../data/lifecycle'
import { Button, CountryTag, Input, Modal, Seg, Select, Toggle, cx } from './ui'
import { nf, compact } from './viz'

import { NicheArt, nicheHue } from './nicheArt'
export function Thumb({ p, size = 40, className }: { p: Prod; size?: number; className?: string }) {
  if (p.img) return <img src={p.img} alt={p.name} style={{ width: size, height: size }} className={cx('shrink-0 rounded-lg object-cover ring-1 ring-line', className)} />
  return <span title="Pas encore de photo" style={{ width: size, height: size }} className={cx('flex shrink-0 items-center justify-center rounded-lg bg-surface2', className)}><NicheArt n={p.niche} size={Math.round(size * 0.96)} /></span>
}
export function Cover({ p, className }: { p: Prod; className?: string }) {
  if (p.img) return <img src={p.img} alt={p.name} className={cx('h-full w-full object-cover', className)} />
  return <span style={{ background: `hsl(${nicheHue(p.niche)} 85% 58% / .13)` }} className={cx('flex h-full w-full items-center justify-center', className)}><NicheArt n={p.niche} size={112} bg={false} /></span>
}
export function ProdCell({ p, sub, size = 40 }: { p: Prod; sub?: React.ReactNode; size?: number }) {
  return <span className="flex min-w-0 items-center gap-3"><Thumb p={p} size={size} /><span className="flex min-w-0 flex-col"><b className="truncate text-[13.5px]">{p.name}</b><span className="truncate text-[12px] text-muted">{sub ?? p.niche}</span></span></span>
}
export const DPill = ({ s, children }: { s: DState; children?: React.ReactNode }) => <span title={DS[s].hint} className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-[3px] text-[11.5px] font-semibold', DS[s].cls)}>{children ?? DS[s].label}</span>
export const MChip = ({ m, s, title }: { m: string; s: DState; title?: string }) => <span title={title ?? `${CMAP[m].n} · ${DS[s].label}`} className={cx('inline-flex items-center rounded-md px-1.5 py-0.5 text-[11.5px] font-bold', DS[s].cls)}>{m}</span>
export function StateLegend({ states }: { states: DState[] }) {
  return <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-[12px] text-muted">{states.map((s) => <span key={s} className="inline-flex items-center gap-1.5" title={DS[s].hint}><span className={cx('h-2.5 w-2.5 rounded-sm', DS[s].dot)} />{DS[s].label}</span>)}</div>
}

export function ImagePick({ value, onChange }: { value?: string; onChange: (v?: string) => void }) {
  return (
    <label className={cx('relative flex h-28 w-28 shrink-0 cursor-pointer flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border-2 border-dashed text-[11.5px] text-muted transition hover:border-brand', value ? 'border-transparent' : 'border-line')}>
      {value ? <img src={value} alt="Photo du produit" className="absolute inset-0 h-full w-full object-cover" /> : <><ImagePlus size={20} /><span className="text-center leading-tight">Photo du produit</span></>}
      <input type="file" accept="image/*" className="sr-only" aria-label="Photo du produit" onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; const r = new FileReader(); r.onload = () => onChange(String(r.result)); r.readAsDataURL(f) }} />
    </label>
  )
}

// Matrice niches × marchés
type NM = 'tests' | 'profit' | 'livres'
export function NicheMatrix({ initial = 'profit', onlyTests }: { initial?: NM; onlyTests?: boolean }) {
  const { cat, ix, fee } = useCat()
  const { filters } = useApp()
  const [metric, setMetric] = useState<NM>(onlyTests ? 'tests' : initial)
  const okStore = (s: string) => !filters.stores.length || filters.stores.includes(s)
  const okM = (m: string) => !filters.markets.length || filters.markets.includes(m)
  const last4 = ix.W.slice(-5, -1)
  const data = useMemo(() => {
    const cell = new Map<string, { v: number; a: number; b: number }>()
    const add = (n: string, m: string, v: number, a = 0, b = 0) => { const k = `${n}|${m}`; const x = cell.get(k) ?? { v: 0, a: 0, b: 0 }; x.v += v; x.a += a; x.b += b; cell.set(k, x) }
    if (metric === 'tests') cat.tests.filter((t) => okStore(t.store) && okM(t.market) && (t.verdict === 'valide' || t.verdict === 'rejete')).forEach((t) => add(ix.pmap[t.productId].niche, t.market, 0, t.verdict === 'valide' ? 1 : 0, 1))
    else cat.listings.filter((l) => okStore(l.store) && okM(l.market) && l.status !== 'test').forEach((l) => {
      last4.forEach((w) => { const e = listingWeek(cat, ix, l, w); if (!e) return; if (!e.complete && metric === 'profit') return
        add(ix.pmap[l.productId].niche, l.market, metric === 'livres' ? e.delivered : marginOf(e) - e.spend) })
    })
    const markets = [...new Set([...cell.keys()].map((k) => k.split('|')[1]))].sort((a, b) => CMAP[b].weight - CMAP[a].weight)
    const niches = NICHES.filter((n) => markets.some((m) => cell.has(`${n}|${m}`)))
    const vals = [...cell.values()].map((x) => metric === 'tests' ? x.a / x.b : x.v)
    return { cell, markets, niches, max: Math.max(1, ...vals.map(Math.abs)) }
  }, [cat, ix, metric, filters, fee])
  const COLS = `150px repeat(${data.markets.length}, minmax(58px,1fr))`
  return (
    <div className="flex flex-col gap-3">
      {!onlyTests && <div className="flex flex-wrap items-center justify-between gap-2"><Seg value={metric} onChange={setMetric} items={[['profit', 'Bénéfice net'], ['livres', 'Unités livrées'], ['tests', 'Tests validés']]} />
        <span className="text-[12px] text-muted">{metric === 'tests' ? 'tests validés ÷ tests conclus' : '4 dernières semaines complètes · FCFA'}</span></div>}
      <div className="overflow-x-auto"><div style={{ minWidth: 150 + data.markets.length * 62 }}>
        <div className="grid gap-1.5 pb-1.5" style={{ gridTemplateColumns: COLS }}><span />{data.markets.map((m) => <span key={m} title={CMAP[m].n} className="text-center text-[12px] font-semibold text-muted">{m}</span>)}</div>
        {data.niches.map((n) => (
          <div key={n} className="grid items-center gap-1.5 pb-1.5" style={{ gridTemplateColumns: COLS }}>
            <span className="truncate text-[13px] font-semibold">{n}</span>
            {data.markets.map((m) => { const x = data.cell.get(`${n}|${m}`)
              if (!x) return <span key={m} className="hatch h-10 rounded-lg ring-1 ring-inset ring-line" title={metric === 'tests' ? 'Aucun test conclu' : 'Pas vendu ici'} />
              const v = metric === 'tests' ? x.a / x.b : x.v
              const a = Math.min(1, Math.abs(v) / (metric === 'tests' ? 1 : data.max))
              const neg = v < 0
              return <span key={m} title={`${n} · ${CMAP[m].n}`} className="flex h-10 flex-col items-center justify-center rounded-lg text-[12px] font-semibold tnum"
                style={{ background: neg ? `rgb(var(--neg) / ${0.1 + a * 0.35})` : `rgb(var(--c1) / ${0.08 + a * 0.62})`, color: !neg && a > 0.55 ? '#fff' : undefined }}>
                {metric === 'tests' ? <><span>{x.a}/{x.b}</span></> : metric === 'livres' ? nf(v) : compact(v)}</span> })}
          </div>
        ))}
        {!data.niches.length && <span className="text-[13px] text-muted">Rien à afficher avec ces filtres.</span>}
      </div></div>
    </div>
  )
}

// Création d'une expédition (= achat de stock)
export function NewShipment({ open, onClose, pid, market }: { open: boolean; onClose: () => void; pid?: string; market?: string }) {
  const { cat, ix, set } = useCat()
  const { toast } = useApp()
  const prods = cat.products.filter((p) => p.phase === 'catalogue')
  const p0 = ix.pmap[pid ?? prods[0]?.id]
  const [f, setF] = useState(() => ({ account: '', pid: pid ?? prods[0]?.id, market: market ?? '', origin: p0?.origin ?? 'Chine', mode: (p0?.mode ?? 'avion') as 'avion' | 'bateau', forwarder: '', units: '200', unitPrice: '', weight: '', cost: '', eta: '', sent: false }))
  const p = ix.pmap[f.pid]
  const mk = f.market || ix.marketsOf(f.pid)[0] || 'CI'
  const fwOpts = cat.forwarders.filter((x) => x.markets.includes(mk) && (f.mode === 'avion' ? x.air : x.sea))
  const fw = cat.forwarders.find((x) => x.id === f.forwarder) ?? fwdFor(cat, f.origin, mk, f.mode)
  const up = +f.unitPrice || p?.cost || 0, units = +f.units || 0
  const weight = +f.weight || Math.round(units * (p?.kg ?? 0) * 10) / 10
  const autoCost = Math.round((f.mode === 'avion' ? weight * rateOf(fw, 'avion') : units * (p?.cbm ?? 0) * rateOf(fw, 'bateau')) / 100) * 100
  const cost = +f.cost || autoCost
  const days = fwdDays(fw, f.mode) + PREP_DAYS
  const unitLanded = units ? up + cost / units : 0
  const fee = mc(cat, mk).deliv
  const price = cat.listings.find((l) => l.productId === f.pid && l.market === mk)?.price ?? p?.price ?? 0
  const go = () => {
    const id = `EXP-${100 + cat.shipments.length + 1}`
    const s: Shipment = { id, productId: f.pid, market: mk, origin: f.origin, mode: f.mode, forwarder: fw?.id ?? '', units, unitPrice: up, estWeight: weight, estCost: cost, createdAt: Date.now(), eta: f.eta ? new Date(f.eta).getTime() : Date.now() + days * DAY_MS, status: f.sent ? 'transit' : 'commandee' }
    const acc = f.account || accFor(cat, mk, 'pay')?.id || cat.accounts[0].id
    set((c) => ({ ...c, shipments: [s, ...c.shipments], moves: [{ id: `M-${id}-a`, account: acc, at: s.createdAt, amount: -units * up, kind: 'achat', label: `Achat stock · ${p.name} · ${units} u.`, ref: id, productId: p.id }, ...c.moves] }))
    toast(`${id} créée · ${nf(units * up)} F d’achat retirés de ${cat.accounts.find((a) => a.id === acc)?.name}`); onClose()
  }
  if (!open || !p) return null
  const u = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value.replace(/[^\d.]/g, '') })
  return (
    <Modal open onClose={onClose} title="Créer une expédition" width="max-w-2xl"
      footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" disabled={!units} onClick={go}><Truck size={15} />Créer l’expédition</Button></>}>
      <div className="flex flex-col gap-4 text-[13px]">
        <p className="text-[12.5px] text-muted">Une expédition, c’est du stock acheté qui part d’un pays vers un marché. L’achat sort de la trésorerie dès maintenant ; le transit sortira à la réception, calculé sur le poids confirmé.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">Produit<Select label="Produit" value={f.pid} onChange={(v) => setF({ ...f, pid: v, market: '', origin: ix.pmap[v]?.origin ?? f.origin, mode: ix.pmap[v]?.mode ?? f.mode, forwarder: '' })} options={prods.map((x) => [x.id, x.name])} /></label>
          <label className="flex flex-col gap-1.5">Marché de destination<Select label="Marché" value={mk} onChange={(v) => setF({ ...f, market: v, forwarder: '' })} options={(ix.marketsOf(f.pid).length ? ix.marketsOf(f.pid) : Object.keys(CMAP)).map((m) => [m, CMAP[m].n])} /></label>
          <label className="flex flex-col gap-1.5">Pays de départ<Select label="Départ" value={f.origin} onChange={(v) => setF({ ...f, origin: v, forwarder: '' })} options={ORIGINS.map((o) => [o, o])} /></label>
          <div className="flex flex-col gap-1.5">Transport<Seg value={f.mode} onChange={(v) => setF({ ...f, mode: v, forwarder: '' })} items={[['avion', 'Aérien'], ['bateau', 'Maritime']]} /></div>
          <label className="flex flex-col gap-1.5">Transitaire<Select label="Transitaire" value={fw?.id ?? ''} onChange={(v) => setF({ ...f, forwarder: v })} options={(fwOpts.length ? fwOpts : cat.forwarders).map((x) => [x.id, `${x.name} · ${x.origin} · ${f.mode === 'avion' ? `${nf(x.air?.kg ?? 0)} F/kg · ${x.air?.days ?? '?'} j` : `${nf(x.sea?.cbm ?? 0)} F/CBM · ${x.sea?.days ?? '?'} j`}`])} />{!fwOpts.length && <span className="text-[11px] text-warn">Aucun transitaire enregistré pour ce trajet : ajoute-le dans Configuration › Transitaires.</span>}</label>
          <label className="flex flex-col gap-1.5">Arrivée prévue<Input type="date" value={f.eta || new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10)} onChange={(e) => setF({ ...f, eta: e.target.value })} /><span className="text-[11px] text-muted">{PREP_DAYS} j fournisseur + {fwdDays(fw, f.mode)} j de transit ({fw?.name ?? 'délai par défaut'})</span></label>
          <label className="flex flex-col gap-1.5">Unités commandées<Input inputMode="numeric" value={f.units} onChange={u('units')} /></label>
          <label className="flex flex-col gap-1.5">Prix d’achat par unité (FCFA)<Input inputMode="numeric" value={f.unitPrice} onChange={u('unitPrice')} placeholder={nf(p.cost)} /></label>
          <label className="flex flex-col gap-1.5">Poids estimé du colis (kg)<Input inputMode="decimal" value={f.weight} onChange={u('weight')} placeholder={`${nf(weight, 1)} (${nf(p.kg, 2)} kg × unités)`} /></label>
          <label className="flex flex-col gap-1.5">Coût du transit estimé (FCFA)<Input inputMode="numeric" value={f.cost} onChange={u('cost')} placeholder={nf(autoCost)} /><span className="text-[11px] text-muted">{f.mode === 'avion' ? `poids × ${nf(rateOf(fw, 'avion'))} F/kg` : `${nf(units * p.cbm, 2)} CBM × ${nf(rateOf(fw, 'bateau'))} F/CBM`} · tarif du transitaire</span></label>
          <label className="flex flex-col gap-1.5 sm:col-span-2">Compte qui paie l’achat<Select label="Compte" value={f.account || accFor(cat, mk, 'pay')?.id || ''} onChange={(v) => setF({ ...f, account: v })} options={cat.accounts.map((a) => [a.id, `${a.name} · ${a.market}`])} /></label>
        </div>
        <div className="grid gap-px overflow-hidden rounded-xl bg-line sm:grid-cols-4">
          {[['Achat (sort maintenant)', `${nf(units * up)} F`], ['Coût total estimé', `${nf(units * up + cost)} F`], ['Coût de revient / unité', `${nf(unitLanded)} F`, 'achat + transit'], ['Marge / commande avant pub', `${nf(price - unitLanded - fee)} F`, `prix ${nf(price)} − revient − livraison ${nf(fee)}`]].map(([l, v, sub]) => (
            <div key={l} className="flex flex-col gap-0.5 bg-surface p-3"><span className="text-[11.5px] text-muted">{l}</span><b className="tnum text-[15px]">{v}</b>{sub && <span className="text-[11px] text-muted">{sub}</span>}</div>
          ))}
        </div>
        <div className="flex items-center justify-between gap-3 rounded-xl border border-line p-3"><span className="flex flex-col"><b>Déjà expédiée par le fournisseur</b><span className="text-[12.5px] text-muted">Sinon elle reste « Commandée » jusqu’au départ.</span></span><Toggle on={f.sent} onChange={(v) => setF({ ...f, sent: v })} label="Déjà expédiée" /></div>
      </div>
    </Modal>
  )
}

// Réception d'une expédition : stock, trésorerie, liste d'attente
export function ReceiveShipment({ s, onClose }: { s: Shipment; onClose: () => void }) {
  const { cat, ix, set } = useCat()
  const { dispatch, toast } = useApp()
  const all = useOrders({ ignorePeriod: true })
  const p = ix.pmap[s.productId]
  const wait = all.filter((o) => o.country === s.market && o.product.name === p.name && o.status === 'liste_attente')
  const def = accFor(cat, s.market, 'pay')
  const [f, setF] = useState({ units: String(s.units), defective: '0', weight: String(s.estWeight), cost: '', account: def?.id ?? cat.accounts[0].id })
  const sfw = cat.forwarders.find((x) => x.id === s.forwarder) ?? null
  const autoCost = s.mode === 'avion' ? Math.round((+f.weight || 0) * rateOf(sfw, 'avion') / 100) * 100 : s.estCost
  const cost = f.cost === '' ? autoCost : +f.cost
  const paid = s.units * s.unitPrice
  const [notify, setNotify] = useState(true)
  const good = Math.max(0, (+f.units || 0) - (+f.defective || 0))
  const landed = good ? (paid + cost) / good : 0
  const est = s.units ? (s.units * s.unitPrice + s.estCost) / s.units : 0
  const gap = s.estCost ? ((cost - s.estCost) / s.estCost) * 100 : 0
  const msg = (first: string) => `Bonne nouvelle ${first} ! ${p.name} est arrivé. On vous le livre comme prévu, paiement à la livraison ?`
  const go = () => {
    const at = Date.now()
    const accName = cat.accounts.find((a) => a.id === f.account)?.name
    set((c: Cat) => ({
      ...c,
      shipments: c.shipments.map((x) => x.id === s.id ? { ...x, status: 'recue', rec: { at, units: +f.units || 0, defective: +f.defective || 0, weight: +f.weight || 0, shipCost: cost, purchase: paid, account: f.account } } : x),
      stock: { ...c.stock, [key(s.productId, s.market)]: (c.stock[key(s.productId, s.market)] ?? 0) + good },
      listings: c.listings.map((l) => l.productId === s.productId && l.market === s.market && (l.status === 'valide' || l.status === 'test') ? { ...l, status: 'vente', since: at } : l),
      moves: [{ id: `M-${s.id}-t`, account: f.account, at, amount: -cost, kind: 'expedition', label: `Transit ${s.origin} → ${CMAP[s.market].n}`, ref: s.id, productId: s.productId }, ...c.moves],
    }))
    if (notify && wait.length) {
      wait.forEach((o) => {
        dispatch({ type: 'patch', id: o.id, patch: { test: false } } as any)
        dispatch({ type: 'message', id: o.id, msg: { who: 'agent', text: msg(o.name.split(' ')[0]), at: Date.now(), btns: ['Je confirme', 'Je ne suis plus intéressé'], tag: 'Retour de stock' } } as any)
        dispatch({ type: 'status', ids: [o.id], status: 'contactee', by: 'Agent IA · stock arrivé' } as any)
      })
      setTimeout(() => {
        let c = 0
        wait.forEach((o) => { const r = Math.random()
          if (r < 0.62) { c++; dispatch({ type: 'message', id: o.id, msg: { who: 'client', text: 'Je confirme', at: Date.now() } } as any); dispatch({ type: 'status', ids: [o.id], status: 'confirmee', by: 'Agent IA' } as any) }
          else if (r < 0.75) dispatch({ type: 'status', ids: [o.id], status: 'annulee', by: 'Agent IA', motif: 'change_avis' } as any) })
        toast(`${c} clients de la liste d’attente ont déjà confirmé`)
      }, 2600)
    }
    toast(`${s.id} reçue · ${good} unités en stock · transit ${nf(cost)} F débité de ${accName}`)
    onClose()
  }
  const u = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value.replace(/[^\d.]/g, '') })
  return (
    <Modal open onClose={onClose} title={`Réceptionner ${s.id}`} width="max-w-2xl"
      footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" onClick={go}><PackageCheck size={15} />Valider la réception</Button></>}>
      <div className="flex flex-col gap-4 text-[13px]">
        <div className="flex flex-wrap items-center gap-2"><Thumb p={p} size={32} /><b>{p.name}</b><span className="text-muted">· {s.origin} → </span><CountryTag c={s.market} /><span className="text-muted">· commandé : {nf(s.units)} unités</span></div>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1.5">Unités reçues<Input inputMode="numeric" value={f.units} onChange={u('units')} /></label>
          <label className="flex flex-col gap-1.5">Dont défectueuses<Input inputMode="numeric" value={f.defective} onChange={u('defective')} /></label>
          <label className="flex flex-col gap-1.5">Poids confirmé (kg)<Input inputMode="decimal" value={f.weight} onChange={u('weight')} /></label>
          <label className="flex flex-col gap-1.5">Coût réel du transit<Input inputMode="numeric" value={f.cost} onChange={u('cost')} placeholder={nf(autoCost)} /><span className="text-[11px] text-muted">{s.mode === 'avion' ? `calculé : poids × ${nf(rateOf(sfw, 'avion'))} F/kg (${sfw?.name ?? 'tarif par défaut'})` : 'estimé au CBM'} · modifiable</span></label>
          <label className="flex flex-col gap-1.5">Compte qui paie le transport<Select label="Compte" value={f.account} onChange={(v) => setF({ ...f, account: v })} options={cat.accounts.map((a) => [a.id, `${a.name} · ${a.market}`])} /></label>
        </div>
        <div className="grid gap-px overflow-hidden rounded-xl bg-line sm:grid-cols-4">
          {[['Unités vendables', nf(good), 'ajoutées au stock'], ['Coût de revient réel / unité', `${nf(landed)} F`, `estimé : ${nf(est)} F`], ['Transit réel vs estimé', `${gap > 0 ? '+' : ''}${nf(gap, 1)} %`, `estimé : ${nf(s.estCost)} F`], ['Sort maintenant', `${nf(cost)} F`, `transit · achat ${nf(paid)} F déjà payé`]].map(([l, v, sub]) => (
            <div key={l} className="flex flex-col gap-0.5 bg-surface p-3"><span className="text-[11.5px] text-muted">{l}</span><b className="tnum text-[15px]">{v}</b><span className="text-[11px] text-muted">{sub}</span></div>
          ))}
        </div>
        <div className="flex items-center justify-between gap-3 rounded-xl border border-line p-3"><span className="flex flex-col"><b>Prévenir la liste d’attente</b><span className="text-[12.5px] text-muted">{wait.length ? `${wait.length} personnes ont réservé pendant le test dans ce marché` : 'Personne en liste d’attente pour ce produit ici'}</span></span><Toggle on={notify && wait.length > 0} onChange={setNotify} label="Prévenir la liste d’attente" /></div>
        {notify && wait.length > 0 && <div className="rounded-2xl bg-[#E9F2EC] p-3 dark:bg-[#0F1F17]"><div className="rounded-xl rounded-tl-sm bg-white p-3 text-[13px] text-[#111B21] shadow-sm dark:bg-[#1F2C33] dark:text-[#E9EDEF]"><BellRing size={13} className="mr-1 inline" />{msg(wait[0].name.split(' ')[0])}</div></div>}
        <span className="text-[12.5px] text-muted">À la validation : le stock augmente, le produit passe « En vente » dans ce marché, et le transit sort du compte choisi. L’achat est déjà sorti à la création de l’expédition. La carte produit répartit ensuite ces coûts sur les unités vendues, sans les redéduire de la trésorerie.</span>
      </div>
    </Modal>
  )
}
export const ModeIcon = ({ m }: { m: 'avion' | 'bateau' }) => m === 'avion' ? <Plane size={13} /> : <Ship size={13} />
export const stockCover = (cat: Cat, ix: Index, pid: string, m: string) => { const a = ix.avg3(key(pid, m)); const st = cat.stock[key(pid, m)] ?? 0; return { st, a, weeks: a > 0 ? st / a : null } }
export { NOW }
export type { Forwarder }

// Réglages par marché : livraison, retours, commission, tarifs de transit ; seuils des catégories de prix
export function MarketCosts() {
  const { cat, set } = useCat()
  const ms = Object.keys(cat.markets).sort((a, b) => CMAP[b].weight - CMAP[a].weight)
  const COLS = 'minmax(150px,1.1fr) repeat(3, minmax(100px,.8fr)) minmax(220px,1.6fr)'
  const upd = (m: string, k: string, v: string) => set((c) => ({ ...c, markets: { ...c.markets, [m]: { ...c.markets[m], [k]: +v.replace(/[^\d.]/g, '') || 0 } } }))
  const ag = (m: string) => agencyOf(cat, m)
  const cell = (m: string, k: 'deliv' | 'ret' | 'cod') => ag(m) ? <span className="tnum pr-2 text-right text-[13px]" title={`Tarif de ${ag(m)!.name}`}>{nf(mc(cat, m)[k])}</span> : <input aria-label={`${k} ${m}`} inputMode="numeric" value={String((cat.markets[m] as any)[k])} onChange={(e) => upd(m, k, e.target.value)} className="tnum w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-right text-[13px] outline-none focus:border-brand" />
  return (
    <div className="flex flex-col gap-4">
      <div className="-mx-2 overflow-x-auto"><div className="min-w-[760px] px-2">
        <div className="grid items-end gap-2.5 border-b border-line pb-2 text-[12px] font-semibold text-muted" style={{ gridTemplateColumns: COLS }}>
          <span>Marché</span><span className="text-right">Livraison client / commande</span><span className="text-right">Colis refusé (retour)</span><span className="text-right">Commission encaissement %</span><span>Transitaires qui livrent ce pays</span>
        </div>
        {ms.map((m) => (
          <div key={m} className="grid items-center gap-2.5 border-b border-line py-1.5 last:border-0" style={{ gridTemplateColumns: COLS }}>
            <span className="flex items-center gap-2 text-[13px]"><CountryTag c={m} />{CMAP[m].n}{ag(m) && <span className="rounded-md bg-c1/10 px-1.5 py-0.5 text-[11px] font-semibold">{ag(m)!.name}</span>}</span>
            {cell(m, 'deliv')}{cell(m, 'ret')}{cell(m, 'cod')}<span className="flex flex-wrap gap-1">{cat.forwarders.filter((x) => x.markets.includes(m)).map((x) => <span key={x.id} className="rounded-md bg-surface2 px-1.5 py-0.5 text-[11px] font-semibold">{x.name.split(' ')[0]} · {x.origin}</span>)}{!cat.forwarders.some((x) => x.markets.includes(m)) && <span className="text-[11.5px] text-warn">aucun</span>}</span>
          </div>
        ))}
      </div></div>
      <div className="flex flex-wrap items-center gap-3 rounded-xl bg-surface2 p-3 text-[13px]">
        <b>Catégories de prix</b>
        <span>Low ticket : moins de</span><input aria-label="Seuil low ticket" inputMode="numeric" value={cat.tickets[0]} onChange={(e) => set((c) => ({ ...c, tickets: [+e.target.value.replace(/\D/g, '') || 0, c.tickets[1]] }))} className="tnum w-24 rounded-lg border border-line bg-surface px-2 py-1 text-right" />
        <span>· Middle : jusqu’à</span><input aria-label="Seuil high ticket" inputMode="numeric" value={cat.tickets[1]} onChange={(e) => set((c) => ({ ...c, tickets: [c.tickets[0], +e.target.value.replace(/\D/g, '') || 0] }))} className="tnum w-24 rounded-lg border border-line bg-surface px-2 py-1 text-right" />
        <span>· High : au-delà. En FCFA.</span>
      </div>
    </div>
  )
}
