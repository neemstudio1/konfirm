import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowUpRight, Grid3x3, LayoutGrid, Link2, List, PackageSearch, Plus, Search, Truck } from 'lucide-react'
import { FatigueMini, RoasMini, productHealth } from '../components/prodviz'
import { GaugeArc, Silo } from '../components/fun'
import { useApp, useCat } from '../store'
import { CMAP, SMAP } from '../data/mock'
import { DS, DS_ORDER, DState, Listing, NW, productPeriod, productWeeks, sumRows, trendOf, nicheOk } from '../data/lifecycle'
import { usePeriodWW } from '../components/period'
import { Button, Input, PageHeader, Select, cx } from '../components/ui'
import { C, Panel, Spark, TH, TargetBar, compact, nf } from '../components/viz'
import { Cover, MChip, NewShipment, NicheMatrix, ProdCell, StateLegend, Thumb } from '../components/catalog'
import { Cycle } from './Tests'

export const TrendChip = ({ t }: { t: ReturnType<typeof trendOf> }) => {
  const m: Record<string, [string, string]> = { hausse: ['En hausse', 'text-pos'], stable: ['Stable', 'text-muted'], baisse: ['S’essouffle', 'text-neg'], nouveau: ['Nouveau', 'text-info'], aucun: ['—', 'text-muted'] }
  const [l, c] = m[t.kind]
  return <span className={cx('whitespace-nowrap text-[11.5px] font-semibold', c)}>{l}{t.delta !== null && t.kind !== 'stable' ? ` ${t.delta > 0 ? '+' : '−'}${nf(Math.abs(t.delta), 0)} %` : ''}</span>
}

export default function Products() {
  const { state, dispatch, filters, toast } = useApp()
  const { cat, ix, set, fee } = useCat()
  const nav = useNavigate()
  const P = usePeriodWW()
  const [q, setQ] = useState('')
  const [st, setSt] = useState<DState | 'all'>('all')
  const [ship, setShip] = useState<{ pid?: string; m?: string } | null>(null)
  const [view, setView0] = useState<'cards' | 'rows'>(() => { try { return (localStorage.getItem('konfirm.catView') as any) || 'cards' } catch { return 'cards' } })
  const setView = (v: 'cards' | 'rows') => { setView0(v); try { localStorage.setItem('konfirm.catView', v) } catch { /* rien */ } }
  const okL = (l: Listing) => (!filters.stores.length || filters.stores.includes(l.store)) && (!filters.markets.length || filters.markets.includes(l.market)) && nicheOk(filters.niches, l.productId) && l.status !== 'test'
  const prods = cat.products.filter((p) => p.phase === 'catalogue')

  const rows = useMemo(() => prods.map((p) => {
    const ls = cat.listings.filter((l) => l.productId === p.id && okL(l))
    const markets = [...new Set(ls.map((l) => l.market))].sort((a, b) => CMAP[b].weight - CMAP[a].weight)
    const states = markets.map((m) => ({ m, s: ix.state(p.id, m), stores: ls.filter((l) => l.market === m).map((l) => SMAP[l.store].name) }))
    const wr = productWeeks(cat, ix, p.id, { pred: okL }, fee)
    const last4 = productPeriod(cat, ix, p.id, { pred: okL }, P.ww)
    const stock = markets.reduce((s, m) => s + (cat.stock[`${p.id}|${m}`] ?? 0), 0)
    const pend = markets.reduce((s, m) => s + ix.pending(`${p.id}|${m}`).reduce((a, x) => a + x.units, 0), 0)
    const deliv = wr.map((r) => r.delivered)
    const trend = trendOf(deliv)
    const avg = markets.reduce((s, m) => s + ix.avg3(`${p.id}|${m}`), 0)
    const full = wr.slice(0, NW - 1)
    const health = productHealth({ delivered: last4.delivered, spend: last4.spend, cpa: last4.cpa, max: last4.breakeven, profit: last4.profit, trend: trend.kind })
    return { p, ls, markets, states, last4, stock, pend, deliv, trend, stores: new Set(ls.map((l) => l.store)).size, cover: avg > 0 ? stock / avg : null, cpaS: full.slice(-8).map((r) => r.cpa), maxS: full.slice(-8).map((r) => r.delivered ? r.breakeven : null), health, roasS: full.slice(-8).map((r) => r.spend ? r.revenue / r.spend : null), roasMin: last4.margin > 0 ? last4.revenue / last4.margin : null }
  }).filter((r) => r.ls.length), [cat, ix, filters, fee])

  const pairs = rows.flatMap((r) => r.states)
  const counts = Object.fromEntries(DS_ORDER.map((s) => [s, pairs.filter((x) => x.s === s).length])) as Record<DState, number>
  const shown = rows.filter((r) => (st === 'all' || r.states.some((x) => x.s === st)) && r.p.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.last4.delivered - a.last4.delivered)
  const allM = [...new Set(rows.flatMap((r) => r.markets))].sort((a, b) => CMAP[b].weight - CMAP[a].weight)
  const COLS = 'minmax(230px,1.6fr) minmax(200px,1.5fr) .8fr minmax(150px,1fr) .9fr minmax(180px,1.2fr) 96px'

  return (
    <>
      <PageHeader title="Catalogue"
        sub="Étape 2 : les produits validés en test. Un même produit peut tourner dans plusieurs boutiques et plusieurs marchés ; le stock, lui, est partagé par marché (il dort chez le livreur du pays)."
        right={<><Link to="/tests"><Button><Plus size={15} />Nouveau test</Button></Link><Button variant="primary" onClick={() => setShip({})}><Truck size={15} />Créer une expédition</Button></>} />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-7">
        {DS_ORDER.map((s) => (
          <button key={s} onClick={() => setSt(st === s ? 'all' : s)} title={DS[s].hint}
            className={cx('flex flex-col items-start gap-1 rounded-2xl border bg-surface p-3.5 text-left transition hover:border-brand', st === s ? 'border-gold ring-2 ring-gold/40' : 'border-line')}>
            <span className="flex items-center gap-1.5 text-[12px] text-muted"><span className={cx('h-2.5 w-2.5 rounded-sm', DS[s].dot)} />{DS[s].label}</span>
            <b className="tnum text-[26px] leading-none">{counts[s]}</b>
            <span className="text-[11px] text-muted">produit × marché</span>
          </button>
        ))}
      </div>

      {state.unmatched.length > 0 && (
        <Panel title="Produits reçus sans fiche" sub={`${state.unmatched.length} à associer`} foot="Une commande est arrivée par webhook avec un identifiant produit Shopify inconnu. Elle n’est pas perdue : elle attend ici. Associe l’identifiant à un produit (même si le nom est différent), ou lance un test si c’est un nouveau produit.">
          <div className="flex flex-col gap-2">
            {state.unmatched.map((u) => <Unmatched key={u.id} u={u} onLink={(pid) => {
              set((c) => { const ex = c.listings.find((l) => l.productId === pid && l.store === u.store && l.market === u.country)
                return ex ? { ...c, listings: c.listings.map((l) => l.id === ex.id ? { ...l, shopifyIds: [...l.shopifyIds, u.shopifyId] } : l) }
                  : { ...c, listings: [{ id: `${u.store}-${pid}-${u.country}`, productId: pid, store: u.store, market: u.country, shopifyIds: [u.shopifyId], url: '', price: ix.pmap[pid].price, status: 'valide', since: Date.now() }, ...c.listings] } })
              dispatch({ type: 'unmatchedResolve', id: u.id }); toast(`Associé à « ${ix.pmap[pid].name} » · les prochaines commandes seront reconnues`)
            }} />)}
          </div>
        </Panel>
      )}

      <Panel title="Produits" sub={`${shown.length} produits${st !== 'all' ? ` · filtre : ${DS[st].label.toLowerCase()}` : ''} · chiffres : ${P.label.toLowerCase()} (bénéfice = marge après pub, avant charges)`}
        right={<div className="flex items-center gap-2"><label className="flex items-center gap-2 rounded-xl border border-line px-3 py-2"><Search size={15} className="text-muted" /><input aria-label="Rechercher un produit" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher" className="w-36 bg-transparent text-[13px] outline-none" /></label>
          <div className="flex rounded-xl border border-line p-0.5" role="group" aria-label="Affichage">{([['cards', LayoutGrid, 'Cartes'], ['rows', List, 'Lignes']] as const).map(([v, I, l]) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)} className={cx('flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold', view === v ? 'bg-surface2 text-ink' : 'text-muted hover:text-ink')}><I size={14} />{l}</button>)}</div></div>}
        foot="Bénéfice = CA livré − achat − transit − livraison − retours − pub. CPA max = prix − achat − transit − livraison (− retours et commission) : ce qu’on peut payer en pub pour une commande livrée sans perdre d’argent. Courbe : livrées par semaine, la ligne orange lisse sur 3 semaines, la dernière barre hachurée est la semaine en cours. ROAS = CA livré ÷ pub de la semaine ; pointillés rouges = ROAS minimum (CA ÷ marge avant pub) : en dessous, la pub coûte plus que ce que la vente rapporte. Compteur CPA : CPA réel ÷ CPA max (vert sous 80 %, orange jusqu’à 100 %, rouge au-delà). Silo : stock en semaines de ventes (plein = couverture visée), hachuré = en route. Clique un produit pour toute sa data.">
        {view === 'cards' ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {shown.map((r) => { const wk = r.deliv.slice(-4, -1).reduce((s, v) => s + v, 0) / 3, L = r.last4, sales = r.deliv.some((v) => v > 0)
              const roas = L.spend ? L.revenue / L.spend : null, cpaR = L.delivered && L.spend && L.breakeven > 0 ? L.cpa / L.breakeven : null, rt = trendOf(r.roasS.map((v) => v ?? 0).concat([0]))
              const target = cat.coverTarget ?? 6
              const sCol = r.stock <= 0 ? 'rgb(var(--neg))' : r.cover !== null && r.cover < cat.reorderWeeks ? 'rgb(var(--warn))' : 'rgb(var(--c2))'
              return (
                <div key={r.p.id} onClick={() => nav(`/produits/${r.p.id}`)} className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-line bg-surface transition hover:border-brand hover:shadow-md">
                  <div className="relative h-28 overflow-hidden"><Cover p={r.p} />
                    <span className="absolute left-2.5 top-2.5 rounded-full bg-surface/90 px-2 py-0.5 text-[11px] font-semibold text-ink backdrop-blur">{r.p.niche}</span>
                    <span title={r.health.tip} className={cx('absolute right-2.5 top-2.5 rounded-full bg-surface/95 px-2.5 py-0.5 text-[11.5px] font-bold backdrop-blur', r.health.cls)}>{r.health.label}</span>
                  </div>
                  <div className="flex flex-1 flex-col gap-3 p-4">
                    <div className="flex flex-col gap-1.5">
                      <span className="flex items-baseline justify-between gap-2"><b className="truncate text-[15px]">{r.p.name}</b><span className="tnum shrink-0 text-[12.5px] font-semibold">{nf(r.p.price)} F</span></span>
                      <span className="flex flex-wrap gap-1">{r.states.slice(0, 7).map((x) => <MChip key={x.m} m={x.m} s={x.s} title={`${CMAP[x.m].n} · ${DS[x.s].label} · ${x.stores.join(', ')}`} />)}{r.states.length > 7 && <span className="text-[11.5px] text-muted">+{r.states.length - 7}</span>}</span>
                    </div>
                    <div className="flex flex-col gap-1">
                      <span className="flex items-center justify-between gap-2 text-[12px]"><span className="font-semibold">Essoufflement <span className="font-normal text-muted">· livrées / sem.</span></span><TrendChip t={r.trend} /></span>
                      {sales ? <FatigueMini data={r.deliv} down={r.trend.kind === 'baisse'} h={60} /> : <span className="flex h-[60px] items-center text-[12px] text-muted">Pas encore de ventes</span>}
                    </div>
                    <div className="flex flex-col gap-1">
                      <span className="flex items-center justify-between gap-2 text-[12px]"><span className="font-semibold">ROAS <span className="font-normal text-muted">· CA livré ÷ pub</span></span>
                        <span className="flex items-baseline gap-1.5"><b className={cx('tnum text-[15px]', roas !== null && r.roasMin !== null && roas < r.roasMin ? 'text-neg' : 'text-pos')}>{roas === null ? '—' : `× ${nf(roas, 1)}`}</b>{roas !== null && rt.delta !== null && <span className={cx('tnum text-[11px] font-semibold', rt.kind === 'baisse' ? 'text-neg' : rt.kind === 'hausse' ? 'text-pos' : 'text-muted')}>{rt.delta > 0 ? '+' : '−'}{nf(Math.abs(rt.delta), 0)} %</span>}</span></span>
                      <RoasMini data={r.roasS} min={r.roasMin} h={56} />
                      {r.roasMin !== null && <span className="flex items-center gap-1.5 text-[11px] text-muted"><span className="inline-block w-3 border-t-2 border-dashed border-neg" />ROAS minimum × {nf(r.roasMin, 1)} (en dessous, on perd de l’argent)</span>}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="flex flex-col items-center gap-0.5 rounded-xl bg-surface2/60 px-2 pb-2 pt-2.5">
                        <span className="self-start text-[12px] font-semibold">CPA <span className="font-normal text-muted">· face au max</span></span>
                        <GaugeArc ratio={cpaR} size={120} sub={cpaR === null ? 'pub pas encore saisie' : `${compact(L.cpa)} / max ${compact(L.breakeven)}`} />
                      </div>
                      <div className="flex items-center gap-2.5 rounded-xl bg-surface2/60 px-3 py-2.5">
                        <Silo level={r.cover !== null ? r.cover / target : r.stock > 0 ? 1 : 0} incoming={wk ? r.pend / (wk * target) : 0} color={sCol} w={40} h={84} alert={r.stock <= 0} />
                        <span className="flex min-w-0 flex-col leading-tight"><span className="text-[12px] font-semibold">Stock</span><b className="tnum text-[17px]">{nf(r.stock)}</b><span className="text-[11px] text-muted">{r.cover !== null ? `${nf(r.cover, 1)} sem. de ventes` : 'pas de ventes'}</span>{r.pend > 0 && <span className="text-[11px] font-semibold text-info">+{nf(r.pend)} en route</span>}</span>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-px overflow-hidden rounded-xl bg-line">
                      {([['Bénéfice', L.delivered ? `${compact(L.profit)} F` : '—', L.profit < 0 ? 'text-neg' : ''], ['Livrées / sem.', sales ? nf(wk, 0) : '—', ''], ['Taux de livraison', L.confirmed ? `${nf((L.dcoh / L.confirmed) * 100, 0)} %` : '—', '']] as const).map(([l, v, x]) => <span key={l} className="flex min-w-0 flex-col gap-0.5 bg-surface px-2.5 py-1.5"><span className="truncate text-[10.5px] text-muted">{l}</span><b className={cx('tnum truncate text-[13.5px]', x)}>{v}</b></span>)}
                    </div>
                    <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-3">
                      <span className="line-clamp-2 text-[12px] text-muted">{r.health.tip}</span>
                      <span onClick={(e) => e.stopPropagation()} className="shrink-0"><Button size="sm" onClick={() => setShip({ pid: r.p.id, m: r.states.find((x) => x.s === 'a_commander' || x.s === 'rupture' || x.s === 'recommander')?.m })}><Truck size={13} />Expédition</Button></span>
                    </div>
                  </div>
                </div>
              ) })}
            {!shown.length && <p className="py-6 text-center text-[13px] text-muted">Aucun produit avec ces filtres.</p>}
          </div>
        ) : (
        <div className="-mx-2 overflow-x-auto"><div className="min-w-[1180px] px-2">
          <div className="grid items-center gap-4 border-b border-line pb-2.5" style={{ gridTemplateColumns: COLS }}>
            <TH>Produit</TH><TH>Marchés et statut</TH><TH right>Stock</TH><TH>Livrés par semaine</TH><TH right>Bénéfice net</TH><TH right>CPA réel / CPA max (F)</TH><span />
          </div>
          {shown.map((r) => (
            <div key={r.p.id} onClick={() => nav(`/produits/${r.p.id}`)} className="grid cursor-pointer items-center gap-4 border-b border-line py-2.5 text-[13px] transition last:border-0 hover:bg-surface2/60" style={{ gridTemplateColumns: COLS }}>
              <ProdCell p={r.p} sub={`${r.p.niche} · ${r.stores} boutique${r.stores > 1 ? 's' : ''}`} />
              <span className="flex flex-wrap gap-1.5">{r.states.slice(0, 7).map((x) => <MChip key={x.m} m={x.m} s={x.s} title={`${CMAP[x.m].n} · ${DS[x.s].label} · ${x.stores.join(', ')}`} />)}{r.states.length > 7 && <span className="text-[11.5px] text-muted">+{r.states.length - 7}</span>}</span>
              <span className="tnum text-right"><b>{nf(r.stock)}</b>{r.pend > 0 && <span className="block text-[11px] text-info">+{nf(r.pend)} en route</span>}</span>
              <span className="flex items-center gap-2">{r.deliv.some((v) => v > 0) ? <><Spark data={r.deliv.slice(0, -1)} w={84} h={24} color={r.trend.kind === 'baisse' ? C.neg : C.c1} /><TrendChip t={r.trend} /></> : <span className="text-[12px] text-muted">—</span>}</span>
              <span className={cx('tnum text-right font-semibold', r.last4.profit < 0 && 'text-neg')}>{r.last4.delivered ? nf(r.last4.profit) : '—'}</span>
              <span className="flex justify-end">{r.last4.delivered && r.last4.spend ? <TargetBar value={r.last4.cpa} target={r.last4.breakeven} higherIsBetter={false} fmt={(v) => nf(v)} w={70} /> : <span className="text-[12px] text-muted">pas encore de ventes</span>}</span>
              <span className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                <Button size="sm" title="Créer une expédition" aria-label={`Créer une expédition pour ${r.p.name}`} onClick={() => setShip({ pid: r.p.id, m: r.states.find((x) => x.s === 'a_commander' || x.s === 'rupture' || x.s === 'recommander')?.m })}><Truck size={14} /></Button>
                <Link to={`/produits/${r.p.id}`} aria-label={`Carte de ${r.p.name}`} className="rounded-lg p-1.5 text-muted hover:bg-surface2"><ArrowUpRight size={16} /></Link>
              </span>
            </div>
          ))}
          {!shown.length && <p className="py-6 text-center text-[13px] text-muted">Aucun produit avec ces filtres.</p>}
        </div></div>
        )}
      </Panel>

      <Link to="/matrice" className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 text-[13px] transition hover:border-brand"><Grid3x3 size={18} className="text-muted" /><span className="flex-1"><b>Matrice produits × marchés</b><span className="block text-muted">Bénéfice, CPA face au CPA max, livraisons et stock de chaque produit dans chaque pays, et les niches qui marchent.</span></span><ArrowUpRight size={16} /></Link>

      {ship && <NewShipment open pid={ship.pid} market={ship.m} onClose={() => setShip(null)} />}
    </>
  )
}

function Unmatched({ u, onLink }: { u: { id: string; title: string; store: string; shopifyId: string; country: string }; onLink: (pid: string) => void }) {
  const { cat } = useCat()
  const opts = cat.products.filter((p) => p.phase !== 'rejete')
  const [pid, setPid] = useState(opts[0]?.id)
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl bg-surface2/70 px-4 py-3">
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-warn/15 text-warn"><PackageSearch size={16} /></span>
      <span className="flex min-w-[220px] flex-1 flex-col"><b className="text-[13.5px]">{u.title}</b><span className="text-[12.5px] text-muted">{SMAP[u.store].name} · {CMAP[u.country].n} · ID Shopify <span className="font-mono">{u.shopifyId}</span></span></span>
      <Select label="Produit Konfirm" value={pid} onChange={setPid} options={opts.map((p) => [p.id, p.name])} />
      <Button onClick={() => onLink(pid)}><Link2 size={14} />Associer</Button>
      <Link to="/tests"><Button variant="ghost"><Plus size={14} />Nouveau produit (test)</Button></Link>
    </div>
  )
}
