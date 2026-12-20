import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, ChevronLeft, ChevronRight, Save } from 'lucide-react'
import { useApp, useCat } from '../store'
import { CMAP, SMAP } from '../data/mock'
import { NW, accFor, wDate, wFull, wLabel, nicheOk } from '../data/lifecycle'
import { Button, CountryTag, PageHeader, Select, cx } from '../components/ui'
import { BarsChart, C, HeroKpis, Panel, TH, compact, nf } from '../components/viz'
import { Thumb } from '../components/catalog'

type Draft = Record<string, { amount: string; leads: string; account: string }>

export default function AdSpend() {
  const { cat, ix, set } = useCat()
  const { filters, toast } = useApp()
  const [wi, setWi] = useState(NW - 2)
  const w = ix.W[wi]
  const lines = useMemo(() => cat.listings.filter((l) => l.status !== 'test' && l.status !== 'valide' && (!filters.stores.length || filters.stores.includes(l.store)) && (!filters.markets.length || filters.markets.includes(l.market)) && nicheOk(filters.niches, l.productId))
    .map((l) => ({ l, p: ix.pmap[l.productId], x: ix.wk.get(`${l.id}|${w}`), a: ix.ad.get(`${l.id}|${w}`) }))
    .filter((r) => (r.x?.orders ?? 0) > 0 || r.a || (r.l.status === 'vente' && r.l.since <= w + 7 * 86_400_000))
    .sort((a, b) => CMAP[b.l.market].weight - CMAP[a.l.market].weight || (b.x?.orders ?? 0) - (a.x?.orders ?? 0)), [cat, ix, w, filters])
  const init = (): Draft => Object.fromEntries(lines.map((r) => [r.l.id, { amount: r.a ? String(r.a.amount) : '', leads: r.a?.leadsFb ? String(r.a.leadsFb) : '', account: r.a?.account ?? accFor(cat, r.l.market, 'pay').id }]))
  const [d, setD] = useState<Draft>(init)
  useEffect(() => setD(init()), [w, filters])
  const dirty = lines.some((r) => (d[r.l.id]?.amount ?? '') !== (r.a ? String(r.a.amount) : '') || (d[r.l.id]?.account && r.a && d[r.l.id].account !== r.a.account))
  const filled = lines.filter((r) => +(d[r.l.id]?.amount || 0) > 0).length
  const total = lines.reduce((s, r) => s + (+(d[r.l.id]?.amount || 0)), 0)
  const orders = lines.reduce((s, r) => s + (r.x?.orders ?? 0), 0)
  const save = () => {
    set((c) => {
      const keep = c.ads.filter((a) => !(a.week === w && lines.some((r) => r.l.id === a.listingId)))
      const fresh = lines.filter((r) => +(d[r.l.id]?.amount || 0) > 0).map((r) => ({ id: `ad-${r.l.id}-${w}`, listingId: r.l.id, week: w, amount: +d[r.l.id].amount, leadsFb: d[r.l.id].leads ? +d[r.l.id].leads : undefined, account: d[r.l.id].account }))
      return { ...c, ads: [...keep, ...fresh] }
    })
    toast(`${wFull(w)} enregistrée · ${nf(total)} F de pub retirés des comptes`)
  }
  const perWeek = ix.W.map((x) => ({ label: wLabel(x), pub: cat.ads.filter((a) => a.week === x).reduce((s, a) => s + a.amount, 0) || null }))
  const COLS = 'minmax(220px,1.6fr) minmax(130px,.9fr) .6fr minmax(120px,.9fr) minmax(100px,.7fr) .7fr minmax(170px,1.1fr) 28px'
  const markets = [...new Set(lines.map((r) => r.l.market))]

  return (
    <>
      <PageHeader title="Pub par produit" sub="Konfirm n’est pas connecté à Facebook : chaque semaine, une personne recopie ici ce que le Gestionnaire de publicités a dépensé, ligne par ligne (produit × boutique × pays). Chaque ligne sort du compte choisi (trésorerie du pays) et alimente la carte produit : CPA, bénéfice, essoufflement. La pub des tests se saisit dans Tests produits."
        right={<Button variant="primary" disabled={!dirty} onClick={save}><Save size={15} />Enregistrer la semaine</Button>} />

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1 rounded-xl border border-line bg-surface p-1">
          <button aria-label="Semaine précédente" disabled={wi === 0} onClick={() => setWi(wi - 1)} className="rounded-lg p-1.5 hover:bg-surface2 disabled:opacity-30"><ChevronLeft size={16} /></button>
          <span className="min-w-[230px] text-center text-[13.5px] font-semibold">{wFull(w)} <span className="font-normal text-muted">· {wDate(w)}</span></span>
          <button aria-label="Semaine suivante" disabled={wi === NW - 1} onClick={() => setWi(wi + 1)} className="rounded-lg p-1.5 hover:bg-surface2 disabled:opacity-30"><ChevronRight size={16} /></button>
        </div>
        {wi === NW - 1 && <span className="rounded-full bg-warn/15 px-2.5 py-1 text-[12px] font-semibold text-warn">Semaine en cours : saisie possible, chiffres incomplets</span>}
        {dirty && <span className="text-[12.5px] text-warn">Modifications non enregistrées</span>}
      </div>

      <HeroKpis items={[
        { label: 'Lignes saisies', v: `${filled}/${lines.length}`, sub: filled < lines.length ? `${lines.length - filled} produit × marché sans dépense` : 'semaine complète' },
        { label: 'Dépense de la semaine', v: compact(total), u: 'FCFA' },
        { label: 'Commandes de la semaine', v: nf(orders), sub: 'remontées par Shopify' },
        { label: 'CPL moyen', info: 'Dépense ÷ commandes reçues, sur les lignes saisies.', v: nf(orders ? total / Math.max(1, lines.filter((r) => +(d[r.l.id]?.amount || 0) > 0).reduce((s, r) => s + (r.x?.orders ?? 0), 0)) : 0), u: 'F' },
      ]} />

      <Panel title="Saisie de la semaine" sub={`${lines.length} lignes · ${markets.length} marchés`} foot="CPL = dépense ÷ commandes Shopify de la semaine. Les résultats Facebook (leads) sont optionnels : ils servent à comparer ce que Meta annonce avec les vraies commandes.">
        <div className="-mx-2 overflow-x-auto"><div className="min-w-[1080px] px-2">
          <div className="grid items-center gap-3 border-b border-line pb-2.5" style={{ gridTemplateColumns: COLS }}>
            <TH>Produit</TH><TH>Marché</TH><TH right>Commandes</TH><TH right>Dépense (F)</TH><TH right>Leads Facebook</TH><TH right>CPL</TH><TH>Compte débité</TH><span />
          </div>
          {lines.map((r) => { const v = d[r.l.id] ?? { amount: '', leads: '', account: '' }; const amt = +v.amount || 0; const o = r.x?.orders ?? 0
            const upd = (patch: Partial<typeof v>) => setD({ ...d, [r.l.id]: { ...v, ...patch } })
            return (
              <div key={r.l.id} className="grid items-center gap-3 border-b border-line py-2 text-[13px] last:border-0" style={{ gridTemplateColumns: COLS }}>
                <Link to={`/produits/${r.p.id}`} className="flex min-w-0 items-center gap-2.5 hover:underline"><Thumb p={r.p} size={30} /><span className="flex min-w-0 flex-col"><b className="truncate">{r.p.name}</b><span className="truncate text-[11.5px] text-muted">{SMAP[r.l.store].name}</span></span></Link>
                <span className="flex items-center gap-1.5"><CountryTag c={r.l.market} />{r.l.status !== 'vente' && <span className="text-[11px] text-muted">{r.l.status === 'pause' ? 'en pause' : 'arrêté'}</span>}</span>
                <span className="tnum text-right font-semibold">{nf(o)}</span>
                <input aria-label={`Dépense ${r.p.name} ${r.l.market}`} inputMode="numeric" value={v.amount} onChange={(e) => upd({ amount: e.target.value.replace(/\D/g, '') })} placeholder="0" className={cx('tnum w-full rounded-lg border bg-surface px-2.5 py-1.5 text-right outline-none focus:border-brand', !amt && o > 0 ? 'border-warn/60' : 'border-line')} />
                <input aria-label={`Leads ${r.p.name} ${r.l.market}`} inputMode="numeric" value={v.leads} onChange={(e) => upd({ leads: e.target.value.replace(/\D/g, '') })} placeholder="—" className="tnum w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-right outline-none focus:border-brand" />
                <span className="tnum text-right">{amt && o ? nf(amt / o) : '—'}</span>
                <Select label="Compte débité" value={v.account} onChange={(x) => upd({ account: x })} options={cat.accounts.filter((a) => a.market === r.l.market).concat(cat.accounts.filter((a) => a.market !== r.l.market && a.kind === 'banque')).map((a) => [a.id, a.name])} className="w-full" />
                <span className="flex justify-center">{r.a && String(r.a.amount) === v.amount ? <CheckCircle2 size={16} className="text-pos" aria-label="Enregistré" /> : null}</span>
              </div>
            ) })}
          {!lines.length && <p className="py-6 text-center text-[13px] text-muted">Aucun produit en vente cette semaine avec ces filtres.</p>}
        </div></div>
      </Panel>

      <Panel title="Dépense pub totale par semaine" sub="FCFA · toutes les lignes saisies">
        <BarsChart height={220} data={perWeek} series={[{ key: 'pub', name: 'Dépense pub', color: C.c1 }]} yFmt={compact} tipFmt={(v) => `${nf(v)} F`} gap={[perWeek[NW - 2].label, perWeek[NW - 1].label]} />
      </Panel>
    </>
  )
}
