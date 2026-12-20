import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, CircleDashed, FileSpreadsheet, Landmark, MessageCircle, Plus, ShoppingBag, Smartphone, Truck, Wallet, Megaphone } from 'lucide-react'
import { NOW, useApp, useCat } from '../store'
import { CMAP } from '../data/mock'
import { balance } from '../data/lifecycle'
import { Button, Input, Modal, PageHeader, Select, Seg, cx } from '../components/ui'
import { C, HeroKpis, Legend, Panel, Spark, compact, nf } from '../components/viz'

// ------------------------------------------------------------------ Comptes financiers
export function Accounts() {
  const { cat, ix, set } = useCat()
  const { toast, filters } = useApp()
  const [add, setAdd] = useState(false)
  const markets = [...new Set(cat.accounts.map((a) => a.market))].filter((m) => !filters.markets.length || filters.markets.includes(m))
  const bal = (id: string, t = NOW) => balance(cat, id, t)
  const ends = ix.W.slice(-8).map((w, i, arr) => (i < arr.length - 1 ? arr[i + 1] : NOW + 1) - 1)
  const rows = markets.map((m) => { const accs = cat.accounts.filter((a) => a.market === m)
    const mob = accs.filter((a) => a.kind === 'mobile').reduce((s, a) => s + bal(a.id), 0), bank = accs.filter((a) => a.kind === 'banque').reduce((s, a) => s + bal(a.id), 0)
    return { m, accs, mob, bank, tot: mob + bank, hist: ends.map((t) => accs.reduce((s, a) => s + bal(a.id, t), 0)) } }).sort((a, b) => b.tot - a.tot)
  const T = rows.reduce((s, r) => ({ mob: s.mob + r.mob, bank: s.bank + r.bank }), { mob: 0, bank: 0 })
  const max = Math.max(1, ...rows.map((r) => r.tot))
  const neg = cat.accounts.filter((a) => bal(a.id) < 0)
  const setDef = (id: string, k: 'pay' | 'cod') => { const m = cat.accounts.find((a) => a.id === id)!.market
    set((c) => ({ ...c, accounts: c.accounts.map((a) => a.market === m ? { ...a, def: { ...a.def, [k]: a.id === id } } : a) })); toast(k === 'pay' ? 'Compte par défaut pour payer (pub, stock, frais)' : 'Compte par défaut pour recevoir les reversements') }
  const flag = (m: string) => String.fromCodePoint(...[...m.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))
  return (
    <>
      <PageHeader title="Comptes" sub="Où est la trésorerie, pays par pays et compte par compte. Chaque entrée ou sortie touche l’un de ces comptes. « Paie » : compte utilisé par défaut pour la pub, le stock et les frais. « Reçoit » : compte où arrivent les reversements des agences."
        right={<Button variant="primary" onClick={() => setAdd(true)}><Plus size={15} />Ajouter un compte</Button>} />
      <HeroKpis items={[
        { label: 'Trésorerie disponible', v: compact(T.mob + T.bank), u: 'FCFA', sub: `${rows.length} pays · ${rows.reduce((s, r) => s + r.accs.length, 0)} comptes` },
        { label: 'Mobile Money', v: compact(T.mob), u: 'FCFA', sub: `${nf(((T.mob) / Math.max(1, T.mob + T.bank)) * 100, 0)} % de la trésorerie` },
        { label: 'Banques', v: compact(T.bank), u: 'FCFA', sub: `${nf(((T.bank) / Math.max(1, T.mob + T.bank)) * 100, 0)} % de la trésorerie` },
        { label: 'Comptes à découvert', v: String(neg.length), sub: neg.length ? neg.map((a) => a.name).join(', ') : 'aucun' },
      ]} />
      <Panel title="Où dort la trésorerie" sub="par pays · Mobile Money et banques" right={<Legend items={[{ label: 'Mobile Money', color: C.c2, kind: 'square' }, { label: 'Banque', color: C.c1, kind: 'square' }]} />}>
        <div className="grid gap-x-8 gap-y-2 lg:grid-cols-2">
          {rows.map((r) => (
            <div key={r.m} className="grid grid-cols-[150px_1fr_90px] items-center gap-3 text-[13px]">
              <span className="flex items-center gap-2 truncate"><span className="text-[17px] leading-none">{flag(r.m)}</span>{CMAP[r.m].n}</span>
              <span className="flex h-3 overflow-hidden rounded-full bg-surface2"><span style={{ width: `${(Math.max(0, r.mob) / max) * 100}%`, background: C.c2 }} /><span style={{ width: `${(Math.max(0, r.bank) / max) * 100}%`, background: C.c1 }} /></span>
              <b className={cx('tnum text-right', r.tot < 0 && 'text-neg')}>{compact(r.tot)}</b>
            </div>
          ))}
        </div>
      </Panel>
      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {rows.map((r) => (
          <div key={r.m} className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-center gap-3"><span className="text-[26px] leading-none">{flag(r.m)}</span><span className="flex flex-1 flex-col"><b className="text-[15px]">{CMAP[r.m].n}</b><span className="text-[12px] text-muted">{r.accs.length} compte{r.accs.length > 1 ? 's' : ''}</span></span>
              <span className="flex flex-col items-end"><b className={cx('tnum text-[20px] leading-tight', r.tot < 0 && 'text-neg')}>{compact(r.tot)} F</b><Spark data={r.hist} w={90} h={22} /></span></div>
            <div className="flex flex-col gap-2">
              {r.accs.map((a) => { const b = bal(a.id); const I = a.kind === 'mobile' ? Smartphone : Landmark
                const pay = r.accs.find((x) => x.def?.pay)?.id ?? (r.accs.find((x) => x.kind === 'banque') ?? r.accs[0]).id, cod = r.accs.find((x) => x.def?.cod)?.id ?? r.accs[0].id
                return (
                  <div key={a.id} className={cx('flex items-center gap-3 rounded-xl bg-surface2/60 px-3 py-2.5', a.closed && 'opacity-50')}>
                    <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', a.kind === 'mobile' ? 'bg-c2/15 text-c2' : 'bg-c1/15 text-c1')}><I size={16} /></span>
                    <span className="flex min-w-0 flex-1 flex-col"><b className="truncate text-[13px]">{a.name}</b>
                      <span className="flex flex-wrap gap-1 pt-0.5">
                        <button onClick={() => setDef(a.id, 'pay')} className={cx('rounded-full px-1.5 py-px text-[10.5px] font-semibold', pay === a.id ? 'bg-c1 text-white' : 'bg-surface text-muted hover:text-ink')}>{pay === a.id ? '✓ Paie' : 'Paie ?'}</button>
                        <button onClick={() => setDef(a.id, 'cod')} className={cx('rounded-full px-1.5 py-px text-[10.5px] font-semibold', cod === a.id ? 'bg-c2 text-white' : 'bg-surface text-muted hover:text-ink')}>{cod === a.id ? '✓ Reçoit' : 'Reçoit ?'}</button>
                      </span></span>
                    <span className="flex flex-col items-end"><b className={cx('tnum text-[15px]', b < 0 && 'text-neg')}>{nf(b)}</b>
                      <span className="flex gap-2 text-[11px]"><Link to={`/finances/mouvements?account=${a.id}`} className="font-semibold text-brandink hover:underline">Mouvements</Link><button onClick={() => { set((c) => ({ ...c, accounts: c.accounts.map((x) => x.id === a.id ? { ...x, closed: !x.closed } : x) })); toast(a.closed ? 'Compte réactivé' : 'Compte fermé') }} className="text-muted hover:text-ink">{a.closed ? 'Réactiver' : 'Fermer'}</button></span></span>
                  </div>
                ) })}
            </div>
          </div>
        ))}
      </div>
      {add && <NewAccount onClose={() => setAdd(false)} markets={Object.keys(CMAP)} />}
    </>
  )
}
function NewAccount({ onClose, markets }: { onClose: () => void; markets: string[] }) {
  const { set } = useCat()
  const { toast } = useApp()
  const [m, setM] = useState('CI'), [kind, setKind] = useState<'mobile' | 'banque'>('mobile'), [name, setName] = useState(''), [open, setOpen] = useState('')
  const go = () => { set((c) => ({ ...c, accounts: [...c.accounts, { id: `${m}-${Date.now()}`, market: m, kind, name: name || (kind === 'mobile' ? `Mobile Money ${CMAP[m].n}` : `Banque ${CMAP[m].n}`), opening: +open || 0 }] })); toast('Compte ajouté'); onClose() }
  return (
    <Modal open onClose={onClose} title="Ajouter un compte" footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" onClick={go}>Ajouter</Button></>}>
      <div className="grid gap-3 text-[13px] sm:grid-cols-2">
        <label className="flex flex-col gap-1.5">Pays<Select label="Pays" value={m} onChange={setM} options={markets.sort((a, b) => CMAP[b].weight - CMAP[a].weight).map((x) => [x, CMAP[x].n])} /></label>
        <label className="flex flex-col gap-1.5">Type<Seg value={kind} onChange={setKind} items={[['mobile', 'Mobile Money'], ['banque', 'Banque']]} /></label>
        <label className="flex flex-col gap-1.5">Nom<Input value={name} onChange={(e) => setName(e.target.value)} placeholder="ex. Wave CI pro" /></label>
        <label className="flex flex-col gap-1.5">Solde aujourd’hui (FCFA)<Input inputMode="numeric" value={open} onChange={(e) => setOpen(e.target.value.replace(/\D/g, ''))} /></label>
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ Intégrations
export function Integrations() {
  const items: { i: any; t: string; s: 'on' | 'manual' | 'soon'; d: string; to?: string; cta?: string }[] = [
    { i: ShoppingBag, t: 'Shopify', s: 'on', d: 'Les commandes arrivent par webhook (une adresse par boutique), puis par l’app Konfirm COD. Le produit est reconnu par son ID Shopify.', to: '/boutiques', cta: 'Boutiques et webhooks' },
    { i: MessageCircle, t: 'WhatsApp', s: 'on', d: 'Un numéro par boutique et par pays, par QR code puis par l’API officielle de Meta. L’agent IA confirme, relance et répond.', to: '/whatsapp', cta: 'Numéros WhatsApp' },
    { i: Megaphone, t: 'Facebook Ads (Meta)', s: 'manual', d: 'Pas de connexion, volontairement : trop compliqué à gérer avec plusieurs comptes publicitaires et plusieurs pays. Chaque semaine, une personne recopie la dépense par produit × boutique × pays (5 à 10 minutes).', to: '/saisie', cta: 'Saisie de la semaine' },
    { i: Truck, t: 'Livreurs et 3PL', s: 'manual', d: 'Le livreur marque ses colis dans son espace, ou tu colles son message / son fichier : l’agent IA met les statuts à jour. Les reversements se saisissent pays par pays.', to: '/saisie/reversements', cta: 'Reversements' },
    { i: Wallet, t: 'Mobile Money et banques', s: 'manual', d: 'Pas de lecture automatique des relevés : chaque mouvement passe par une action dans l’outil (saisie, expédition, reversement) ou par une entrée / sortie.', to: '/comptes', cta: 'Comptes financiers' },
    { i: FileSpreadsheet, t: 'Import de l’export Facebook (CSV)', s: 'soon', d: 'Piste : déposer l’export CSV du Gestionnaire de publicités ; Konfirm reconnaît le produit et le pays dans le nom de la campagne et remplit la pub de la semaine. À valider avec une convention de nommage des campagnes.' },
  ]
  const S = { on: ['Connecté', 'bg-pos/10 text-pos', CheckCircle2], manual: ['Saisie manuelle', 'bg-gold/20 text-goldink dark:text-gold', CircleDashed], soon: ['Piste', 'bg-surface2 text-muted', CircleDashed] } as const
  return (
    <>
      <PageHeader title="Intégrations" sub="Ce qui arrive tout seul dans Konfirm, et ce qui se saisit à la main. Rien ne vient de Facebook : la pub se saisit chaque semaine." />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {items.map((x) => { const [l, cls, I] = S[x.s]
          return (
            <div key={x.t} className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
              <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface2"><x.i size={19} /></span><b className="text-[15px]">{x.t}</b><span className={cx('ml-auto inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-semibold', cls)}><I size={12} />{l}</span></div>
              <p className="text-[13px] text-muted">{x.d}</p>
              {x.to && <Link to={x.to} className="mt-auto text-[12.5px] font-semibold text-brandink hover:underline">{x.cta} →</Link>}
            </div>
          ) })}
      </div>
    </>
  )
}
