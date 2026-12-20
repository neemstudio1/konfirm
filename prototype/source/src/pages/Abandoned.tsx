import { useNavigate } from 'react-router-dom'
import { MessageCircle, ShoppingCart } from 'lucide-react'
import { useApp } from '../store'
import { CMAP, SMAP, STORES, buildEvents, nextFor, Order } from '../data/mock'
import { Button, Card, CardHead, CountryTag, Kpi, PageHeader, cx } from '../components/ui'

export default function Abandoned() {
  const { state, dispatch, toast } = useApp()
  const nav = useNavigate()
  const recovered = state.carts.filter((c) => c.converted).length
  const relaunch = (id: string) => { dispatch({ type: 'cart', id, patch: { done: true } }); toast('Template « relance_formulaire » envoyé') }
  const convert = (c: typeof state.carts[number]) => {
    const st = SMAP[c.store]; const p = STORES.find((s) => s.id === c.store)!.products.find((x) => x.name === c.product) || st.products[0]
    const id = `#${st.ini}-R${c.id.slice(1)}${Math.floor(Math.random() * 90 + 10)}`
    const o: Order = { id, name: c.name, phone: c.phone, area: CMAP[c.country].cities[0], country: c.country, store: c.store, product: p, qty: 1, amountXof: p.price, createdAt: Date.now(), status: 'contactee', relances: 0, risk: 25, intent: 'Récupéré depuis un formulaire abandonné', confidence: 0, next: nextFor('contactee'), creative: 'Formulaire abandonné', messages: [{ who: 'agent', at: Date.now(), text: `Bonjour ${c.name.split(' ')[0]}, vous n’avez pas terminé votre commande de ${c.product}. On la valide pour vous ?`, btns: ['Oui, commander', 'Non merci'] }], events: [], notes: [] }
    o.events = buildEvents(o)
    dispatch({ type: 'add', order: o }); dispatch({ type: 'cart', id: c.id, patch: { converted: true, done: true } }); toast(`Converti en commande ${id}`); nav(`/commandes/${encodeURIComponent(id)}`)
  }
  return (
    <>
      <PageHeader title="Formulaires abandonnés" sub="Visiteurs qui ont commencé le formulaire COD sans le valider. Capté dès que le numéro est saisi." />
      <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(200px,1fr))]">
        <Kpi label="Formulaires commencés · 7 j" value="612" />
        <Kpi label="Avec numéro saisi" value="214" />
        <Kpi label="Récupérés par l’agent" value={String(57 + recovered)} />
        <Kpi label="Taux de récupération" value={`${(((57 + recovered) / 214) * 100).toFixed(1).replace('.', ',')} %`} delta="+3,2 pts" />
      </div>
      <Card className="overflow-hidden">
        <div className="px-5 py-4"><CardHead title="À relancer" sub="Le template marketing « relance_formulaire » est envoyé une seule fois, 15 min après l’abandon." /></div>
        <div className="overflow-x-auto"><div className="min-w-[900px]">
          <div className="grid gap-3 border-y border-line bg-surface2 px-5 py-2.5" style={{ gridTemplateColumns: '1.2fr 1.3fr 1.5fr .7fr 1fr .9fr 2fr' }}>{['Visiteur', 'Téléphone', 'Produit', 'Pays', 'Étape atteinte', 'Il y a', 'Actions'].map((h) => <span key={h} className="th">{h}</span>)}</div>
          {state.carts.map((c) => (
            <div key={c.id} className={cx('grid items-center gap-3 border-b border-line px-5 py-3 text-[13px]', c.converted && 'opacity-60')} style={{ gridTemplateColumns: '1.2fr 1.3fr 1.5fr .7fr 1fr .9fr 2fr' }}>
              <b>{c.name}</b><span>{c.phone}</span><span>{c.product}<span className="block text-xs text-muted">{SMAP[c.store].name}</span></span><CountryTag c={c.country} /><span className="text-muted">{c.step}</span><span className="text-muted">{c.ago < 60 ? `${c.ago} min` : `${Math.round(c.ago / 60)} h`}</span>
              <span className="flex flex-wrap gap-2">
                {c.converted ? <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-300">Converti en commande</span> : <>
                  <Button size="sm" variant={c.done ? 'outline' : 'primary'} disabled={c.done} onClick={() => relaunch(c.id)}><MessageCircle size={13} />{c.done ? 'Relancé' : 'Relancer'}</Button>
                  <Button size="sm" onClick={() => convert(c)}><ShoppingCart size={13} />Convertir</Button></>}
              </span>
            </div>
          ))}
        </div></div>
      </Card>
    </>
  )
}
