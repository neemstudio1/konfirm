import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ChevronLeft, ChevronRight, Copy, HandCoins, Plus, Save, Trash2 } from 'lucide-react'
import { NOW, useApp, useCat } from '../store'
import { CMAP, DAY_MS } from '../data/mock'
import { Move, NW, OUT_CATS, PRODUCT_CATS, accFor, agencyOf, catOf, courierDue, wDate, wFull } from '../data/lifecycle'
import { Button, CountryTag, Input, PageHeader, Select, cx } from '../components/ui'
import { HeroKpis, Panel, TH, compact, nf } from '../components/viz'
import { NewMove, MovePreset } from '../components/NewMove'
import { Donut } from '../components/fun'
import { PALETTE } from '../components/FinanceBoard'
import { agencyLabel } from './Agencies'

// Sélecteur de semaine (mercredi → mardi)
export function WeekNav({ wi, setWi, max = NW - 1 }: { wi: number; setWi: (n: number) => void; max?: number }) {
  const { ix } = useCat()
  const w = ix.W[wi]
  return (
    <div className="flex items-center gap-1 rounded-xl border border-line bg-surface p-1">
      <button aria-label="Semaine précédente" disabled={wi === 0} onClick={() => setWi(wi - 1)} className="rounded-lg p-1.5 hover:bg-surface2 disabled:opacity-30"><ChevronLeft size={16} /></button>
      <span className="min-w-[230px] text-center text-[13.5px] font-semibold">{wFull(w)} <span className="font-normal text-muted">· {wDate(w)}</span></span>
      <button aria-label="Semaine suivante" disabled={wi >= max} onClick={() => setWi(wi + 1)} className="rounded-lg p-1.5 hover:bg-surface2 disabled:opacity-30"><ChevronRight size={16} /></button>
    </div>
  )
}

const FIXED = OUT_CATS.filter((c) => !['Pub evergreen', 'Pub testing', 'Coût d’achat stock', 'Coût de transit', 'Coût de livraison'].includes(c))
type Line = { key: string; cat: string; market: string; account: string; pid: string; amount: string; label: string }

// ------------------------------------------------------------------ Frais de la semaine
export function WeeklyCosts() {
  const { cat, ix, set } = useCat()
  const { toast, filters } = useApp()
  const [wi, setWi] = useState(NW - 2)
  const w = ix.W[wi], end = wi < NW - 1 ? ix.W[wi + 1] : Infinity
  const markets = useMemo(() => [...new Set(cat.accounts.map((a) => a.market))].sort((a, b) => CMAP[b].weight - CMAP[a].weight), [cat.accounts])
  const accM = Object.fromEntries(cat.accounts.map((a) => [a.id, a.market]))
  const inWeek = (mv: Move, a: number, b: number) => mv.manual && mv.amount < 0 && mv.at >= a && mv.at < b && mv.kind !== 'virement' && mv.kind !== 'livraison' && (!filters.markets.length || filters.markets.includes(accM[mv.account]))
  const done = cat.moves.filter((mv) => inWeek(mv, w, end)).sort((a, b) => b.at - a.at)
  const prev = wi > 0 ? cat.moves.filter((mv) => inWeek(mv, ix.W[wi - 1], w)) : []
  const [lines, setLines] = useState<Line[]>([])
  const blank = (): Line => { const m = filters.markets[0] ?? markets[0]; return { key: String(Math.random()), cat: FIXED[0], market: m, account: accFor(cat, m, 'pay').id, pid: '', amount: '', label: '' } }
  const upd = (k: string, p: Partial<Line>) => setLines(lines.map((l) => l.key === k ? { ...l, ...p, ...(p.market ? { account: accFor(cat, p.market, 'pay').id, pid: '' } : {}) } : l))
  const copyPrev = () => setLines([...lines, ...prev.map((mv) => ({ key: String(Math.random()), cat: catOf(mv), market: accM[mv.account], account: mv.account, pid: mv.productId ?? '', amount: String(-mv.amount), label: mv.label }))])
  const save = () => {
    const at = Math.min(NOW, w + 3 * DAY_MS)
    const fresh: Move[] = lines.filter((l) => +l.amount > 0).map((l, i) => ({ id: `WF${Date.now()}-${i}`, account: l.account, at, amount: -+l.amount, kind: 'autre', cat: l.cat, label: l.label || l.cat, manual: true, productId: l.pid || undefined }))
    set((c) => ({ ...c, moves: [...fresh, ...c.moves] }))
    toast(`${fresh.length} frais enregistrés pour ${wFull(w)} · −${nf(fresh.reduce((s, x) => s - x.amount, 0))} F`); setLines([])
  }
  const del = (id: string) => { set((c) => ({ ...c, moves: c.moves.filter((x) => x.id !== id) })); toast('Frais supprimé : le compte est recrédité') }
  const byM = markets.map((m) => ({ m, v: -done.filter((x) => accM[x.account] === m).reduce((s, x) => s + x.amount, 0) })).filter((x) => x.v > 0)
  const total = byM.reduce((s, x) => s + x.v, 0)
  const COLS = 'minmax(150px,1fr) 130px minmax(150px,1fr) minmax(150px,1fr) 120px minmax(150px,1.2fr) 32px'
  return (
    <>
      <PageHeader title="Frais de la semaine" sub="Tout ce qui sort chaque semaine en dehors de la pub et du stock : créas, abonnements Shopify et apps, salaires, frais de retrait… Chaque frais sort du compte d’un pays. Rattache-le à un produit si c’est pour lui (créas d’un produit) : il comptera dans son point mort."
        right={<><Button onClick={copyPrev} disabled={!prev.length}><Copy size={15} />Reprendre la semaine d’avant ({prev.length})</Button><Button variant="primary" disabled={!lines.some((l) => +l.amount > 0)} onClick={save}><Save size={15} />Enregistrer</Button></>} />
      <div className="flex flex-wrap items-center gap-3"><WeekNav wi={wi} setWi={(n) => { setWi(n); setLines([]) }} />{lines.length > 0 && <span className="text-[12.5px] text-warn">{lines.length} ligne(s) pas encore enregistrée(s)</span>}</div>
      <HeroKpis items={[{ label: 'Frais saisis cette semaine', v: compact(total), u: 'FCFA', sub: `${done.length} lignes` }, ...byM.slice(0, 3).map((x) => ({ label: CMAP[x.m].n, v: compact(x.v), u: 'FCFA', sub: 'sortis des comptes du pays' }))]} />
      <Panel title="Nouveaux frais" sub={`à enregistrer pour ${wFull(w)}`} right={<Button size="sm" onClick={() => setLines([...lines, blank()])}><Plus size={14} />Ajouter une ligne</Button>}>
        <div className="-mx-2 overflow-x-auto"><div className="min-w-[1000px] px-2">
          <div className="grid items-center gap-3 border-b border-line pb-2.5" style={{ gridTemplateColumns: COLS }}><TH>Catégorie</TH><TH>Pays</TH><TH>Compte qui paie</TH><TH>Produit (optionnel)</TH><TH right>Montant (F)</TH><TH>Libellé</TH><span /></div>
          {lines.map((l) => { const prods = [...new Set(cat.listings.filter((x) => x.market === l.market).map((x) => x.productId))].map((x) => ix.pmap[x]).filter(Boolean)
            return (
              <div key={l.key} className="grid items-center gap-3 border-b border-line py-2 text-[13px]" style={{ gridTemplateColumns: COLS }}>
                <Select label="Catégorie" value={l.cat} onChange={(v) => upd(l.key, { cat: v })} options={[...new Set([...FIXED, ...cat.moves.filter((x) => x.manual && x.cat && x.amount < 0).map((x) => x.cat!)])].filter((x) => !['Pub evergreen', 'Pub testing'].includes(x)).map((x) => [x, x])} />
                <Select label="Pays" value={l.market} onChange={(v) => upd(l.key, { market: v })} options={markets.map((x) => [x, CMAP[x].n])} />
                <Select label="Compte" value={l.account} onChange={(v) => upd(l.key, { account: v })} options={cat.accounts.filter((a) => a.market === l.market || a.kind === 'banque').map((a) => [a.id, a.market === l.market ? a.name : `${a.name} (${a.market})`])} />
                <Select label="Produit" value={l.pid} onChange={(v) => upd(l.key, { pid: v })} options={[['', PRODUCT_CATS.includes(l.cat) ? 'Choisir…' : 'Frais généraux'], ...prods.map((p) => [p.id, p.name] as [string, string])]} />
                <Input inputMode="numeric" aria-label="Montant" value={l.amount} onChange={(e) => upd(l.key, { amount: e.target.value.replace(/\D/g, '') })} className="tnum text-right" />
                <Input aria-label="Libellé" value={l.label} onChange={(e) => upd(l.key, { label: e.target.value })} placeholder={l.cat} />
                <button aria-label="Retirer la ligne" onClick={() => setLines(lines.filter((x) => x.key !== l.key))} className="rounded-lg p-1.5 text-muted hover:bg-surface2"><Trash2 size={15} /></button>
              </div>
            ) })}
          {!lines.length && <p className="py-5 text-center text-[13px] text-muted">Ajoute une ligne, ou reprends les frais de la semaine d’avant puis ajuste les montants.</p>}
        </div></div>
      </Panel>
      <Panel title="Déjà enregistrés" sub={`${wFull(w)} · ${done.length} frais`} foot="La pub se saisit dans « Pub par produit », l’achat et le transit passent par les expéditions, les frais de livraison par les reversements des livreurs.">
        <div className="flex flex-col divide-y divide-line">
          {done.map((mv) => (
            <div key={mv.id} className="flex flex-wrap items-center gap-3 py-2 text-[13px]">
              <CountryTag c={accM[mv.account]} /><b className="w-44 truncate">{catOf(mv)}</b><span className="min-w-0 flex-1 truncate text-muted">{mv.label}{mv.productId && ` · ${ix.pmap[mv.productId]?.name}`}</span>
              <span className="text-[12px] text-muted">{cat.accounts.find((a) => a.id === mv.account)?.name}</span>
              <b className="tnum w-28 text-right">−{nf(-mv.amount)}</b>
              <button aria-label="Supprimer ce frais" onClick={() => del(mv.id)} className="rounded-lg p-1.5 text-muted hover:bg-surface2 hover:text-neg"><Trash2 size={14} /></button>
            </div>
          ))}
          {!done.length && <p className="py-4 text-[13px] text-muted">Aucun frais saisi pour cette semaine.</p>}
        </div>
      </Panel>
    </>
  )
}

// ------------------------------------------------------------------ Reversements des livreurs
export function Payouts() {
  const { cat } = useCat()
  const { filters } = useApp()
  const [mv, setMv] = useState<MovePreset | null>(null)
  const due = courierDue(cat, NOW)
  const rows = Object.entries(due).filter(([m]) => !filters.markets.length || filters.markets.includes(m)).sort((a, b) => b[1].due - a[1].due)
  const accM = Object.fromEntries(cat.accounts.map((a) => [a.id, a.market]))
  const hist = cat.moves.filter((x) => x.kind === 'cod' && x.at <= NOW && (!filters.markets.length || filters.markets.includes(accM[x.account]))).sort((a, b) => b.at - a.at).slice(0, 25)
  const total = rows.reduce((s, [, x]) => s + Math.max(0, x.due), 0)
  const late = rows.filter(([, x]) => x.due > 0 && x.weeks >= 2)
  return (
    <>
      <PageHeader title="Reversements des agences et livreurs" sub="Quand une commande passe « livrée », son montant compte tout de suite dans le chiffre d’affaires, mais l’argent est chez l’agence de livraison (ou ton livreur). Il arrive sur ton compte quand elle te le reverse : enregistre-le ici, pays par pays. Les frais retenus suivent les tarifs de l’agence du pays."
        right={<Button variant="primary" onClick={() => setMv({ dir: 'in', cat: 'Reversement livreurs', market: rows[0]?.[0] })}><HandCoins size={15} />Enregistrer un reversement</Button>} />
      <HeroKpis items={[
        { label: 'Chez les agences', info: 'Colis livrés et encaissés par les agences (ou tes livreurs), moins leurs frais (livraison, retours, commission), moins ce qu’ils ont déjà reversé.', v: compact(total), u: 'FCFA', sub: `${rows.filter(([, x]) => x.due > 0).length} pays` },
        { label: 'En retard', info: 'Pays où il reste de l’argent et où le dernier reversement date de 2 semaines ou plus.', v: String(late.length), sub: late.length ? late.map(([m]) => m).join(', ') : 'aucun' },
        { label: 'Reversé ces 4 semaines', v: compact(hist.filter((x) => x.at > NOW - 28 * DAY_MS).reduce((s, x) => s + x.amount, 0)), u: 'FCFA' },
      ]} />
      {(() => {
        const pos = rows.filter(([, x]) => x.due > 0)
        const sorted = [...pos].sort((p1, p2) => p2[1].due - p1[1].due)
        const slices = sorted.slice(0, 7).map(([m, x], i) => ({ label: CMAP[m].n, v: x.due, color: PALETTE[i % PALETTE.length] }))
        if (sorted.length > 7) slices.push({ label: 'Autres pays', v: sorted.slice(7).reduce((s2, [, x]) => s2 + x.due, 0), color: 'rgb(var(--muted) / .45)' })
        const byAg = new Map<string, { name: string; due: number; ms: string[]; last: number; late: number }>()
        pos.forEach(([m, x]) => { const ag = agencyOf(cat, m), k = ag?.id ?? 'none', t = byAg.get(k) ?? { name: ag ? ag.name : 'Sans agence (livreurs)', due: 0, ms: [], last: 0, late: 0 }
          t.due += x.due; t.ms.push(m); t.last = Math.max(t.last, x.lastAt); if (x.weeks >= 2) t.late += x.due; byAg.set(k, t) })
        const ags = [...byAg.values()].sort((x, y) => y.due - x.due), maxAg = Math.max(1, ...ags.map((x) => x.due))
        const G = rows.reduce((t, [, x]) => ({ gross: t.gross + x.gross, fees: t.fees + x.fees, paid: t.paid + x.paid, due: t.due + Math.max(0, x.due) }), { gross: 0, fees: 0, paid: 0, due: 0 })
        const parts = [{ l: 'Frais gardés par les agences', v: G.fees, c: 'rgb(var(--muted) / .55)' }, { l: 'Déjà reversé sur tes comptes', v: G.paid, c: 'rgb(var(--c2))' }, { l: 'Encore chez les agences', v: G.due, c: 'rgb(var(--c3))' }]
        return (
          <Panel title="L’argent qui attend chez les agences" sub="ce qu’elles ont encaissé pour toi et pas encore reversé, aujourd’hui" foot="Clique un pays ou une agence pour enregistrer le reversement. Une agence est en retard quand son dernier reversement date de 2 semaines ou plus.">
            <div className="flex flex-col gap-2">
              <span className="flex flex-wrap items-baseline justify-between gap-2 text-[12.5px]"><b className="text-[13.5px]">Depuis le début : {compact(G.gross)} F encaissés chez tes clients</b><span className="text-muted">frais + reversé + encore chez elles</span></span>
              <div className="flex h-4 gap-[2px] overflow-hidden rounded-full">{parts.filter((x) => x.v > 0).map((x) => <span key={x.l} title={`${x.l} : ${compact(x.v)} F`} style={{ width: `${(x.v / Math.max(1, G.gross)) * 100}%`, background: x.c }} />)}</div>
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-[12px]">{parts.map((x) => <span key={x.l} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: x.c }} />{x.l}<b className="tnum">{compact(x.v)} F</b><span className="text-muted">{nf((x.v / Math.max(1, G.gross)) * 100, 0)} %</span></span>)}</div>
            </div>
            <div className="grid gap-4 pt-2 lg:grid-cols-2">
              <div className="flex flex-col gap-2 rounded-xl border border-line p-4"><b className="text-[13.5px]">Répartition par pays</b><span className="-mt-1.5 text-[12px] text-muted">argent encore chez les agences</span>
                <Donut data={slices} center={`${compact(total)} F`} centerSub="à récupérer" onPick={(d) => { const r = sorted.find(([m]) => CMAP[m].n === d.label); if (r) setMv({ dir: 'in', cat: 'Reversement livreurs', market: r[0] }) }} /></div>
              <div className="flex flex-col gap-3 rounded-xl border border-line p-4"><b className="text-[13.5px]">Par agence</b><span className="-mt-2.5 text-[12px] text-muted">qui te doit combien, et depuis quand</span>
                {ags.map((x) => (
                  <button key={x.name} onClick={() => setMv({ dir: 'in', cat: 'Reversement livreurs', market: x.ms[0] })} className="flex flex-col gap-1.5 rounded-lg p-1.5 text-left hover:bg-surface2/60">
                    <span className="flex items-center gap-2 text-[13px]"><b className="flex-1 truncate">{x.name}</b><b className="tnum">{compact(x.due)} F</b></span>
                    <span className="h-2.5 overflow-hidden rounded-full bg-surface2"><span className="flex h-full"><span className="h-full bg-c3" style={{ width: `${((x.due - x.late) / maxAg) * 100}%` }} /><span className="h-full bg-neg" style={{ width: `${(x.late / maxAg) * 100}%` }} /></span></span>
                    <span className="flex flex-wrap items-center gap-x-2 text-[11.5px] text-muted"><span>{x.ms.map((m) => CMAP[m].n).join(', ')}</span><span>·</span><span>{!x.last ? 'jamais reversé' : NOW - x.last < 7 * DAY_MS ? 'reversé cette semaine' : `dernier reversement il y a ${Math.floor((NOW - x.last) / (7 * DAY_MS))} sem.`}</span>{x.late > 0 && <span className="inline-flex items-center gap-1 font-semibold text-neg"><AlertTriangle size={12} />{compact(x.late)} F en retard</span>}</span>
                  </button>))}
                {!ags.length && <p className="text-[13px] text-muted">Rien n’attend chez les agences.</p>}
                <span className="flex items-center gap-3 border-t border-line pt-2 text-[11.5px] text-muted"><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-c3" />à jour</span><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-neg" />en retard (2 semaines et plus)</span></span>
              </div>
            </div>
          </Panel>)
      })()}
      <Panel title="Par pays" sub="ce que chaque pays te doit" foot="Encaissé = colis livrés (y compris les unités en plus). Frais = livraison par commande + colis refusés + commission d’encaissement du pays (Marchés et coûts). Reversé = entrées « Reversement livreurs » moins les frais déjà déduits.">
        <div className="-mx-2 overflow-x-auto"><div className="min-w-[860px] px-2">
          <div className="grid items-center gap-3 border-b border-line pb-2.5" style={{ gridTemplateColumns: 'minmax(160px,1.2fr) repeat(4, minmax(100px,1fr)) minmax(150px,1fr) 150px' }}><TH>Pays</TH><TH right>Encaissé</TH><TH right>Frais</TH><TH right>Déjà reversé</TH><TH right>Reste dû</TH><TH>Dernier reversement</TH><span /></div>
          {rows.map(([m, x]) => (
            <div key={m} className="grid items-center gap-3 border-b border-line py-2.5 text-[13px] tnum last:border-0" style={{ gridTemplateColumns: 'minmax(160px,1.2fr) repeat(4, minmax(100px,1fr)) minmax(150px,1fr) 150px' }}>
              <span className="flex items-center gap-2"><CountryTag c={m} /><span className="flex flex-col leading-tight"><b>{CMAP[m].n}</b><span className="text-[11px] text-muted">{agencyLabel(cat, m) ?? 'livreurs (sans agence)'}</span></span></span>
              <span className="text-right">{nf(x.gross)}</span><span className="text-right text-muted">−{nf(x.fees)}</span><span className="text-right text-muted">{nf(x.paid)}</span>
              <b className={cx('text-right', x.due > 0 && x.weeks >= 2 && 'text-warn')}>{nf(Math.max(0, x.due))}</b>
              <span className={cx('text-[12.5px]', x.weeks >= 2 && x.due > 0 ? 'text-warn' : 'text-muted')}>{x.lastAt ? `${new Date(x.lastAt).toLocaleDateString('fr-FR')} · il y a ${x.weeks} sem.` : 'jamais'}</span>
              <span className="flex justify-end"><Button size="sm" disabled={x.due <= 0} onClick={() => setMv({ dir: 'in', cat: 'Reversement livreurs', market: m })}>Reversement reçu</Button></span>
            </div>
          ))}
        </div></div>
      </Panel>
      <Panel title="Derniers reversements" sub={`${hist.length} derniers`} right={<Link to="/finances/mouvements?cat=Reversement%20livreurs" className="text-[12.5px] font-semibold text-brandink hover:underline">Tout voir</Link>}>
        <div className="flex flex-col divide-y divide-line">
          {hist.map((x) => <div key={x.id} className="flex items-center gap-3 py-2 text-[13px]"><span className="tnum w-24 text-muted">{new Date(x.at).toLocaleDateString('fr-FR')}</span><CountryTag c={accM[x.account]} /><span className="flex-1 truncate">{x.label}</span><span className="text-[12px] text-muted">{cat.accounts.find((a) => a.id === x.account)?.name}</span><b className="tnum w-28 text-right text-pos">+{nf(x.amount)}</b></div>)}
        </div>
      </Panel>
      {mv && <NewMove {...mv} onClose={() => setMv(null)} />}
    </>
  )
}
