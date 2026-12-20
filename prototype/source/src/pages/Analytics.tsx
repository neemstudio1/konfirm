import { useMemo, useState } from 'react'
import { Tag, TriangleAlert, UserX } from 'lucide-react'
import { useApp, useOrders } from '../store'
import { MOTIFS, Order, SMAP, STORES } from '../data/mock'
import { PageHeader, Seg, cx } from '../components/ui'
import { Panel, PriorityList, TH, TargetBar, nf } from '../components/viz'
import { CONFIRMED } from './Dashboard'

type G = { key: string; label: string; sub?: string; list: Order[] }

function stats(l: Order[]) {
  const n = l.length || 1
  const conf = l.filter((o) => CONFIRMED.includes(o.status)).length
  const livr = l.filter((o) => o.status === 'livree').length
  const fails: Record<string, number> = {}
  l.filter((o) => o.motif).forEach((o) => (fails[o.motif!] = (fails[o.motif!] || 0) + 1))
  const top = Object.entries(fails).sort((a, b) => b[1] - a[1])[0]
  const prix = (fails['prix'] || 0) / n * 100
  const fake = ((fails['pas_commande'] || 0) + (fails['numero_invalide'] || 0)) / n * 100
  return { n: l.length, confR: conf / n * 100, livrR: livr / n * 100, top: top ? `${MOTIFS[top[0]]} (${top[1]})` : '—', prix, fake }
}

export default function Analytics() {
  const orders = useOrders()
  const [by, setBy] = useState<'creative' | 'product' | 'store'>('creative')
  const groups: G[] = useMemo(() => {
    if (by === 'store') return STORES.map((s) => ({ key: s.id, label: s.name, list: orders.filter((o) => o.store === s.id) }))
    if (by === 'product') return STORES.flatMap((s) => s.products.map((p) => ({ key: p.sku, label: p.name, sub: s.name, list: orders.filter((o) => o.product.sku === p.sku) })))
    return STORES.flatMap((s) => s.creatives.map((c) => ({ key: c, label: c, sub: s.name, list: orders.filter((o) => o.creative === c && o.store === s.id) })))
  }, [orders, by])
  const rows = groups.map((g) => ({ ...g, s: stats(g.list) })).filter((g) => g.s.n > 0).sort((a, b) => b.s.n - a.s.n)
  const { state } = useApp()
  const goals = state.settings.goals
  const alerts = rows.filter((r) => r.s.prix > 8 || r.s.fake > 14)
  const COLS = 'minmax(200px,1.7fr) .5fr minmax(220px,1.5fr) minmax(220px,1.5fr) .8fr .8fr minmax(150px,1.2fr)'
  const pc = (v: number) => `${nf(v, 1)} %`
  return (
    <>
      <PageHeader title="Créas et produits" sub="Ce que la confirmation révèle sur tes créas et tes produits : c’est ici que le media buying récupère le signal" right={<Seg value={by} onChange={setBy} items={[['creative', 'Par créa'], ['product', 'Par produit'], ['store', 'Par boutique']]} />} />
      {alerts.length > 0 && (
        <Panel title="Signaux à transmettre au media buyer" sub={`${alerts.length} alertes`}>
          <PriorityList items={alerts.map((a) => a.s.prix > 8
            ? { icon: Tag, tone: 'warn' as const, title: `Prix contesté · ${a.label}`, sub: `${pc(a.s.prix)} d’annulations pour le prix : le prix de la pub est-il le même que celui de la page ?`, onClick: () => setBy(by) }
            : { icon: UserX, tone: 'neg' as const, title: `Faux clients · ${a.label}`, sub: `${pc(a.s.fake)} de faux numéros ou « pas commandé » : audience de mauvaise qualité ?`, onClick: () => setBy(by) })} />
        </Panel>
      )}
      <Panel title={by === 'creative' ? 'Qualité des commandes par créa' : by === 'product' ? 'Qualité des commandes par produit' : 'Qualité des commandes par boutique'} sub="la créa vient du paramètre UTM de la commande Shopify"
        foot="Trait vertical : objectif. Prix contesté au-dessus de 8 % et faux clients au-dessus de 14 % passent en rouge. Brancher Konfirm à Meta Ads permet de renvoyer les commandes confirmées comme conversion, pour que l’algorithme optimise sur les vrais clients.">
        <div className="-mx-2 overflow-x-auto"><div className="min-w-[1060px] px-2">
          <div className="grid items-center gap-4 border-b border-line pb-2.5" style={{ gridTemplateColumns: COLS }}>
            <TH>Nom</TH><TH right sort active>Cmd</TH><TH right>Confirmation / objectif</TH><TH right>Livraison / objectif</TH><TH right>Prix contesté</TH><TH right>Faux clients</TH><TH>Motif n° 1</TH>
          </div>
          {rows.map((r) => (
            <div key={r.key} className="grid items-center gap-4 border-b border-line py-2.5 text-[13px] last:border-0" style={{ gridTemplateColumns: COLS }}>
              <span className="flex flex-col"><b className="text-[13.5px]">{r.label}</b>{r.sub && <span className="text-[12px] text-muted">{r.sub}</span>}</span>
              <span className="tnum text-right font-semibold">{nf(r.s.n)}</span>
              <span className="flex justify-end"><TargetBar value={r.s.confR} target={goals.conf} scale={100} tolerance={5} fmt={pc} /></span>
              <span className="flex justify-end"><TargetBar value={r.s.livrR} target={goals.deliv} scale={100} tolerance={5} fmt={pc} /></span>
              <span className={cx('tnum flex items-center justify-end gap-1.5', r.s.prix > 8 && 'font-semibold text-neg')}>{r.s.prix > 8 && <TriangleAlert size={13} />}{pc(r.s.prix)}</span>
              <span className={cx('tnum flex items-center justify-end gap-1.5', r.s.fake > 14 && 'font-semibold text-neg')}>{r.s.fake > 14 && <TriangleAlert size={13} />}{pc(r.s.fake)}</span>
              <span className="truncate text-muted">{r.s.top}</span>
            </div>
          ))}
        </div></div>
      </Panel>
    </>
  )
}
