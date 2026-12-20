import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CheckCircle2, CircleDot, CircleX, FlaskConical, Pencil, Plus, RotateCw, Rocket, Truck } from 'lucide-react'
import { useApp, useCat, useOrders } from '../store'
import { CMAP, DAY_MS, SMAP, STORES, shopifyId, testMessage } from '../data/mock'
import { Cat, NICHES, ORIGINS, Prod, TICKET, Test, Verdict, accFor, fwdFor, mc, slug, testStats, ticketOf, transitUnit, unitSheet } from '../data/lifecycle'
import { Button, CountryTag, Input, Modal, PageHeader, Seg, Select, Toggle, cx } from '../components/ui'
import { C, HeroKpis, Panel, Spark, TH, TargetBar, nf } from '../components/viz'
import { ImagePick, NicheMatrix, NewShipment, ProdCell, Thumb } from '../components/catalog'
import { ProductRecap, TestMatrix, flag } from '../components/testviews'
import { WinRatePanel } from '../components/winrate'

const VERDICT: Record<Verdict, { label: string; cls: string; icon: any }> = {
  cours: { label: 'En cours', cls: 'bg-info/10 text-info', icon: CircleDot },
  prolonge: { label: 'Prolongé', cls: 'bg-warn/15 text-warn', icon: RotateCw },
  valide: { label: 'Validé', cls: 'bg-pos/10 text-pos', icon: CheckCircle2 },
  rejete: { label: 'Rejeté', cls: 'bg-neg/10 text-neg', icon: CircleX },
}
export const VPill = ({ v }: { v: Verdict }) => { const V = VERDICT[v]; return <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[11.5px] font-semibold', V.cls)}><V.icon size={12} />{V.label}</span> }

export function Cycle({ at }: { at: number }) {
  const steps = [['Test', 'sans stock, liste d’attente', '/tests'], ['Catalogue', 'test validé → Push to catalog', '/produits'], ['Expédition', 'on achète le stock', '/expeditions'], ['Réception', 'stock + sortie de trésorerie', '/expeditions'], ['Vente et suivi', 'carte produit chaque semaine', '/produits']]
  return (
    <div className="flex flex-wrap items-stretch gap-1.5 text-[12.5px]">
      {steps.map(([t, d, to], i) => (
        <Link key={t} to={to} className={cx('flex min-w-[150px] flex-1 items-center gap-2.5 rounded-xl border px-3 py-2 transition hover:border-brand', i === at ? 'border-gold bg-gold/10' : 'border-line bg-surface')}>
          <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-bold', i === at ? 'bg-gold text-goldink' : 'bg-surface2 text-muted')}>{i + 1}</span>
          <span className="flex min-w-0 flex-col"><b>{t}</b><span className="truncate text-[11.5px] text-muted">{d}</span></span>
        </Link>
      ))}
    </div>
  )
}

export default function Tests() {
  const { state, dispatch } = useApp()
  const { cat, ix, set, fee } = useCat()
  const { toast } = useApp()
  const all = useOrders({ ignorePeriod: true })
  const [tab, setTab] = useState<'live' | 'done' | 'all'>('live')
  const [view, setView] = useState<'list' | 'matrix'>('list')
  const [fm, setFm] = useState(''), [ft, setFt] = useState<'all' | 'low' | 'middle' | 'high'>('all'), [fn, setFn] = useState(''), [fs, setFs] = useState('')
  const [recap, setRecap] = useState<string | null>(null)
  const [edit, setEdit] = useState<Test | null>(null)
  const [newTest, setNewTest] = useState(false)
  const [ship, setShip] = useState<{ pid: string; m: string } | null>(null)
  const testMsg: string = (state.settings as any).testMsg ?? testMessage('{prénom}', '{produit}', '{boutique}')

  const rows = useMemo(() => cat.tests.map((t) => ({ t, p: ix.pmap[t.productId], s: testStats(cat, t, ix.pmap[t.productId], all, Date.now()) }))
    .sort((a, b) => b.t.start - a.t.start), [cat.tests, ix, all, fee])
  const isLive = (t: Test) => t.verdict === 'cours' || t.verdict === 'prolonge' || (t.verdict === 'valide' && !t.pushedAt)
  const fRows = rows.filter((r) => (!fm || r.t.market === fm) && (ft === 'all' || ticketOf(cat, r.p.price) === ft) && (!fn || r.p.niche === fn) && (!fs || r.t.store === fs))
  const live = fRows.filter((r) => isLive(r.t)), done = fRows.filter((r) => !isLive(r.t))
  const shown = tab === 'live' ? live : tab === 'done' ? done : fRows
  const tMarkets = [...new Set(rows.map((r) => r.t.market))].sort((a, b) => CMAP[b].weight - CMAP[a].weight)
  const totRes = live.reduce((s, r) => s + r.s.res, 0), totN = live.reduce((s, r) => s + r.s.n, 0), totDec = live.reduce((s, r) => s + r.s.res + r.s.no + r.s.unr, 0)
  const decided = done.filter((r) => r.t.verdict === 'valide' || r.t.verdict === 'rejete')
  const COLS = 'minmax(190px,1.6fr) minmax(110px,.8fr) 92px 44px 90px minmax(200px,1.4fr) 112px minmax(150px,auto)'

  const push = (t: Test) => {
    const at = Date.now()
    set((c) => ({ ...c,
      tests: c.tests.map((x) => x.id === t.id ? { ...x, pushedAt: at } : x),
      listings: c.listings.map((l) => l.id === t.listingId ? { ...l, status: 'valide', since: at } : l),
      products: c.products.map((p) => p.id === t.productId ? { ...p, phase: 'catalogue' } : p) }))
    toast(`${ix.pmap[t.productId].name} ajouté au catalogue · ${CMAP[t.market].n} : à commander`)
  }

  return (
    <>
      <PageHeader title="Tests produits"
        sub="Étape 1 : on teste un produit sans stock. L’agent annonce une rupture momentanée et propose de réserver. Un test validé se pousse au catalogue, et c’est là qu’on commande le stock."
        right={<Button variant="primary" onClick={() => setNewTest(true)}><Plus size={15} />Nouveau test</Button>} />

      <HeroKpis items={[
        { label: 'Tests en cours', v: nf(live.filter((r) => r.t.verdict !== 'valide').length), sub: `${live.filter((r) => r.t.verdict === 'valide').length} validé${live.filter((r) => r.t.verdict === 'valide').length > 1 ? 's' : ''} à pousser au catalogue` },
        { label: 'Commandes pendant les tests', info: 'Elles ne comptent pas dans tes taux de confirmation et de livraison.', v: nf(totN) },
        { label: 'Taux de réservation', info: 'Réservations ÷ clients qui ont répondu oui, non, ou jamais.', v: nf(totDec ? (totRes / totDec) * 100 : 0, 1), u: '%' },
        { label: 'Taux de validation', info: 'Tests validés ÷ tests conclus (validés + rejetés), sur tout l’historique.', v: nf(decided.length ? (decided.filter((r) => r.t.verdict === 'valide').length / decided.length) * 100 : 0, 0), u: '%', sub: `${decided.length} tests conclus` },
      ]} />

      <WinRatePanel />

      <div className="flex flex-wrap items-center gap-2">
        <Select label="Pays" value={fm} onChange={setFm} options={[['', 'Tous les pays'], ...tMarkets.map((m) => [m, `${flag(m)} ${CMAP[m].n}`] as [string, string])]} />
        <Seg value={ft} onChange={setFt} items={[['all', 'Tous les prix'], ['low', 'Low ticket'], ['middle', 'Middle ticket'], ['high', 'High ticket']]} />
        <Select label="Niche" value={fn} onChange={setFn} options={[['', 'Toutes les niches'], ...[...new Set(rows.map((r) => String(r.p.niche)))].map((n) => [n, n] as [string, string])]} />
        <Select label="Boutique" value={fs} onChange={setFs} options={[['', 'Toutes les boutiques'], ...STORES.map((x) => [x.id, x.name] as [string, string])]} />
        {(fm || ft !== 'all' || fn || fs) && <button onClick={() => { setFm(''); setFt('all'); setFn(''); setFs('') }} className="text-[12.5px] font-semibold text-brandink hover:underline">Effacer les filtres</button>}
        <span className="ml-auto"><Seg value={view} onChange={setView} items={[['list', 'Liste'], ['matrix', 'Matrice pays × produits']]} /></span>
      </div>
      {view === 'matrix' ? <TestMatrix rows={tab === 'all' ? fRows : shown} onOpen={setRecap} tab={tab} setTab={setTab} counts={[live.length, done.length, fRows.length]} /> :
      <Panel title="Tests" sub={tab === 'live' ? 'en cours et validés à pousser' : tab === 'done' ? 'historique des tests conclus' : 'tous les tests'}
        right={<Seg value={tab} onChange={setTab} items={[['live', `En cours · ${live.length}`], ['done', `Conclus · ${done.length}`], ['all', `Tous · ${fRows.length}`]]} />}
        foot="Coût par réservation = dépense pub ÷ réservations. Trait vertical = coût max par réservation. Clique un produit pour voir tout ce qu’on sait sur lui. On peut mettre à jour un test à tout moment (J+2 conseillé pour conclure).">
        <div className="-mx-2 overflow-x-auto"><div className="min-w-[1060px] px-2">
          <div className="grid items-center gap-3 border-b border-line pb-2.5" style={{ gridTemplateColumns: COLS }}>
            <TH>Produit</TH><TH>Marché</TH><TH right>Pub dépensée</TH><TH right>Cmd</TH><TH right>Réservations</TH><TH right>Coût par réservation / max (FCFA)</TH><TH>Conclusion</TH><span />
          </div>
          {shown.map(({ t, p, s }) => (
            <div key={t.id} className="grid items-center gap-3 border-b border-line py-2.5 text-[13px] last:border-0" style={{ gridTemplateColumns: COLS }}>
              <button className="min-w-0 text-left hover:underline" onClick={() => setRecap(p.id)}><ProdCell p={p} sub={<>{p.niche} · <span className={cx('rounded px-1 py-px text-[10.5px] font-semibold', TICKET[ticketOf(cat, p.price)].cls)}>{TICKET[ticketOf(cat, p.price)].label}</span></>} /></button>
              <span className="flex min-w-0 flex-col"><span className="flex items-center gap-1.5"><CountryTag c={t.market} /><span className="text-muted">J+{s.days}</span></span><span className="truncate text-[12px] text-muted">{SMAP[t.store].name}</span></span>
              <span className="tnum flex flex-col items-end"><b>{nf(s.spend)}</b><span className="whitespace-nowrap text-[11px] text-muted">sur {nf(t.budget)}{t.spent === undefined ? ' · estimé' : ''}</span></span>
              <span className="tnum text-right font-semibold">{nf(s.n)}</span>
              <span className="tnum text-right"><b>{nf(s.res)}</b> <span className="text-muted">· {nf(s.resR, 0)} %</span></span>
              <span className="flex justify-end">{s.res ? <TargetBar value={s.cpa} target={s.max} higherIsBetter={false} fmt={(v) => nf(v)} w={84} /> : <span className="text-[12.5px] text-muted">— aucune réservation</span>}</span>
              <span className="flex flex-col items-start gap-1"><VPill v={t.verdict} />{t.verdict === 'cours' && s.days >= 2 && <span className="text-[11px] font-semibold text-goldink dark:text-gold">J+2 passé : à conclure</span>}</span>
              <span className="flex items-center justify-end gap-1.5">
                {t.verdict === 'valide' && !t.pushedAt && <Button size="sm" variant="primary" onClick={() => push(t)}><Rocket size={14} />Push to catalog</Button>}
                {t.pushedAt && (ix.state(t.productId, t.market) === 'a_commander'
                  ? <Button size="sm" onClick={() => setShip({ pid: t.productId, m: t.market })}><Truck size={14} />Créer l’expédition</Button>
                  : <Link to={`/produits/${t.productId}`} className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-brandink hover:underline">Au catalogue<ArrowRight size={13} /></Link>)}
                {isLive(t) && <Button size="sm" title={s.days < 2 ? 'Conclusion conseillée à partir de J+2' : undefined} onClick={() => setEdit(t)}><Pencil size={13} />{t.verdict === 'valide' ? '' : 'Mettre à jour'}</Button>}
                {t.verdict === 'rejete' && <span className="text-[12px] text-muted">{t.note ?? 'archivé'}</span>}
              </span>
            </div>
          ))}
          {!shown.length && <p className="py-6 text-center text-[13px] text-muted">Aucun test ici.</p>}
        </div></div>
      </Panel>}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <Panel title="Niches × marchés" sub="tests validés ÷ tests conclus" foot="Plus la case est foncée, plus la niche passe ses tests dans ce pays. Hachuré : aucun test conclu. Les filtres boutiques et marchés du haut s’appliquent.">
          <NicheMatrix onlyTests />
        </Panel>
        <Panel title="Comment marche le mode test" sub="le message est modifiable" foot="Les commandes de test sont exclues des taux de confirmation et de livraison. Elles restent visibles dans Commandes avec le statut « Liste d’attente ».">
          <div className="grid gap-4 md:grid-cols-[1fr_1fr]">
            <ol className="flex flex-col gap-3">
              {[['Le produit passe en test', 'sur un marché, sans stock.'], ['Chaque commande reçoit ce message', 'au lieu de la confirmation habituelle.'], ['« Oui, je le réserve »', 'la commande va en liste d’attente.'], ['À J+2 ou plus, on conclut', 'validé → Push to catalog, puis expédition.'], ['À la réception du stock', 'l’agent écrit à toute la liste d’attente.']].map(([t, d], i) => (
                <li key={t} className="flex gap-3 text-[13px]"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gold text-[12px] font-bold text-goldink">{i + 1}</span><span><b>{t}</b> <span className="text-muted">{d}</span></span></li>
              ))}
            </ol>
            <div className="flex flex-col gap-2 rounded-2xl bg-[#E9F2EC] p-3 dark:bg-[#0F1F17]">
              <div className="whitespace-pre-line rounded-xl rounded-tl-sm bg-white p-3 text-[13px] leading-relaxed text-[#111B21] shadow-sm dark:bg-[#1F2C33] dark:text-[#E9EDEF]">{testMsg}</div>
              <div className="grid grid-cols-2 gap-1.5">{['Oui, je le réserve', 'Non merci'].map((b) => <span key={b} className="rounded-lg bg-white py-1.5 text-center text-[12.5px] font-semibold text-[#027EB5] dark:bg-[#1F2C33] dark:text-[#53BDEB]">{b}</span>)}</div>
              <textarea aria-label="Message du mode test" value={testMsg} onChange={(e) => dispatch({ type: 'settings', patch: { testMsg: e.target.value } as any })} rows={4} className="mt-1 rounded-xl border border-line bg-surface p-2.5 text-[12.5px] outline-none focus:border-brand" />
            </div>
          </div>
        </Panel>
      </div>

      {edit && <UpdateTest t={edit} onClose={() => setEdit(null)} onRecap={() => { setRecap(edit.productId); setEdit(null) }} />}
      {recap && <ProductRecap pid={recap} onClose={() => setRecap(null)} onEdit={(t) => { setRecap(null); setEdit(t) }} onPush={(t) => { push(t) }} />}
      {newTest && <NewTest onClose={() => setNewTest(false)} />}
      {ship && <NewShipment open pid={ship.pid} market={ship.m} onClose={() => setShip(null)} />}
    </>
  )
}

function UpdateTest({ t, onClose, onRecap }: { t: Test; onClose: () => void; onRecap: () => void }) {
  const { cat, ix, set, fee } = useCat()
  const { dispatch, toast } = useApp()
  const all = useOrders({ ignorePeriod: true })
  const p = ix.pmap[t.productId]
  const s0 = testStats(cat, t, p, all, Date.now())
  const [spent, setSpent] = useState(String(t.spent ?? s0.spend))
  const [leads, setLeads] = useState(String(t.leadsFb ?? ''))
  const [note, setNote] = useState(t.note ?? '')
  const [v, setV] = useState<Verdict>(t.verdict)
  const [tell, setTell] = useState(true)
  const [manual, setManual] = useState(!!t.manual)
  const auto = testStats(cat, { ...t, manual: undefined }, p, all, Date.now())
  const [mo, setMo] = useState({ orders: String(t.manual?.orders ?? auto.n), res: String(t.manual?.res ?? auto.res), no: String(t.manual?.no ?? auto.no) })
  const man = manual ? { orders: +mo.orders || 0, res: +mo.res || 0, no: +mo.no || 0 } : undefined
  const s = testStats(cat, { ...t, spent: +spent || 0, manual: man }, p, all, Date.now())
  const us = unitSheet(cat, p, t.market)
  const wait = s.os.filter((o) => o.status === 'liste_attente')
  const go = () => {
    const at = Date.now()
    set((c) => {
      const tests = c.tests.map((x) => x.id === t.id ? { ...x, spent: +spent || 0, manual: man, leadsFb: leads ? +leads : undefined, note: note || undefined, verdict: v, decidedAt: v === 'valide' || v === 'rejete' ? at : undefined, updatedAt: at } : x)
      const others = tests.filter((x) => x.productId === t.productId && x.verdict !== 'rejete')
      const sp = +spent || 0
      const mv = c.moves.filter((m) => m.id !== `pt-${t.id}`)
      const acc = c.moves.find((m) => m.id === `pt-${t.id}`)?.account ?? accFor(c, t.market, 'pay')?.id ?? c.accounts[0].id
      return { ...c, tests, moves: sp ? [{ id: `pt-${t.id}`, account: acc, at, amount: -sp, kind: 'pub_test', label: `Pub testing · ${p.name} · ${t.market}`, ref: t.id, productId: p.id }, ...mv] : mv,
        listings: v === 'rejete' ? c.listings.map((l) => l.id === t.listingId ? { ...l, status: 'arrete', since: at } : l) : c.listings,
        products: v === 'rejete' && !others.length ? c.products.map((x) => x.id === t.productId && x.phase === 'test' ? { ...x, phase: 'rejete' } : x) : c.products }
    })
    if (v === 'rejete' && tell) wait.forEach((o) => {
      dispatch({ type: 'message', id: o.id, msg: { who: 'agent', at: Date.now(), tag: 'Fin du test', text: `Bonjour ${o.name.split(' ')[0]}, nous sommes désolés : ${p.name} ne sera finalement pas réapprovisionné. Votre réservation est annulée, vous n’avez rien à payer. Merci de votre confiance !` } } as any)
      dispatch({ type: 'status', ids: [o.id], status: 'annulee', by: 'Agent IA · fin du test', motif: 'test_pas_interesse' } as any)
    })
    toast(v === 'valide' ? `${p.name} · test validé : tu peux le pousser au catalogue` : v === 'rejete' ? `${p.name} · test rejeté${tell && wait.length ? ` · ${wait.length} réservations annulées` : ''}` : `${p.name} · test mis à jour`)
    onClose()
  }
  return (
    <Modal open onClose={onClose} title={`Mettre à jour le test · ${p.name}`} width="max-w-2xl"
      footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" onClick={go}>Enregistrer</Button></>}>
      <div className="flex flex-col gap-4 text-[13px]">
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-surface2 p-3"><Thumb p={p} size={44} /><span className="flex min-w-0 flex-1 flex-col"><b>{p.name}</b><span className="text-[12px] text-muted">{flag(t.market)} {CMAP[t.market].n} · {SMAP[t.store].name} · lancé le {new Date(t.start).toLocaleDateString('fr-FR')} · J+{s.days}</span>
          <span className="tnum text-[12px] text-muted">Prix {nf(p.price)} F · achat {nf(p.cost)} F · transit {nf(us.transit)} F · livraison {nf(us.deliv)} F · bénéfice estimé {nf(us.margin)} F</span></span>
          <Button size="sm" onClick={onRecap}>Fiche complète</Button></div>
        <div className="flex flex-col gap-2.5 rounded-xl border border-line p-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><b>Commandes du test</b><Seg value={manual ? 'm' : 'a'} onChange={(v) => setManual(v === 'm')} items={[['a', 'Remontées par Shopify'], ['m', 'Je les saisis moi-même']]} /></div>
          {manual ? <div className="grid grid-cols-3 gap-3">{([['orders', 'Commandes reçues'], ['res', 'Confirmées / réservées'], ['no', 'Annulées']] as const).map(([k, l]) => <label key={k} className="flex flex-col gap-1.5">{l}<Input inputMode="numeric" value={mo[k]} onChange={(e) => setMo({ ...mo, [k]: e.target.value.replace(/\D/g, '') })} /></label>)}</div>
            : <span className="text-[12.5px] text-muted">{auto.n} commandes reçues par Shopify depuis le début du test · {auto.res} réservées · {auto.no} annulées. Choisis « Je les saisis moi-même » si la boutique n’est pas encore reliée.</span>}
        </div>
        <div className="grid gap-px overflow-hidden rounded-xl bg-line sm:grid-cols-4">
          {[['Commandes', nf(s.n), manual ? 'saisies à la main' : 'remontées par Shopify'], ['Confirmées par l’outil', `${nf(s.res)} · ${nf(s.resR, 0)} %`, `réservations · ${s.no} non · ${s.unr} sans réponse`], ['Coût par réservation', s.res ? `${nf(s.cpa)} F` : '—', `max : ${nf(s.max)} F`], ['Max par commande Facebook', `${nf(us.cpaFb)} F`, `à ne pas dépasser · ${CMAP[t.market].n}`]].map(([l, val, sub]) => (
            <div key={l} className="flex flex-col gap-0.5 bg-surface p-3"><span className="text-[11.5px] text-muted">{l}</span><b className="tnum text-[15px]">{val}</b><span className="text-[11px] text-muted">{sub}</span></div>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">Dépense pub réelle (FCFA) · retirée de la trésorerie<Input inputMode="numeric" value={spent} onChange={(e) => setSpent(e.target.value.replace(/\D/g, ''))} /></label>
          <label className="flex flex-col gap-1.5">Résultats Facebook (leads, optionnel)<Input inputMode="numeric" value={leads} onChange={(e) => setLeads(e.target.value.replace(/\D/g, ''))} placeholder="ex. 34" /></label>
          <label className="flex flex-col gap-1.5 sm:col-span-2">Note<Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="ex. Créa UGC gagnante, prix à 27 900 OK" /></label>
        </div>
        <div className="flex flex-col gap-1.5">Conclusion<Seg value={v} onChange={setV} items={[['cours', 'En cours'], ['prolonge', 'Prolonger'], ['valide', 'Validé'], ['rejete', 'Rejeté']]} /></div>
        {v === 'valide' && <p className="rounded-xl bg-pos/10 p-3 text-[12.5px] text-pos">Après l’enregistrement, le bouton « Push to catalog » apparaît sur la ligne. Les {wait.length} personnes en liste d’attente seront prévenues à la réception du stock.</p>}
        {v === 'rejete' && <div className="flex items-center justify-between gap-3 rounded-xl border border-line p-3"><span className="flex flex-col"><b>Prévenir la liste d’attente</b><span className="text-[12.5px] text-muted">{wait.length} réservations : l’agent annonce que le produit ne reviendra pas et annule.</span></span><Toggle on={tell} onChange={setTell} label="Prévenir la liste d’attente" /></div>}
      </div>
    </Modal>
  )
}

function NewTest({ onClose }: { onClose: () => void }) {
  const { cat, set } = useCat()
  const { toast } = useApp()
  const [f, setF] = useState({ img: undefined as string | undefined, name: '', niche: NICHES[0] as string, other: '', store: STORES[0].id, markets: [STORES[0].markets[0]] as string[], price: '', cost: '', kg: '', L: '', l: '', h: '', mode: 'avion' as 'avion' | 'bateau', origin: 'Chine', budget: '90000', ids: '', supplier: '' })
  const st = STORES.find((s) => s.id === f.store)!
  const ok = f.name.trim() && f.markets.length && +f.price > 0 && +f.cost > 0 && +f.kg > 0
  const cbm = (+f.L || 0) * (+f.l || 0) * (+f.h || 0) / 1e6
  const draft: Prod = { id: 'draft', name: f.name, niche: f.niche, hue: 0, cost: +f.cost || 0, shipEst: 0, price: +f.price || 0, supplier: '', createdAt: 0, phase: 'test', kg: +f.kg || 0, cbm: cbm || (+f.kg || 0) * 0.0042, mode: f.mode, origin: f.origin }
  const go = () => {
    const now = Date.now()
    const pid = `${slug(f.name)}-${now.toString(36).slice(-4)}`
    const niche = f.niche === 'autre' ? (f.other || 'Autre') : f.niche
    const p: Prod = { ...draft, id: pid, name: f.name.trim(), niche, img: f.img, hue: (now / 7) % 360, price: +f.price, supplier: f.supplier || 'À renseigner', createdAt: now, phase: 'test' }
    const ids = f.ids.split(/[\s,;]+/).filter(Boolean)
    set((c) => ({ ...c, products: [p, ...c.products],
      listings: [...f.markets.map((m) => ({ id: `${f.store}-${pid}-${m}`, productId: pid, store: f.store, market: m, shopifyIds: ids.length ? ids : [shopifyId(pid + m)], url: `https://${st.domain}/products/${slug(f.name)}`, price: +f.price, status: 'test' as const, since: now })), ...c.listings],
      tests: [...f.markets.map((m) => ({ id: `T-${f.store}-${pid}-${m}`, productId: pid, listingId: `${f.store}-${pid}-${m}`, store: f.store, market: m, start: now, budget: +f.budget || 0, verdict: 'cours' as const })), ...c.tests] }))
    toast(`Test lancé : ${p.name} · ${f.markets.map((m) => CMAP[m].n).join(', ')} · mise à jour possible à J+2`)
    onClose()
  }
  const n = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value.replace(/\D/g, '') })
  return (
    <Modal open onClose={onClose} title="Nouveau test produit" width="max-w-2xl"
      footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" disabled={!ok} onClick={go}><FlaskConical size={15} />Lancer le test</Button></>}>
      <div className="flex flex-col gap-4 text-[13px]">
        <div className="flex gap-4">
          <ImagePick value={f.img} onChange={(img) => setF({ ...f, img })} />
          <div className="grid flex-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 sm:col-span-2">Nom du produit<Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="ex. Masseur cervical chauffant" /></label>
            <label className="flex flex-col gap-1.5">Niche<Select label="Niche" value={f.niche} onChange={(v) => setF({ ...f, niche: v })} options={[...NICHES.map((x) => [x, x] as [string, string]), ['autre', 'Autre…']]} /></label>
            {f.niche === 'autre' ? <label className="flex flex-col gap-1.5">Nouvelle niche<Input value={f.other} onChange={(e) => setF({ ...f, other: e.target.value })} placeholder="ex. Animaux" /></label>
              : <label className="flex flex-col gap-1.5">Lien fournisseur (optionnel)<Input value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })} placeholder="1688, Alibaba…" /></label>}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">Boutique<Select label="Boutique" value={f.store} onChange={(v) => setF({ ...f, store: v, markets: [STORES.find((s) => s.id === v)!.markets[0]] })} options={STORES.map((s) => [s.id, s.name])} /></label>
          <div className="flex flex-col gap-1.5">Marchés testés<div className="flex flex-wrap gap-1.5">{st.markets.map((m) => { const on = f.markets.includes(m)
            return <button key={m} type="button" aria-pressed={on} onClick={() => setF({ ...f, markets: on ? f.markets.filter((x) => x !== m) : [...f.markets, m] })} className={cx('rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold ring-1 ring-inset', on ? 'bg-brand text-white ring-brand' : 'ring-line hover:bg-surface2')}>{m}</button> })}</div></div>
          <label className="flex flex-col gap-1.5">Prix de vente (FCFA)<Input inputMode="numeric" value={f.price} onChange={n('price')} placeholder="27900" /></label>
          <label className="flex flex-col gap-1.5">Budget pub prévu par marché<Input inputMode="numeric" value={f.budget} onChange={n('budget')} /></label>
          <label className="flex flex-col gap-1.5">Prix d’achat / unité (FCFA)<Input inputMode="numeric" value={f.cost} onChange={n('cost')} placeholder="ex. 1000" /></label>
          <label className="flex flex-col gap-1.5">Poids d’une unité (kg)<Input inputMode="decimal" value={f.kg} onChange={(e) => setF({ ...f, kg: e.target.value.replace(/[^\d.]/g, '') })} placeholder="ex. 0.5" /></label>
          <div className="flex flex-col gap-1.5">Dimensions du colis unitaire (cm, pour le bateau)<div className="grid grid-cols-3 gap-1.5">{(['L', 'l', 'h'] as const).map((k) => <Input key={k} aria-label={k} inputMode="numeric" value={f[k]} onChange={n(k)} placeholder={k === 'L' ? 'long.' : k === 'l' ? 'larg.' : 'haut.'} />)}</div></div>
          <label className="flex flex-col gap-1.5">Pays d’achat<Select label="Pays d’achat" value={f.origin} onChange={(v) => setF({ ...f, origin: v })} options={ORIGINS.map((o) => [o, o])} /></label>
          <div className="flex flex-col gap-1.5">Transport prévu<Seg value={f.mode} onChange={(v) => setF({ ...f, mode: v })} items={[['avion', 'Avion · au kg'], ['bateau', 'Bateau · au CBM']]} /></div>
          <label className="flex flex-col gap-1.5 sm:col-span-2">Identifiants produit Shopify (optionnel)<Input value={f.ids} onChange={(e) => setF({ ...f, ids: e.target.value })} placeholder="le nombre à la fin de l’adresse admin …/products/16012559221119" /><span className="text-[11.5px] text-muted">Si tu le laisses vide, Konfirm le récupère à la première commande (Produits reçus sans fiche).</span></label>
        </div>
        {+f.price > 0 && +f.cost > 0 && +f.kg > 0 && <EstSheet cat={cat} p={draft} markets={f.markets} />}
        <p className="rounded-xl bg-surface2 p-3 text-[12.5px] text-muted">Pendant le test, chaque commande reçoit le message de rupture momentanée. Le transit et la livraison se calculent avec les tarifs du marché (Configuration › Marchés). Les vrais coûts arrivent avec la première expédition.</p>
      </div>
    </Modal>
  )
}

function EstSheet({ cat, p, markets }: { cat: Cat; p: Prod; markets: string[] }) {
  const rows: [string, (m: string) => string, boolean?][] = [
    ['Prix d’achat', () => nf(p.cost)], ['Transit / unité', (m) => `${nf(transitUnit(cat, p, m))}`], ['Transitaire', (m) => fwdFor(cat, p.origin, m, p.mode)?.name.split(' ')[0] ?? '—'], ['Livraison client', (m) => nf(mc(cat, m).deliv)], ['Retours (colis refusés)', (m) => nf(unitSheet(cat, p, m).ret + unitSheet(cat, p, m).cod)],
    ['Coût total / commande livrée', (m) => nf(unitSheet(cat, p, m).cost), true], ['Bénéfice estimé avant pub', (m) => nf(unitSheet(cat, p, m).margin), true],
    ['CPA max par commande livrée', (m) => nf(unitSheet(cat, p, m).margin)], ['CPA max par commande Facebook', (m) => nf(unitSheet(cat, p, m).cpaFb), true],
  ]
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line p-3">
      <span className="flex items-center justify-between"><b>Fiche de rentabilité estimée</b><span className={cx('rounded px-1.5 py-0.5 text-[11px] font-semibold', TICKET[ticketOf(cat, p.price)].cls)}>{TICKET[ticketOf(cat, p.price)].label}</span></span>
      <div className="overflow-x-auto"><table className="w-full text-[12.5px] tnum"><thead><tr className="text-muted"><th className="py-1 text-left font-medium">FCFA par commande</th>{markets.map((m) => <th key={m} className="py-1 text-right font-semibold">{m}</th>)}</tr></thead>
        <tbody>{rows.map(([l, f, b]) => <tr key={l} className="border-t border-line"><td className={cx('py-1', b && 'font-semibold')}>{l}</td>{markets.map((m) => <td key={m} className={cx('py-1 text-right', b && 'font-bold')}>{f(m)}</td>)}</tr>)}</tbody></table></div>
      <span className="text-[11.5px] text-muted">Max par commande Facebook = bénéfice avant pub × taux de confirmation × taux de livraison du pays. C’est le chiffre à surveiller dans le Gestionnaire de publicités.</span>
    </div>
  )
}
