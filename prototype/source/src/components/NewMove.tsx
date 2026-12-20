import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Info } from 'lucide-react'
import { NOW, useApp, useCat } from '../store'
import { CMAP, SMAP } from '../data/mock'
import { IN_CATS, MoveKind, NW, OUT_CATS, accFor, addAd, courierDue, weekStart, wDate, wFull } from '../data/lifecycle'
import { Button, Input, Modal, Seg, Select } from './ui'
import { nf } from './viz'

export type MovePreset = { dir: 'in' | 'out' | 'transfer'; cat?: string; market?: string; pid?: string }
const KIND: Record<string, MoveKind> = { 'Coût d’achat stock': 'achat', 'Coût de transit': 'expedition', 'Coût de livraison': 'livraison', 'Pub evergreen': 'pub', 'Pub testing': 'pub_test', 'Reversement livreurs': 'cod' }
const Note = ({ children }: { children: React.ReactNode }) => <p className="flex gap-2 rounded-lg bg-info/10 p-2.5 text-[12.5px] text-ink"><Info size={15} className="mt-px shrink-0 text-info" /><span>{children}</span></p>
const Field = ({ l, children }: { l: string; children: React.ReactNode }) => <label className="flex flex-col gap-1.5">{l}{children}</label>

// Toute entrée ou sortie d'argent passe par un pays : elle touche le compte (Mobile Money ou banque) de ce pays.
export function NewMove({ dir, cat: cat0, market: m0, pid: pid0, onClose }: MovePreset & { onClose: () => void }) {
  const { cat, ix, set } = useCat()
  const { toast } = useApp()
  const markets = useMemo(() => [...new Set(cat.accounts.map((a) => a.market))].sort((a, b) => CMAP[b].weight - CMAP[a].weight), [cat.accounts])
  const [t, setT] = useState<'in' | 'out' | 'transfer'>(dir)
  const [c, setC] = useState(cat0 ?? (dir === 'in' ? 'Reversement livreurs' : 'Pub evergreen'))
  const [custom, setCustom] = useState('')
  const [m, setM0] = useState(m0 ?? markets[0])
  const [acc, setAcc] = useState(accFor(cat, m0 ?? markets[0], dir === 'in' ? 'cod' : 'pay').id)
  const [to, setTo] = useState(cat.accounts.find((a) => a.id !== acc)?.id ?? acc)
  const [pid, setPid] = useState(pid0 ?? '')
  const [store, setStore] = useState('')
  const [wi, setWi] = useState(NW - 2)
  const [testId, setTestId] = useState('')
  const [amount, setAmount] = useState('')
  const [fees, setFees] = useState('')
  const [label, setLabel] = useState('')
  const [date, setDate] = useState(new Date(NOW).toISOString().slice(0, 10))
  const setM = (x: string) => { setM0(x); setAcc(accFor(cat, x, t === 'in' ? 'cod' : 'pay').id); setPid(''); setStore(''); setTestId('') }
  const cc = c === '__autre' ? (custom.trim() || 'Coût divers') : c
  const accOpts = [...cat.accounts.filter((a) => a.market === m && !a.closed).map((a) => [a.id, `${a.name}`] as [string, string]),
    ...cat.accounts.filter((a) => a.market !== m && a.kind === 'banque' && !a.closed).map((a) => [a.id, `${a.name} (payé depuis ${CMAP[a.market].n})`] as [string, string])]
  const allAcc = cat.accounts.filter((a) => !a.closed).map((a) => [a.id, `${a.name} · ${CMAP[a.market].n}`] as [string, string])
  const accM = (id: string) => cat.accounts.find((a) => a.id === id)?.market ?? ''
  // Produits et fiches vendus dans ce pays
  const lsM = cat.listings.filter((l) => l.market === m && l.status !== 'test')
  const prodsM = [...new Set(lsM.map((l) => l.productId))].map((x) => ix.pmap[x]).filter(Boolean)
  const storesP = lsM.filter((l) => l.productId === pid).map((l) => l.store)
  const lid = lsM.find((l) => l.productId === pid && l.store === (store || storesP[0]))?.id
  const testsM = cat.tests.filter((x) => x.market === m)
  const due = courierDue(cat, NOW, m)[m]
  const feeRate = due && due.gross ? due.fees / due.gross : 0
  const n = +amount || 0
  const at = (() => { const d = new Date(date); const now = new Date(); d.setHours(now.getHours(), now.getMinutes()); return Math.min(NOW, d.getTime()) })()
  const isPub = t === 'out' && c === 'Pub evergreen', isTest = t === 'out' && c === 'Pub testing', isPay = t === 'in' && c === 'Reversement livreurs'
  const ok = n > 0 && (!isPub || !!lid) && (!isTest || !!testId) && (t !== 'transfer' || acc !== to)
  const nm = (x: string) => cat.accounts.find((a) => a.id === x)!.name

  const go = () => {
    const id = `MM${Date.now()}`
    if (t === 'transfer') {
      set((s) => ({ ...s, moves: [{ id: id + 'a', account: acc, at, amount: -n, kind: 'virement', label: label || `Virement vers ${nm(to)}`, manual: true }, { id: id + 'b', account: to, at, amount: n, kind: 'virement', label: label || `Virement depuis ${nm(acc)}`, manual: true }, ...s.moves] }))
      toast(`Virement ${nf(n)} F · ${nm(acc)} → ${nm(to)}`)
    } else if (isPub) {
      set((s) => addAd(s, lid!, ix.W[wi], n, acc))
      toast(`Pub ${wFull(ix.W[wi])} · ${ix.pmap[pid].name} · ${SMAP[store || storesP[0]].name} · ${CMAP[m].n} : +${nf(n)} F`)
    } else if (isTest) {
      const tt = cat.tests.find((x) => x.id === testId)!, p = ix.pmap[tt.productId]
      set((s) => { const ex = s.moves.find((x) => x.id === `pt-${tt.id}`); const sp = (tt.spent ?? 0) + n
        return { ...s, tests: s.tests.map((x) => x.id === tt.id ? { ...x, spent: sp, updatedAt: NOW } : x),
          moves: [{ id: `pt-${tt.id}`, account: acc, at: ex?.at ?? at, amount: -sp, kind: 'pub_test' as MoveKind, label: `Pub testing · ${p.name} · ${tt.market}`, ref: tt.id, productId: p.id }, ...s.moves.filter((x) => x.id !== `pt-${tt.id}`)] } })
      toast(`Pub testing · ${p.name} · ${CMAP[m].n} : +${nf(n)} F`)
    } else if (isPay) {
      const f = +fees || 0
      set((s) => ({ ...s, moves: [{ id: id + 'r', account: acc, at, amount: n + f, kind: 'cod', label: label || `Reversement des livreurs · ${CMAP[m].n}`, manual: true },
        ...(f ? [{ id: id + 'f', account: acc, at, amount: -f, kind: 'livraison' as MoveKind, label: `Frais retenus par le livreur · ${CMAP[m].n}`, manual: true }] : []), ...s.moves] }))
      toast(`Reversement ${CMAP[m].n} : +${nf(n)} F sur ${nm(acc)}`)
    } else {
      set((s) => ({ ...s, moves: [{ id, account: acc, at, amount: t === 'in' ? n : -n, kind: t === 'in' ? 'apport' : KIND[cc] ?? 'autre', cat: cc, label: label || cc, manual: true, productId: pid || undefined }, ...s.moves] }))
      toast(`${t === 'in' ? '+' : '−'}${nf(n)} F · ${cc} · ${nm(acc)}`)
    }
    onClose()
  }

  const cats = t === 'in' ? IN_CATS : [...new Set([...OUT_CATS, ...cat.moves.filter((x) => x.manual && x.amount < 0 && x.cat).map((x) => x.cat!)])]
  return (
    <Modal open onClose={onClose} width="max-w-2xl" title={t === 'in' ? 'Entrée d’argent' : t === 'out' ? 'Sortie d’argent' : 'Virement entre comptes'} footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" disabled={!ok} onClick={go}>Enregistrer</Button></>}>
      <div className="flex flex-col gap-3.5 text-[13px]">
        <Seg value={t} onChange={(v: any) => { setT(v); setC(v === 'in' ? 'Reversement livreurs' : 'Pub evergreen'); setAcc(accFor(cat, m, v === 'in' ? 'cod' : 'pay').id) }} items={[['out', 'Sortie'], ['in', 'Entrée'], ['transfer', 'Virement']]} />
        {t === 'transfer' ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field l="Depuis"><Select label="Depuis" value={acc} onChange={setAcc} options={allAcc} /></Field>
              <Field l="Vers"><Select label="Vers" value={to} onChange={setTo} options={allAcc} /></Field>
              <Field l="Montant (FCFA)"><Input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} /></Field>
              <Field l="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            </div>
            {accM(acc) !== accM(to) ? <Note>Virement entre deux pays : la trésorerie de {CMAP[accM(acc)].n} baisse de {nf(n)} F et celle de {CMAP[accM(to)].n} monte d’autant. Ce n’est ni une dépense ni une recette : le chiffre d’affaires et le bénéfice ne bougent pas.</Note>
              : <Note>Virement dans le même pays : le total du pays ne bouge pas, seul le compte change.</Note>}
          </>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field l="Catégorie"><Select label="Catégorie" value={c} onChange={(v) => { setC(v); setPid(''); setTestId('') }} options={[...cats.map((x) => [x, x] as [string, string]), ['__autre', 'Nouvelle catégorie…']]} /></Field>
              {c === '__autre' ? <Field l="Nom de la catégorie"><Input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="ex. Salaires, Douane…" /></Field>
                : <Field l="Pays"><Select label="Pays" value={m} onChange={setM} options={markets.map((x) => [x, CMAP[x].n] as [string, string])} /></Field>}
              {c === '__autre' && <Field l="Pays"><Select label="Pays" value={m} onChange={setM} options={markets.map((x) => [x, CMAP[x].n] as [string, string])} /></Field>}
              <Field l={t === 'in' ? 'Compte qui reçoit' : 'Compte qui paie'}><Select label="Compte" value={acc} onChange={setAcc} options={accOpts} /></Field>
            </div>

            {isPub && (
              <div className="grid gap-3 sm:grid-cols-3">
                <Field l="Produit"><Select label="Produit" value={pid} onChange={(v) => { setPid(v); setStore('') }} options={[['', 'Choisir…'], ...prodsM.map((p) => [p.id, p.name] as [string, string])]} /></Field>
                <Field l="Boutique"><Select label="Boutique" value={store || storesP[0] || ''} onChange={setStore} options={storesP.length ? storesP.map((x) => [x, SMAP[x].name] as [string, string]) : [['', '—']]} /></Field>
                <Field l="Semaine"><Select label="Semaine" value={String(wi)} onChange={(v) => setWi(+v)} options={ix.W.map((w, i) => [String(i), `${wFull(w)} · ${wDate(w)}`] as [string, string]).reverse()} /></Field>
              </div>
            )}
            {isPub && <Note>Ajoutée à la <b>pub de la semaine {wFull(ix.W[wi])}</b> de cette fiche produit × boutique × pays. Elle sort du compte choisi (trésorerie de {CMAP[accM(acc)]?.n}) et compte dans la carte produit (CPA, bénéfice). Si une dépense est déjà saisie pour cette semaine, elles s’additionnent. Tu peux aussi tout saisir d’un coup dans <Link to="/saisie" onClick={onClose} className="font-semibold text-brandink underline">Saisie de la semaine</Link>.</Note>}

            {isTest && <Field l="Test concerné"><Select label="Test" value={testId} onChange={setTestId} options={[['', testsM.length ? 'Choisir…' : 'Aucun test dans ce pays'], ...testsM.map((x) => [x.id, `${ix.pmap[x.productId]?.name} · ${SMAP[x.store].name} · déjà ${nf(x.spent ?? 0)} F`] as [string, string])]} /></Field>}
            {isTest && <Note>S’ajoute à la pub dépensée de ce test : le coût par réservation du test se met à jour, et la sortie compte dans la trésorerie du compte choisi.</Note>}

            {isPay && due && <div className="grid gap-2 rounded-xl bg-surface2 p-3 sm:grid-cols-3">
              <span className="flex flex-col"><span className="text-[11.5px] text-muted">Les livreurs de {CMAP[m].n} te doivent</span><b className="tnum text-[18px]">{nf(Math.max(0, due.due))} F</b></span>
              <span className="flex flex-col"><span className="text-[11.5px] text-muted">Dernier reversement</span><b className="tnum">{due.lastAt ? `${nf(due.last)} F · ${new Date(due.lastAt).toLocaleDateString('fr-FR')}` : 'aucun'}</b></span>
              <span className="flex items-end"><Button size="sm" onClick={() => { const net = Math.max(0, due.due); setAmount(String(net)); setFees(String(Math.round(net * feeRate / Math.max(0.01, 1 - feeRate)))) }}>Tout reverser</Button></span>
            </div>}

            {!isPub && !isTest && t === 'out' && c !== '__autre' && <Field l="Produit concerné (optionnel)"><Select label="Produit" value={pid} onChange={setPid} options={[['', 'Aucun (frais généraux du pays)'], ...prodsM.map((p) => [p.id, p.name] as [string, string])]} /></Field>}

            <div className="grid gap-3 sm:grid-cols-2">
              <Field l={isPay ? 'Montant reçu sur le compte (FCFA)' : 'Montant (FCFA)'}><Input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} /></Field>
              {isPay ? <Field l="Frais retenus par le livreur (FCFA)"><Input inputMode="numeric" value={fees} onChange={(e) => setFees(e.target.value.replace(/\D/g, ''))} placeholder="livraison, retours, commission" /></Field>
                : !isPub && <Field l="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>}
              {isPay && <Field l="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>}
              {!isPub && !isTest && <Field l="Libellé"><Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={t === 'in' ? 'ex. Reversement Yango du 3 déc.' : 'ex. Salaire closeuse, frais douane…'} /></Field>}
            </div>
            {!isPub && <span className="text-[12px] text-muted">Compte dans la semaine {wFull(weekStart(at))} ({wDate(weekStart(at))}).</span>}

            {isPay && <Note>Le livreur a encaissé {nf(n + (+fees || 0))} F chez les clients, il a gardé {nf(+fees || 0)} F de frais et t’a envoyé {nf(n)} F. Sur le compte : +{nf(n)} F. Dans Finances : « Reversement livreurs » +{nf(n + (+fees || 0))} F et « Coût de livraison » −{nf(+fees || 0)} F. « Chez les livreurs » baisse d’autant. Le chiffre d’affaires, lui, a déjà compté au moment où les commandes sont passées « livrées ».</Note>}
            {t === 'out' && c === 'Coût d’achat stock' && <Note>D’habitude, l’achat sort tout seul quand tu crées l’expédition (le montant est débité du compte choisi à ce moment-là). Saisis-le ici seulement pour un achat fait hors de l’outil, sinon il compterait deux fois. <Link to="/expeditions" onClick={onClose} className="inline-flex items-center gap-1 font-semibold text-brandink underline">Créer une expédition<ArrowRight size={12} /></Link></Note>}
            {t === 'out' && c === 'Coût de transit' && <Note>D’habitude, le transit sort tout seul à la réception de l’expédition (poids réel × tarif du transitaire). Saisis-le ici seulement s’il n’est pas passé par une réception.</Note>}
            {t === 'out' && c === 'Coût de livraison' && <Note>D’habitude, le livreur garde ses frais sur l’argent encaissé (voir « Reversement livreurs »). Si tu le paies à part, saisis-le ici : ce qu’il te doit augmente d’autant.</Note>}
          </>
        )}
      </div>
    </Modal>
  )
}
