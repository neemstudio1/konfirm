import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Check, ChevronLeft, ChevronRight, CircleDot, Pencil, RotateCw, Rocket, X } from 'lucide-react'
import { useCat, useOrders } from '../store'
import { CMAP, SMAP } from '../data/mock'
import { Prod, TICKET, Test, Verdict, fwdFor, mc, testStats, ticketOf, transitUnit, unitSheet } from '../data/lifecycle'
import { Button, Drawer, Seg, cx } from './ui'
import { compact, nf } from './viz'
import { Cover, Thumb } from './catalog'

export const flag = (m: string) => String.fromCodePoint(...[...m.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))
const VS: Record<Verdict, { label: string; bg: string; fg: string; icon: any }> = {
  cours: { label: 'En cours', bg: 'bg-info/10', fg: 'text-info', icon: CircleDot },
  prolonge: { label: 'Prolongé', bg: 'bg-warn/10', fg: 'text-warn', icon: RotateCw },
  valide: { label: 'Validé', bg: 'bg-pos/10', fg: 'text-pos', icon: Check },
  rejete: { label: 'Rejeté', bg: 'bg-neg/10', fg: 'text-neg', icon: X },
}
type Row = { t: Test; p: Prod; s: ReturnType<typeof testStats> }
const PER = 10

// Matrice : produits en lignes (10 par page), pays en colonnes. Tailles de cases fixes d'une page à l'autre.
const ROW_H = 76, PROD_W = 230, CELL_W = 116
export function TestMatrix({ rows, onOpen, tab, setTab, counts }: { rows: Row[]; onOpen: (pid: string) => void; tab: 'live' | 'done' | 'all'; setTab: (v: any) => void; counts: [number, number, number] }) {
  const { cat } = useCat()
  const [page, setPage] = useState(0)
  const prods = useMemo(() => { const m = new Map<string, { p: Prod; last: number }>(); rows.forEach((r) => { const x = m.get(r.p.id); if (!x || r.t.start > x.last) m.set(r.p.id, { p: r.p, last: r.t.start }) }); return [...m.values()].sort((a, b) => b.last - a.last).map((x) => x.p) }, [rows])
  const markets = useMemo(() => [...new Set(rows.map((r) => r.t.market))].sort((a, b) => CMAP[b].weight - CMAP[a].weight), [rows])
  const pages = Math.max(1, Math.ceil(prods.length / PER)), pg = Math.min(page, pages - 1)
  const list = prods.slice(pg * PER, pg * PER + PER)
  const cell = (pid: string, m: string) => rows.filter((r) => r.p.id === pid && r.t.market === m).sort((a, b) => b.t.start - a.t.start)[0]
  const COLS = `${PROD_W}px repeat(${markets.length}, minmax(${CELL_W}px, 1fr))`
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center gap-3">
        <b className="text-[15px]">Matrice des tests</b><span className="text-[12.5px] text-muted">{prods.length} produits · {markets.length} pays</span>
        <span className="ml-auto"><Seg value={tab} onChange={(v) => { setTab(v); setPage(0) }} items={[['live', `En cours · ${counts[0]}`], ['done', `Conclus · ${counts[1]}`], ['all', `Tous · ${counts[2]}`]]} /></span>
        <span className="flex items-center gap-1"><Button size="sm" aria-label="Produits précédents" disabled={pg === 0} onClick={() => setPage(pg - 1)}><ChevronLeft size={15} /></Button><span className="tnum min-w-[96px] text-center text-[12.5px] text-muted">{prods.length ? `${pg * PER + 1}–${Math.min(prods.length, pg * PER + PER)} sur ${prods.length}` : '0'}</span><Button size="sm" aria-label="Produits suivants" disabled={pg >= pages - 1} onClick={() => setPage(pg + 1)}><ChevronRight size={15} /></Button></span>
      </div>
      {!prods.length ? <p className="py-10 text-center text-[13px] text-muted">Aucun test avec ces filtres.</p> :
      <div className="overflow-x-auto"><div style={{ minWidth: PROD_W + markets.length * (CELL_W + 6) }}>
        <div className="sticky top-0 grid gap-1.5 pb-1.5" style={{ gridTemplateColumns: COLS }}>
          <span className="flex items-end px-1 text-[11.5px] font-semibold text-muted">Produit</span>
          {markets.map((m) => (
            <span key={m} className="flex h-[58px] flex-col items-center justify-center rounded-lg bg-surface2 text-center">
              <span className="text-[22px] leading-none">{flag(m)}</span>
              <b className="mt-1 w-full truncate px-1 text-[12px]">{CMAP[m].n}</b>
              <span className="text-[10.5px] text-muted">{rows.filter((r) => r.t.market === m).length} tests</span>
            </span>
          ))}
        </div>
        {list.map((p) => {
          const tk = TICKET[ticketOf(cat, p.price)]
          return (
            <div key={p.id} className="grid gap-1.5 pb-1.5" style={{ gridTemplateColumns: COLS, height: ROW_H + 6 }}>
              <button onClick={() => onOpen(p.id)} title="Voir la fiche du produit" className="flex min-w-0 items-center gap-2.5 rounded-lg px-1.5 text-left hover:bg-surface2">
                <Thumb p={p} size={40} />
                <span className="flex min-w-0 flex-col gap-0.5"><b className="truncate text-[12.5px]">{p.name}</b>
                  <span className="flex items-center gap-1.5 text-[10.5px] text-muted"><span className={cx('shrink-0 whitespace-nowrap rounded px-1.5 py-px font-semibold', tk.cls)}>{tk.label}</span><span className="truncate">{p.niche}</span></span></span>
              </button>
              {markets.map((m) => { const r = cell(p.id, m)
                if (!r) return <span key={m} className="rounded-lg border border-dashed border-line" />
                const V = VS[r.t.verdict]
                return (
                  <button key={m} onClick={() => onOpen(p.id)} title={`${p.name} · ${CMAP[m].n} · ${V.label}`} className={cx('flex min-w-0 flex-col items-start justify-center gap-0.5 overflow-hidden rounded-lg px-2.5 text-left transition hover:ring-2 hover:ring-brand', V.bg)}>
                    <span className={cx('flex items-center gap-1 text-[11.5px] font-bold', V.fg)}><V.icon size={13} />{r.t.pushedAt ? 'Au catalogue' : V.label}</span>
                    <span className="tnum text-[12.5px] font-semibold">{compact(r.s.spend)} F</span>
                    <span className="tnum truncate text-[11px] text-muted">{r.s.n} cmd · {r.s.res} rés.</span>
                  </button>
                ) })}
            </div>
          )
        })}
      </div></div>}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-muted">{(Object.keys(VS) as Verdict[]).map((k) => { const V = VS[k]; return <span key={k} className="flex items-center gap-1.5"><span className={cx('flex h-4 w-4 items-center justify-center rounded', V.bg, V.fg)}><V.icon size={11} /></span>{V.label}</span> })}<span>· Dans chaque case : pub dépensée, commandes reçues, réservations. Clique une case ou un produit pour sa fiche complète.</span></div>
    </div>
  )
}

// Récap de tout ce qu'on sait sur un produit
export function ProductRecap({ pid, onClose, onEdit, onPush }: { pid: string; onClose: () => void; onEdit: (t: Test) => void; onPush: (t: Test) => void }) {
  const { cat, ix } = useCat()
  const all = useOrders({ ignorePeriod: true })
  const p = ix.pmap[pid]
  if (!p) return null
  const tests = cat.tests.filter((t) => t.productId === pid).sort((a, b) => b.start - a.start)
  const ls = cat.listings.filter((l) => l.productId === pid)
  const markets = [...new Set([...tests.map((t) => t.market), ...ls.map((l) => l.market)])]
  const tk = TICKET[ticketOf(cat, p.price)]
  const facts: [string, string][] = [['Prix de vente', `${nf(p.price)} F`], ['Prix d’achat', `${nf(p.cost)} F`], ['Catégorie', tk.label], ['Niche', String(p.niche)], ['Poids unitaire', `${nf(p.kg, 2)} kg`], ['Volume unitaire', `${nf(p.cbm, 4)} CBM`],
    ['Pays d’achat', p.origin], ['Transport prévu', p.mode === 'avion' ? 'Avion' : 'Bateau'], ['Fournisseur', p.supplier], ['Créé le', new Date(p.createdAt).toLocaleDateString('fr-FR')], ['Phase', p.phase === 'catalogue' ? 'Au catalogue' : p.phase === 'test' ? 'En test' : 'Rejeté'], ['IDs Shopify', ls.flatMap((l) => l.shopifyIds).slice(0, 3).join(', ') || '—']]
  const rows: [string, (m: string) => string, boolean?][] = [
    ['Transitaire', (m) => fwdFor(cat, p.origin, m, p.mode)?.name.split(' ')[0] ?? '—'], ['Transit / unité', (m) => nf(transitUnit(cat, p, m))], ['Livraison client', (m) => nf(mc(cat, m).deliv)],
    ['Coût total / commande', (m) => nf(unitSheet(cat, p, m).cost), true], ['Bénéfice avant pub', (m) => nf(unitSheet(cat, p, m).margin), true], ['CPA max Facebook', (m) => nf(unitSheet(cat, p, m).cpaFb), true]]
  return (
    <Drawer open onClose={onClose} title={p.name}>
      <div className="flex flex-col gap-5 p-5 text-[13px]">
        <div className="h-44 overflow-hidden rounded-2xl"><Cover p={p} /></div>
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-line sm:grid-cols-3">{facts.map(([l, v]) => <span key={l} className="flex flex-col gap-0.5 bg-surface p-2.5"><span className="text-[11px] text-muted">{l}</span><b className="truncate">{v}</b></span>)}</div>
        <div className="flex flex-col gap-2">
          <b>Fiche de rentabilité estimée</b>
          <div className="overflow-x-auto"><table className="tnum w-full text-[12.5px]"><thead><tr className="text-muted"><th className="py-1 text-left font-medium">FCFA par commande</th>{markets.map((m) => <th key={m} className="py-1 text-right font-semibold">{flag(m)} {m}</th>)}</tr></thead>
            <tbody>{rows.map(([l, f, b]) => <tr key={l} className="border-t border-line"><td className={cx('py-1', b && 'font-semibold')}>{l}</td>{markets.map((m) => <td key={m} className={cx('py-1 text-right', b && 'font-bold')}>{f(m)}</td>)}</tr>)}</tbody></table></div>
        </div>
        <div className="flex flex-col gap-2">
          <b>Tests ({tests.length})</b>
          {tests.map((t) => { const s = testStats(cat, t, p, all, Date.now()); const V = VS[t.verdict]
            return (
              <div key={t.id} className="flex flex-col gap-2 rounded-xl border border-line p-3">
                <div className="flex flex-wrap items-center gap-2"><span className="text-[18px] leading-none">{flag(t.market)}</span><b>{CMAP[t.market].n}</b><span className="text-muted">· {SMAP[t.store].name} · J+{s.days}</span>
                  <span className={cx('ml-auto inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-semibold', V.bg, V.fg)}><V.icon size={12} />{t.pushedAt ? 'Au catalogue' : V.label}</span></div>
                <div className="tnum grid grid-cols-4 gap-2 text-[12px]">{[['Pub', `${compact(s.spend)} F`], ['Commandes', `${s.n}${t.manual ? ' (saisies)' : ''}`], ['Réservées', `${s.res} · ${nf(s.resR, 0)} %`], ['Coût / rés.', s.res ? `${nf(s.cpa)} F` : '—']].map(([l, v]) => <span key={l} className="flex flex-col rounded-lg bg-surface2 px-2 py-1.5"><span className="text-[10.5px] text-muted">{l}</span><b>{v}</b></span>)}</div>
                {t.note && <span className="text-[12px] text-muted">« {t.note} »</span>}
                <div className="flex flex-wrap gap-2">
                  {(t.verdict === 'cours' || t.verdict === 'prolonge' || (t.verdict === 'valide' && !t.pushedAt)) && <Button size="sm" onClick={() => onEdit(t)}><Pencil size={13} />Mettre à jour</Button>}
                  {t.verdict === 'valide' && !t.pushedAt && <Button size="sm" variant="primary" onClick={() => onPush(t)}><Rocket size={13} />Push to catalog</Button>}
                </div>
              </div>
            ) })}
        </div>
        {p.phase === 'catalogue' && <Link to={`/produits/${p.id}`} className="inline-flex items-center gap-1 font-semibold text-brandink hover:underline">Ouvrir la carte produit<ArrowRight size={14} /></Link>}
      </div>
    </Drawer>
  )
}
