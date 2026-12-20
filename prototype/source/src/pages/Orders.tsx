import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Sparkles, Download, Plus, Search, Send, Check, RefreshCcw, Archive, UserPlus, ExternalLink, LayoutList, Columns3, X, MessageCircle, ShieldAlert, Clock, Gem, PhoneCall, Truck, PackageCheck, PackageX, CornerDownRight } from 'lucide-react'
import { compact, nf } from '../components/viz'
import { useApp, useOrders } from '../store'
import { COUNTRIES, DAY_MS, MOTIFS, Order, SMAP, STATUS, STATUS_ORDER, STORES, StatusKey, TEAM, money, CMAP, buildEvents, nextFor } from '../data/mock'
import { openStatusImport } from '../components/StatusImport'
import { Button, Card, CountryTag, Drawer, Empty, Input, Modal, PageHeader, Risk, Seg, Select, StatusBadge, ago, cx } from '../components/ui'
import { ChatPanel } from '../components/Chat'
import { OrderActions, OrderFacts } from '../components/OrderParts'

const COLS = '36px 1.7fr 1fr 1.5fr .55fr 1fr .9fr 1.15fr'
// Le parcours d'une commande en 5 étapes, et des vues rapides transverses
const STAGES: { k: string; l: string; d: string; i: any; st: StatusKey[] }[] = [
  { k: 'stage:confirmer', l: 'À confirmer', d: 'nouvelles, contactées, en discussion, à traiter', i: PhoneCall, st: ['nouvelle', 'contactee', 'discussion', 'a_traiter'] },
  { k: 'stage:relancer', l: 'À relancer', d: 'injoignables, reportées, liste d’attente', i: RefreshCcw, st: ['injoignable', 'reportee', 'liste_attente'] },
  { k: 'stage:route', l: 'En route', d: 'confirmées, envoyées, en livraison', i: Truck, st: ['confirmee', 'envoyee', 'en_livraison'] },
  { k: 'stage:livrees', l: 'Livrées', d: 'commandes de la période déjà livrées et payées', i: PackageCheck, st: ['livree'] },
  { k: 'stage:perdues', l: 'Perdues', d: 'annulées, refusées à la porte', i: PackageX, st: ['annulee', 'refusee'] },
]
const QUICKV: { k: string; l: string; i: any; f: (o: Order) => boolean }[] = [
  { k: 'unread', l: 'Messages non lus', i: MessageCircle, f: (o) => !!o.unread },
  { k: 'risk', l: 'À risque', i: ShieldAlert, f: (o) => o.risk >= 60 },
  { k: 'stale', l: 'Sans réponse depuis 24 h', i: Clock, f: (o) => ['contactee', 'injoignable'].includes(o.status) && Date.now() - o.createdAt > DAY_MS },
  { k: 'big', l: 'Gros paniers', i: Gem, f: (o) => o.amountXof >= 30000 || o.qty >= 2 },
  { k: 'free', l: 'Non assignées', i: UserPlus, f: (o) => !o.assignee && !['livree', 'annulee', 'refusee'].includes(o.status) },
]
const PAGE = 30

// Le trajet des commandes : une route avec 4 arrêts, une sortie pour les perdues, des étiquettes pour les vues rapides
function OrderRoute({ base, counts, tab, setTab, qv, setQv }: { base: Order[]; counts: Record<string, number>; tab: string; setTab: (t: string) => void; qv: string | null; setQv: (v: string | null) => void }) {
  const stat = (g: typeof STAGES[number]) => { const n = g.st.reduce((s2, k) => s2 + (counts[k] ?? 0), 0); return { n, amt: base.filter((o) => g.st.includes(o.status)).reduce((s2, o) => s2 + o.amountXof, 0), pc: base.length ? (n / base.length) * 100 : 0 } }
  const cur = STAGES.find((x) => x.k === tab || x.st.includes(tab as StatusKey))
  const main = STAGES.slice(0, 4), lost = STAGES[4], L = stat(lost)
  const Stop = ({ g, i }: { g: typeof STAGES[number]; i: number }) => { const on = cur?.k === g.k, x = stat(g)
    return (
      <button onClick={() => setTab(on && tab === g.k ? 'all' : g.k)} aria-pressed={on} className={cx('group relative flex flex-col items-center gap-2 rounded-2xl px-2 pb-3 pt-0 text-center transition', on ? 'bg-surface2' : 'hover:bg-surface2/60')}>
        <span className={cx('relative z-10 flex h-11 w-11 items-center justify-center rounded-full border-[3px] transition', on ? 'border-navy bg-gold text-goldink' : 'border-navy bg-surface text-ink group-hover:bg-goldsoft')}><g.i size={18} strokeWidth={2} /></span>
        <span className="flex flex-col items-center gap-0.5">
          <span className="text-[11px] font-bold uppercase tracking-[.08em] text-muted">Arrêt {i + 1}</span>
          <b className="text-[13.5px]">{g.l}</b>
          <span className="tnum text-[26px] font-bold leading-none">{nf(x.n)}</span>
          <span className="tnum text-[11.5px] text-muted">{compact(x.amt)} F · {nf(x.pc, 0)} %</span>
        </span>
      </button>) }
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 shadow-card">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <b className="text-[16px]">Le trajet de tes {nf(base.length)} commandes</b>{base.some((o) => o.test) && <span className="text-[12px] text-muted">dont {nf(base.filter((o) => o.test).length)} de test (hors chiffres)</span>}
        <span className="text-[12.5px] text-muted">clique un arrêt pour filtrer la liste, puis affine par statut</span>
        {(tab !== 'all' || qv) && <button onClick={() => { setTab('all'); setQv(null) }} className="ml-auto text-[12.5px] font-semibold text-brandink hover:underline">Tout afficher</button>}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_230px]">
        <div className="relative">
          <div aria-hidden className="kroad absolute left-[12.5%] right-[12.5%] top-[16px] z-[1] hidden sm:block" />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{main.map((g, i) => <Stop key={g.k} g={g} i={i} />)}</div>
        </div>
        <button onClick={() => setTab(cur?.k === lost.k && tab === lost.k ? 'all' : lost.k)} aria-pressed={cur?.k === lost.k} className={cx('flex items-start gap-3 rounded-2xl border-2 border-dashed p-3.5 text-left transition', cur?.k === lost.k ? 'border-neg/50 bg-neg/[.06]' : 'border-line hover:border-muted')}>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface2 text-neg"><lost.i size={18} /></span>
          <span className="flex flex-col gap-0.5"><span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-[.08em] text-muted"><CornerDownRight size={12} />Sortie de route</span><b className="text-[13.5px]">{lost.l}</b><span className="tnum text-[22px] font-bold leading-none">{nf(L.n)}</span><span className="tnum text-[11.5px] text-muted">{compact(L.amt)} F · {nf(L.pc, 0)} %</span><span className="text-[11px] text-muted">{lost.d}</span></span>
        </button>
      </div>
      {cur && cur.st.length > 1 && (() => { const tot = Math.max(1, cur.st.reduce((s2, k) => s2 + (counts[k] ?? 0), 0))
        return (
          <div className="flex flex-col gap-1.5">
            <span className="flex items-center justify-between text-[12px] font-semibold text-muted"><span>Dans « {cur.l} » : répartition par statut</span>{tab !== cur.k && <button onClick={() => setTab(cur.k)} className="text-brandink hover:underline">Toute l’étape</button>}</span>
            <div className="flex gap-[3px] overflow-hidden rounded-xl">
              {cur.st.map((k) => { const n = counts[k] ?? 0, on = tab === k
                return <button key={k} onClick={() => setTab(on ? cur.k : k)} aria-pressed={on} style={{ flexGrow: Math.max(n, tot * 0.12) }} className={cx('flex min-w-[118px] basis-0 flex-col items-start gap-0.5 px-3 py-2 text-left transition', on ? 'bg-navy text-white' : 'bg-surface2 hover:bg-line')}>
                  <span className="flex items-center gap-1.5 text-[12px] font-semibold"><span className={cx('h-2 w-2 rounded-full', STATUS[k].dot)} />{STATUS[k].label}</span>
                  <span className={cx('tnum text-[16px] font-bold leading-none', on && 'text-gold')}>{nf(n)} <span className={cx('text-[11px] font-medium', on ? 'text-white/70' : 'text-muted')}>{nf((n / tot) * 100, 0)} %</span></span>
                </button> })}
            </div>
          </div>) })()}
      <div className="flex flex-wrap items-center gap-2 border-t border-dashed border-line pt-3.5">
        <span className="mr-1 text-[11px] font-bold uppercase tracking-[.08em] text-muted">Étiquettes</span>
        {QUICKV.map((v) => { const n = base.filter(v.f).length; return <button key={v.k} data-on={qv === v.k} onClick={() => setQv(qv === v.k ? null : v.k)} className="ktag"><v.i size={14} />{v.l}<span className="n">{n}</span></button> })}
      </div>
    </section>
  )
}

async function csv(rows: Order[]) {
  const head = ['id', 'date', 'client', 'telephone', 'pays', 'adresse', 'boutique', 'produit', 'quantite', 'montant', 'statut', 'motif', 'relances', 'risque', 'crea']
  const lines = rows.map((o) => [o.id, new Date(o.createdAt).toISOString(), o.name, o.phone, o.country, o.area, SMAP[o.store].name, o.product.name, o.qty, money(o), STATUS[o.status].label, o.motif ? MOTIFS[o.motif] : '', o.relances, o.risk, o.creative].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';'))
  const data = '\ufeff' + [head.join(';'), ...lines].join('\n')
  // Dans l'aperçu Claude : capacité « downloads » ; en local : lien de téléchargement classique
  const c = (window as any).claude
  if (c?.use) { const dl = await c.use('downloads'); if (dl) { try { await dl.save({ filename: 'commandes-konfirm.csv', data }) } catch { /* refusé */ } return } }
  const blob = new Blob([data], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'commandes-konfirm.csv'; a.click()
}

export default function Orders({ preset }: { preset?: StatusKey }) {
  const all = useOrders({ ignorePeriod: !!preset })
  const { dispatch, toast, setFilters } = useApp()
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<string>(preset || params.get('status') || 'all')
  const [q, setQ] = useState('')
  const [risk, setRisk] = useState('all')
  const [qv, setQv] = useState<string | null>(null)
  const [assignee, setAssignee] = useState('all')
  const [view, setView] = useState<'list' | 'kanban'>('list')
  const [sel, setSel] = useState<Record<string, boolean>>({})
  const [open, setOpen] = useState<string | null>(null)
  const [page, setPage] = useState(0)
  const [creating, setCreating] = useState(false)
  const [dragOver, setDragOver] = useState<string | null>(null)

  useEffect(() => { if (preset) setTab(preset) }, [preset])
  useEffect(() => { const s = params.get('status'); const c = params.get('country'); if (s && !preset) setTab(s); if (c) setFilters({ markets: [c] }) }, [params])
  useEffect(() => setPage(0), [tab, q, risk, assignee, all, qv])

  const base = useMemo(() => {
    return all.filter((o) => {
      if (risk === 'high' && o.risk < 60) return false
      if (risk === 'mid' && (o.risk < 30 || o.risk >= 60)) return false
      if (risk === 'low' && o.risk >= 30) return false
      if (assignee !== 'all' && (o.assignee || '') !== (assignee === 'none' ? '' : assignee)) return false
      if (q) { const t = q.toLowerCase(); if (!`${o.id} ${o.name} ${o.phone} ${o.area} ${o.product.name}`.toLowerCase().includes(t)) return false }
      return true
    })
  }, [all, risk, assignee, q])
  const counts = useMemo(() => { const c: Record<string, number> = { all: base.length }; STATUS_ORDER.forEach((s) => (c[s] = base.filter((o) => o.status === s).length)); return c }, [base])
  const stage = STAGES.find((x) => x.k === tab)
  const qf = QUICKV.find((v) => v.k === qv)?.f
  const list = (tab === 'all' ? base : stage ? base.filter((o) => stage.st.includes(o.status)) : base.filter((o) => o.status === tab)).filter((o) => !qf || qf(o))
  const pageRows = list.slice(page * PAGE, page * PAGE + PAGE)
  const selected = Object.keys(sel).filter((k) => sel[k])
  const allPageSel = pageRows.length > 0 && pageRows.every((o) => sel[o.id])
  const openO = all.find((o) => o.id === open)

  const bulk = (s: StatusKey, label: string) => { dispatch({ type: 'status', ids: selected, status: s }); toast(`${selected.length} commande(s) → ${label}`); setSel({}) }
  const bulkRelance = () => {
    selected.forEach((id) => { const o = all.find((x) => x.id === id)!; dispatch({ type: 'message', id, msg: { who: 'agent', at: Date.now(), tag: 'Relance groupée', text: `Bonjour ${o.name.split(' ')[0]}, votre commande ${o.id} est prête. Un simple clic suffit pour la confirmer.`, btns: ['Je confirme', 'Annuler'] } }) })
    toast(`${selected.length} relance(s) envoyée(s)`); setSel({})
  }

  return (
    <>
      <PageHeader title={preset ? 'À traiter' : 'Commandes'} sub={preset ? 'Conversations où l’agent n’est pas assez sûr de lui : un humain décide. Toutes dates confondues.' : 'Commandes COD remontées par les webhooks Shopify, selon la période, les boutiques et les marchés choisis en haut.'}
        right={<>
          <Button onClick={() => openStatusImport()}><Sparkles size={15} />Mettre à jour avec l’agent IA</Button>
          <Button onClick={() => csv(list)}><Download size={15} />Exporter CSV</Button>
          <Button variant="primary" onClick={() => setCreating(true)}><Plus size={15} />Nouvelle commande</Button>
        </>} />

      {!preset && <OrderRoute base={base} counts={counts} tab={tab} setTab={(t) => { setTab(t); setParams({}) }} qv={qv} setQv={setQv} />}

      <div className="flex flex-wrap items-center gap-2.5">
        <label className="flex h-10 min-w-[220px] flex-1 items-center gap-2 rounded-[10px] border border-line bg-surface px-3 text-muted sm:max-w-[320px]">
          <Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom, téléphone, ville, produit…" aria-label="Rechercher" className="flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-muted" />
          {q && <button aria-label="Effacer" onClick={() => setQ('')}><X size={14} /></button>}
        </label>
        <Select label="Risque" value={risk} onChange={setRisk} options={[['all', 'Tous les risques'], ['high', 'Risque élevé'], ['mid', 'Risque moyen'], ['low', 'Risque faible']]} />
        <Select label="Assignée" value={assignee} onChange={setAssignee} options={[['all', 'Toute l’équipe'], ['none', 'Non assignées'], ...TEAM.map((t) => [t.id, t.name] as [string, string])]} />
        <div className="flex-1" />
        {!preset && <div role="group" className="flex gap-1 rounded-[10px] border border-line bg-surface p-1">
          <button onClick={() => setView('list')} className={cx('flex h-8 items-center gap-1.5 rounded-[7px] px-3 text-[12.5px] font-semibold', view === 'list' ? 'bg-brandsoft text-brandink' : 'text-muted')}><LayoutList size={14} />Liste</button>
          <button onClick={() => setView('kanban')} className={cx('flex h-8 items-center gap-1.5 rounded-[7px] px-3 text-[12.5px] font-semibold', view === 'kanban' ? 'bg-brandsoft text-brandink' : 'text-muted')}><Columns3 size={14} />Kanban</button>
        </div>}
      </div>

      {selected.length > 0 && (
        <div className="sticky top-0 z-20 flex flex-wrap items-center gap-2 rounded-2xl border border-brand bg-surface p-2.5 shadow-card">
          <span className="px-2 text-[13px] font-semibold">{selected.length} sélectionnée(s)</span>
          <Button size="sm" variant="primary" onClick={() => bulk('confirmee', 'Confirmée')}><Check size={14} />Confirmer</Button>
          <Button size="sm" onClick={() => bulk('envoyee', 'Envoyée 3PL')}><Send size={14} />Envoyer à la 3PL</Button>
          <Button size="sm" onClick={bulkRelance}><RefreshCcw size={14} />Relancer</Button>
          <Select label="Assigner" value="" onChange={(v) => { if (!v) return; dispatch({ type: 'assign', ids: selected, to: v }); toast('Commandes assignées'); setSel({}) }} options={[['', 'Assigner à…'], ...TEAM.filter((t) => t.active).map((t) => [t.id, t.name] as [string, string])]} className="h-8 text-xs" />
          <Button size="sm" onClick={() => bulk('livree', 'Livrée')}><Check size={14} />Livrée</Button>
          <Select label="Changer le statut" value="" onChange={(v) => { if (v) bulk(v as StatusKey, STATUS[v as StatusKey].label) }} options={[['', 'Autre statut…'], ...STATUS_ORDER.map((k) => [k, STATUS[k].label] as [string, string])]} className="h-8 text-xs" />
          <Button size="sm" variant="danger" onClick={() => bulk('annulee', 'Annulée')}><Archive size={14} />Annuler</Button>
          <Button size="sm" variant="ghost" onClick={() => setSel({})}>Désélectionner</Button>
        </div>
      )}

      {(view === 'list' || preset) ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <div className="min-w-[980px]">
              <div className="grid items-center gap-3 border-b border-line bg-surface2 px-4 py-2.5" style={{ gridTemplateColumns: COLS }}>
                <input type="checkbox" aria-label="Tout sélectionner" checked={allPageSel} onChange={(e) => { const n = { ...sel }; pageRows.forEach((o) => (n[o.id] = e.target.checked)); setSel(n) }} className="h-4 w-4 accent-[#1D5FD6]" />
                {['Client', 'Commande', 'Produit', 'Pays', 'Montant', 'Risque', 'Statut'].map((h) => <span key={h} className="th">{h}</span>)}
              </div>
              {pageRows.map((o) => (
                <div key={o.id} onClick={() => setOpen(o.id)} className={cx('grid cursor-pointer items-center gap-3 border-b border-line px-4 py-3 text-[13px] hover:bg-surface2', open === o.id && 'bg-brandsoft', sel[o.id] && 'bg-brandsoft/60')} style={{ gridTemplateColumns: COLS }}>
                  <input type="checkbox" aria-label={`Sélectionner ${o.id}`} checked={!!sel[o.id]} onClick={(e) => e.stopPropagation()} onChange={(e) => setSel({ ...sel, [o.id]: e.target.checked })} className="h-4 w-4 accent-[#1D5FD6]" />
                  <span className="flex min-w-0 flex-col gap-0.5"><span className="flex items-center gap-1.5 font-semibold">{o.name}{o.unread && <span className="h-2 w-2 rounded-full bg-brand" title="Message non lu" />}</span><span className="truncate text-xs text-muted">{o.phone} · {o.area}</span></span>
                  <span className="flex flex-col gap-0.5"><span className="font-medium">{o.id}</span><span className="text-xs text-muted">{ago(o.createdAt)}</span></span>
                  <span className="flex min-w-0 flex-col gap-0.5"><span className="truncate">{o.product.name}</span><span className="text-xs text-muted">{SMAP[o.store].name} · ×{o.qty}</span></span>
                  <CountryTag c={o.country} />
                  <b className="font-semibold">{money(o)}</b>
                  <Risk v={o.risk} />
                  <span className="flex flex-col items-start gap-1"><StatusBadge s={o.status} /><span className="max-w-full truncate text-[11.5px] text-muted">{o.motif ? MOTIFS[o.motif] : o.status === 'reportee' ? o.reportDate : o.relances ? `${o.relances} relance(s)` : o.assignee ? `→ ${TEAM.find((t) => t.id === o.assignee)?.name}` : ''}</span></span>
                </div>
              ))}
              {pageRows.length === 0 && <Empty text="Aucune commande ne correspond à ces filtres." />}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[13px] text-muted">
            <span>{list.length} commande(s) · page {page + 1} / {Math.max(1, Math.ceil(list.length / PAGE))}</span>
            <div className="flex gap-2"><Button size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Précédent</Button><Button size="sm" disabled={(page + 1) * PAGE >= list.length} onClick={() => setPage(page + 1)}>Suivant</Button></div>
          </div>
        </Card>
      ) : (
        <>
          <p className="text-xs text-muted">Glisse une carte d’une colonne à l’autre pour changer son statut.</p>
          <div className="overflow-x-auto pb-2">
            <div className="flex min-w-max items-start gap-3">
              {STATUS_ORDER.map((s) => {
                const items = base.filter((o) => o.status === s)
                return (
                  <div key={s} onDragOver={(e) => { e.preventDefault(); setDragOver(s) }} onDragLeave={() => setDragOver(null)}
                    onDrop={(e) => { const id = e.dataTransfer.getData('text/plain'); setDragOver(null); if (id) { dispatch({ type: 'status', ids: [id], status: s }); toast(`${id} → ${STATUS[s].label}`) } }}
                    className={cx('flex w-[270px] flex-col gap-2 rounded-2xl border bg-surface2 p-2.5 transition', dragOver === s ? 'border-brand ring-2 ring-brand/30' : 'border-line')}>
                    <div className="flex items-center gap-2 px-1 pb-1 pt-1"><span className={cx('h-2.5 w-2.5 rounded-full', STATUS[s].dot)} /><span className="flex-1 text-[13px] font-semibold">{STATUS[s].label}</span><span className="text-xs text-muted">{items.length}</span></div>
                    <div className="flex max-h-[68vh] flex-col gap-2 overflow-y-auto">
                      {items.slice(0, 40).map((o) => (
                        <button key={o.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', o.id)} onClick={() => setOpen(o.id)} className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-3 text-left shadow-card hover:border-brand">
                          <span className="flex justify-between text-xs text-muted"><b className="text-ink">{o.id}</b>{ago(o.createdAt)}</span>
                          <span className="text-[13px] font-semibold">{o.name}</span>
                          <span className="text-xs text-muted">{o.product.name} · {o.area}</span>
                          <span className="flex items-center justify-between"><CountryTag c={o.country} /><b className="text-[13px]">{money(o)}</b></span>
                        </button>
                      ))}
                      {items.length > 40 && <span className="px-1 text-xs text-muted">+ {items.length - 40} autres</span>}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </>
      )}

      <Drawer open={!!openO} onClose={() => setOpen(null)} title={openO && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-col"><span className="text-base font-bold">{openO.id}</span><span className="text-xs text-muted">{SMAP[openO.store].name} · reçue {ago(openO.createdAt)} · {openO.relances} relance(s)</span></div>
          <StatusBadge s={openO.status} />
          <Link to={`/commandes/${encodeURIComponent(openO.id)}`} className="ml-auto inline-flex items-center gap-1 text-[13px] font-medium text-brandink hover:underline"><ExternalLink size={14} />Fiche complète</Link>
        </div>
      )}>
        {openO && (
          <div className="flex flex-col gap-4 p-5">
            <OrderFacts o={openO} />
            <OrderActions o={openO} compact />
            <div className="overflow-hidden rounded-2xl border border-line"><div className="border-b border-line px-4 py-2.5 text-[13px] font-semibold">Conversation WhatsApp</div><ChatPanel order={openO} height="max-h-[420px]" /></div>
          </div>
        )}
      </Drawer>

      <NewOrderModal open={creating} onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); setOpen(id) }} />
    </>
  )
}

function NewOrderModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const { dispatch, toast } = useApp()
  const [store, setStore] = useState('kola')
  const [country, setCountry] = useState('CI')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [area, setArea] = useState('')
  const [sku, setSku] = useState('')
  const st = STORES.find((s) => s.id === store)!
  useEffect(() => { setCountry(st.markets[0]); setSku(st.products[0].sku) }, [store])
  const create = () => {
    const p = st.products.find((x) => x.sku === sku) || st.products[0]
    const id = `#${st.ini}-M${Math.floor(Math.random() * 900 + 100)}`
    const o: Order = { id, name: name || 'Client sans nom', phone: phone || `${CMAP[country].prefix} 00 00 00`, area: area || CMAP[country].cities[0], country, store, product: p, qty: 1, amountXof: p.price, createdAt: Date.now(), status: 'nouvelle', relances: 0, risk: 20, intent: '—', confidence: 0, next: nextFor('nouvelle'), creative: 'Saisie manuelle', messages: [{ who: 'sys', at: Date.now(), text: 'Commande créée manuellement · message de confirmation programmé' }], events: [], notes: [] }
    o.events = buildEvents(o)
    dispatch({ type: 'add', order: o }); toast(`Commande ${id} créée`); onCreated(id)
  }
  return (
    <Modal open={open} onClose={onClose} title="Nouvelle commande manuelle" footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" onClick={create}>Créer et lancer l’agent</Button></>}>
      <div className="grid grid-cols-2 gap-3 text-[13px]">
        <label className="flex flex-col gap-1.5">Boutique<Select label="Boutique" value={store} onChange={setStore} options={STORES.map((s) => [s.id, s.name])} /></label>
        <label className="flex flex-col gap-1.5">Pays<Select label="Pays" value={country} onChange={setCountry} options={st.markets.map((c) => [c, CMAP[c].n])} /></label>
        <label className="col-span-2 flex flex-col gap-1.5">Produit<Select label="Produit" value={sku} onChange={setSku} options={st.products.map((p) => [p.sku, `${p.name} · ${p.price.toLocaleString('fr-FR')} F`])} /></label>
        <label className="flex flex-col gap-1.5">Nom du client<Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Aya Kouassi" /></label>
        <label className="flex flex-col gap-1.5">Téléphone WhatsApp<Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={CMAP[country].prefix + ' …'} /></label>
        <label className="col-span-2 flex flex-col gap-1.5">Adresse / quartier<Input value={area} onChange={(e) => setArea(e.target.value)} placeholder={CMAP[country].cities[0]} /></label>
      </div>
    </Modal>
  )
}
