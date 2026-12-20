import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Trash2, Truck, Users, Warehouse } from 'lucide-react'
import { NOW, useApp, useCat } from '../store'
import { CMAP, COUNTRIES } from '../data/mock'
import { Agency, MARKET_COSTS, aggPeriod, courierDue, key } from '../data/lifecycle'
import { Button, Input, Modal, PageHeader, Seg, cx } from '../components/ui'
import { HeroKpis, compact, nf } from '../components/viz'
import { usePeriodWW } from '../components/period'

const flag = (m: string) => String.fromCodePoint(...[...m.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))

// ------------------------------------------------------------------ Agences de livraison
export function Agencies() {
  const { cat, ix } = useCat()
  const P = usePeriodWW()
  const [edit, setEdit] = useState<Agency | 'new' | null>(null)
  const ags = cat.agencies ?? []
  const agg = useMemo(() => aggPeriod(cat, ix, P.ww, (l) => l.market), [cat, ix, P])
  const due = courierDue(cat, NOW)
  const stats = (a: Agency) => {
    const ms = Object.keys(a.rates)
    const t = ms.reduce((s, m) => { const x = agg[m]; if (!x) return s; return { conf: s.conf + x.confirmed, del: s.del + x.delivered, coh: s.coh + x.dcoh, rev: s.rev + x.revenue } }, { conf: 0, del: 0, coh: 0, rev: 0 })
    const fees = ms.reduce((s, m) => { const x = agg[m]; const r = a.rates[m]; if (!x) return s; return s + x.delivered * r.deliv + x.ref * r.ret + x.revenue * r.cod / 100 }, 0)
    const units = Object.entries(cat.stock).filter(([k, u]) => ms.includes(k.split('|')[1]) && u > 0).reduce((s, [, u]) => s + u, 0)
    const owe = ms.reduce((s, m) => s + Math.max(0, due[m]?.due ?? 0), 0)
    const last = Math.max(0, ...ms.map((m) => due[m]?.lastAt ?? 0))
    return { ms, ...t, rate: t.conf ? t.coh / t.conf : 0, fees, units, storage: units * a.storage + a.extras.filter((x) => x.per === 'mois').reduce((s, x) => s + x.amount, 0), owe, last }
  }
  const all = ags.filter((a) => !a.off).map((a) => ({ a, s: stats(a) }))
  const uncovered = Object.keys(cat.markets).filter((m) => !ags.some((a) => !a.off && a.rates[m]))
  return (
    <>
      <PageHeader title="Agences de livraison" sub="Les agences (ou tes livreurs maison) qui livrent dans chaque pays, avec leurs tarifs : livraison par commande, colis refusé, commission d’encaissement, stockage, et d’autres frais si besoin (0 par défaut). Ces tarifs servent dans tous les calculs : CPA max, bénéfice, reversements. Ce sont aussi elles qui te reversent l’argent des colis livrés."
        right={<Button variant="primary" onClick={() => setEdit('new')}><Plus size={15} />Nouvelle agence</Button>} />
      <HeroKpis items={[
        { label: 'Agences actives', v: String(all.length), sub: `${all.reduce((s, x) => s + x.s.ms.length, 0)} pays couverts` },
        { label: 'Livrées par les agences', v: nf(all.reduce((s, x) => s + x.s.del, 0)), sub: P.label.toLowerCase() },
        { label: 'Frais d’agence', info: 'Livraisons, colis refusés et commission, sur la période.', v: compact(all.reduce((s, x) => s + x.s.fees, 0)), u: 'FCFA' },
        { label: 'Argent chez les agences', v: compact(all.reduce((s, x) => s + x.s.owe, 0)), u: 'FCFA', sub: 'à reverser' },
      ]} />
      {uncovered.length > 0 && <p className="rounded-xl bg-warn/10 p-3 text-[13px] text-warn">Pas d’agence pour {uncovered.map((m) => CMAP[m].n).join(', ')} : les coûts de « Marchés et coûts » sont utilisés pour ces pays.</p>}
      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {all.map(({ a, s }) => (
          <div key={a.id} className="flex flex-col gap-3.5 rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-c1/10 text-c1">{a.kind === 'equipe' ? <Users size={20} /> : <Truck size={20} />}</span>
              <span className="flex min-w-0 flex-1 flex-col"><b className="truncate text-[15px]">{a.name}</b><span className="text-[12px] text-muted">{a.kind === 'equipe' ? 'Livreurs de l’équipe' : 'Agence de livraison'} · reverse sous {a.payoutDays} j{a.contact && ` · ${a.contact}`}</span></span>
              <Button size="sm" onClick={() => setEdit(a)}>Modifier</Button>
            </div>
            <div className="flex flex-wrap gap-1.5">{s.ms.map((m) => <span key={m} className="inline-flex items-center gap-1 rounded-lg bg-surface2 px-2 py-0.5 text-[12px]"><span>{flag(m)}</span>{CMAP[m].n}<span className="tnum text-muted">· {nf(a.rates[m].deliv)} F</span></span>)}</div>
            <div className="grid grid-cols-3 gap-px overflow-hidden rounded-xl bg-line text-[12px]">
              {[['Livrées', nf(s.del)], ['Taux de livraison', `${nf(s.rate * 100, 0)} %`], ['CA livré', `${compact(s.rev)} F`], ['Frais d’agence', `${compact(s.fees)} F`], ['À reverser', `${compact(s.owe)} F`], ['Stock chez eux', `${nf(s.units)} u.`]].map(([l, v]) => <span key={l} className="flex flex-col gap-0.5 bg-surface px-2.5 py-1.5"><span className="text-[10.5px] text-muted">{l}</span><b className="tnum">{v}</b></span>)}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted">
              <span className="inline-flex items-center gap-1"><Warehouse size={13} />Stockage {nf(a.storage)} F / unité / mois ≈ <b className="text-ink">{compact(s.storage)} F / mois</b></span>
              {a.extras.map((x) => <span key={x.label}>{x.label} : {nf(x.amount)} F / {x.per}</span>)}
              <span>· dernier reversement {s.last ? new Date(s.last).toLocaleDateString('fr-FR') : 'jamais'}</span>
            </div>
            <Link to="/saisie/reversements" className="mt-auto text-[12.5px] font-semibold text-brandink hover:underline">Reversements →</Link>
          </div>
        ))}
      </div>
      {edit && <AgencyForm a={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </>
  )
}

function AgencyForm({ a, onClose }: { a: Agency | null; onClose: () => void }) {
  const { cat, set } = useCat()
  const { toast } = useApp()
  const [name, setName] = useState(a?.name ?? ''), [kind, setKind] = useState<Agency['kind']>(a?.kind ?? 'agence'), [contact, setContact] = useState(a?.contact ?? '')
  const [rates, setRates] = useState<Record<string, { deliv: string; ret: string; cod: string }>>(() => Object.fromEntries(Object.entries(a?.rates ?? {}).map(([m, r]) => [m, { deliv: String(r.deliv), ret: String(r.ret), cod: String(r.cod) }])))
  const [storage, setStorage] = useState(String(a?.storage ?? 0)), [payout, setPayout] = useState(String(a?.payoutDays ?? 7))
  const [extras, setExtras] = useState(a?.extras.map((x) => ({ ...x, amount: String(x.amount) })) ?? [])
  const taken = (m: string) => (cat.agencies ?? []).find((x) => x.id !== a?.id && !x.off && x.rates[m])
  const toggle = (m: string) => { const r = { ...rates }; if (r[m]) delete r[m]; else { const d = MARKET_COSTS[m] ?? { deliv: 2500, ret: 1500, cod: 0 }; r[m] = { deliv: String(d.deliv), ret: String(d.ret), cod: String(d.cod) } } setRates(r) }
  const num = (v: string) => +v.replace(/[^\d.]/g, '') || 0
  const save = () => {
    const ag: Agency = { id: a?.id ?? `AG${Date.now()}`, name: name || 'Agence', kind, contact, storage: num(storage), payoutDays: num(payout) || 7, rates: Object.fromEntries(Object.entries(rates).map(([m, r]) => [m, { deliv: num(r.deliv), ret: num(r.ret), cod: num(r.cod) }])), extras: extras.filter((x) => x.label).map((x) => ({ ...x, amount: num(x.amount) })) }
    // Un pays n'a qu'une agence : on le retire des autres
    set((c) => ({ ...c, agencies: [...(c.agencies ?? []).filter((x) => x.id !== ag.id).map((x) => ({ ...x, rates: Object.fromEntries(Object.entries(x.rates).filter(([m]) => !ag.rates[m])) })), ag] }))
    toast(`${ag.name} enregistrée : ses tarifs sont utilisés pour ${Object.keys(ag.rates).length} pays`); onClose()
  }
  const del = () => { set((c) => ({ ...c, agencies: (c.agencies ?? []).filter((x) => x.id !== a!.id) })); toast('Agence supprimée : les coûts du marché reprennent la main'); onClose() }
  const ms = COUNTRIES.map((c) => c.c).filter((m) => cat.markets[m])
  return (
    <Modal open onClose={onClose} width="max-w-3xl" title={a ? `Modifier ${a.name}` : 'Nouvelle agence de livraison'}
      footer={<>{a && <Button variant="danger" onClick={del}><Trash2 size={14} />Supprimer</Button>}<span className="flex-1" /><Button onClick={onClose}>Annuler</Button><Button variant="primary" disabled={!name || !Object.keys(rates).length} onClick={save}>Enregistrer</Button></>}>
      <div className="flex flex-col gap-4 text-[13px]">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1.5">Nom<Input value={name} onChange={(e) => setName(e.target.value)} placeholder="ex. Rapido Express" /></label>
          <label className="flex flex-col gap-1.5">Type<Seg value={kind} onChange={setKind} items={[['agence', 'Agence'], ['equipe', 'Livreurs maison']]} /></label>
          <label className="flex flex-col gap-1.5">Contact<Input value={contact} onChange={(e) => setContact(e.target.value)} placeholder="téléphone ou e-mail" /></label>
        </div>
        <div className="flex flex-col gap-1.5"><b>Pays où elle livre pour toi</b>
          <div className="flex flex-wrap gap-1.5">{ms.map((m) => { const t = taken(m); return <button key={m} onClick={() => toggle(m)} title={t ? `Actuellement chez ${t.name} : sera déplacé` : ''} className={cx('rounded-lg border px-2 py-1 text-[12px]', rates[m] ? 'border-brand bg-brandsoft font-semibold text-brandink' : 'border-line hover:border-muted', !rates[m] && t && 'opacity-60')}>{flag(m)} {CMAP[m].n}</button> })}</div></div>
        {Object.keys(rates).length > 0 && <div className="flex flex-col gap-1.5"><b>Tarifs par pays (FCFA)</b>
          <div className="grid grid-cols-[minmax(120px,1fr)_repeat(3,minmax(90px,1fr))] gap-2 text-[12px] font-semibold text-muted"><span>Pays</span><span>Livraison / commande</span><span>Colis refusé</span><span>Commission %</span></div>
          {Object.keys(rates).map((m) => <div key={m} className="grid grid-cols-[minmax(120px,1fr)_repeat(3,minmax(90px,1fr))] items-center gap-2"><span>{flag(m)} {CMAP[m].n}</span>{(['deliv', 'ret', 'cod'] as const).map((k) => <Input key={k} aria-label={`${k} ${m}`} inputMode="numeric" value={rates[m][k]} onChange={(e) => setRates({ ...rates, [m]: { ...rates[m], [k]: e.target.value } })} className="tnum text-right" />)}</div>)}
        </div>}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">Stockage (F par unité et par mois)<Input inputMode="numeric" value={storage} onChange={(e) => setStorage(e.target.value)} /></label>
          <label className="flex flex-col gap-1.5">Délai de reversement (jours)<Input inputMode="numeric" value={payout} onChange={(e) => setPayout(e.target.value)} /></label>
        </div>
        <div className="flex flex-col gap-1.5"><span className="flex items-center justify-between"><b>Autres frais</b><Button size="sm" onClick={() => setExtras([...extras, { label: '', amount: '0', per: 'commande' }])}><Plus size={13} />Ajouter</Button></span>
          {extras.map((x, i) => <div key={i} className="grid grid-cols-[1fr_120px_150px_32px] items-center gap-2"><Input aria-label="Libellé" value={x.label} onChange={(e) => setExtras(extras.map((y, k) => k === i ? { ...y, label: e.target.value } : y))} placeholder="ex. Emballage, appel de confirmation…" /><Input aria-label="Montant" inputMode="numeric" value={x.amount} onChange={(e) => setExtras(extras.map((y, k) => k === i ? { ...y, amount: e.target.value } : y))} className="tnum text-right" /><Seg value={x.per} onChange={(v) => setExtras(extras.map((y, k) => k === i ? { ...y, per: v } : y))} items={[['commande', '/ commande'], ['mois', '/ mois']]} /><button aria-label="Retirer" onClick={() => setExtras(extras.filter((_, k) => k !== i))} className="text-muted hover:text-neg"><Trash2 size={14} /></button></div>)}
          {!extras.length && <span className="text-[12px] text-muted">Aucun : 0 par défaut. Un frais « par commande » s’ajoute au coût de livraison dans tous les calculs.</span>}
        </div>
      </div>
    </Modal>
  )
}
export const agencyLabel = (cat: { agencies?: Agency[] }, m: string) => (cat.agencies ?? []).find((a) => !a.off && a.rates[m])?.name
void key
