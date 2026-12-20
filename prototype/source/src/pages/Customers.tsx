import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Ban, Search, ShieldCheck } from 'lucide-react'
import { useApp, useOrders } from '../store'
import { COUNTRIES } from '../data/mock'
import { Button, Card, CountryTag, PageHeader, Pill, Risk, Select, ago, cx, initials } from '../components/ui'

export default function Customers() {
  const orders = useOrders()
  const { state, dispatch, toast } = useApp()
  const [q, setQ] = useState('')
  const [seg, setSeg] = useState('all')
  const [country, setCountry] = useState('all')
  const customers = useMemo(() => {
    const m: Record<string, any> = {}
    orders.forEach((o) => {
      const c = (m[o.phone] ||= { phone: o.phone, name: o.name, country: o.country, orders: [], last: 0 })
      c.orders.push(o); c.last = Math.max(c.last, o.createdAt)
    })
    // Simule quelques clients récurrents
    return Object.values(m).map((c: any, i) => {
      const extra = i % 9 === 0 ? 2 : i % 5 === 0 ? 1 : 0
      const n = c.orders.length + extra
      const livr = c.orders.filter((o: any) => o.status === 'livree').length + extra
      const ref = c.orders.filter((o: any) => ['refusee', 'annulee'].includes(o.status) && ['pas_commande', 'refus_porte'].includes(o.motif)).length
      const risk = Math.min(95, Math.max(...c.orders.map((o: any) => o.risk)) + ref * 15)
      const tags: string[] = []
      if (livr >= 2) tags.push('Fidèle')
      if (ref >= 1) tags.push('À surveiller')
      if (state.blocked[c.phone]) tags.push('Bloqué')
      const spent = c.orders.filter((o: any) => o.status === 'livree').reduce((s: number, o: any) => s + o.amountXof, 0) + extra * 25000
      return { ...c, n, livr, ref, risk, tags, spent }
    }).sort((a, b) => b.last - a.last)
  }, [orders, state.blocked])
  const shown = customers.filter((c) => (country === 'all' || c.country === country) && (seg === 'all' || c.tags.includes(seg)) && (!q || `${c.name} ${c.phone}`.toLowerCase().includes(q.toLowerCase())))
  const COLS = '1.6fr 1.2fr .7fr .7fr .7fr 1fr 1fr 1.3fr 1fr'
  return (
    <>
      <PageHeader title="Clients" sub="Un client = un numéro de téléphone, toutes boutiques confondues. Le score sert à prioriser et à bloquer les faux clients." />
      <div className="flex flex-wrap items-center gap-2.5">
        <label className="flex h-10 min-w-[240px] items-center gap-2 rounded-[10px] border border-line bg-surface px-3 text-muted"><Search size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom ou numéro…" className="flex-1 bg-transparent text-[13px] text-ink outline-none" /></label>
        <Select label="Segment" value={seg} onChange={setSeg} options={[['all', 'Tous les clients'], ['Fidèle', 'Fidèles'], ['À surveiller', 'À surveiller'], ['Bloqué', 'Bloqués']]} />
        <Select label="Pays" value={country} onChange={setCountry} options={[['all', 'Tous les pays'], ...COUNTRIES.map((c) => [c.c, c.n] as [string, string])]} />
        <span className="text-[13px] text-muted">{shown.length} clients</span>
      </div>
      <Card className="overflow-hidden"><div className="overflow-x-auto"><div className="min-w-[1000px]">
        <div className="grid gap-3 border-b border-line bg-surface2 px-5 py-2.5" style={{ gridTemplateColumns: COLS }}>{['Client', 'Téléphone', 'Pays', 'Cmd', 'Livrées', 'Encaissé', 'Risque', 'Tags', ''].map((h) => <span key={h} className="th">{h}</span>)}</div>
        {shown.slice(0, 80).map((c) => (
          <div key={c.phone} className="grid items-center gap-3 border-b border-line px-5 py-2.5 text-[13px]" style={{ gridTemplateColumns: COLS }}>
            <span className="flex items-center gap-2.5"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-brandsoft text-[11px] font-bold text-brandink">{initials(c.name)}</span><span className="flex flex-col"><b>{c.name}</b><Link to={`/commandes/${encodeURIComponent(c.orders[0].id)}`} className="text-xs text-muted hover:text-brandink">Dernière : {c.orders[0].id} · {ago(c.last)}</Link></span></span>
            <span>{c.phone}</span><CountryTag c={c.country} /><span>{c.n}</span><span>{c.livr}</span><span>{Math.round(c.spent).toLocaleString('fr-FR')} F</span><Risk v={c.risk} />
            <span className="flex flex-wrap gap-1">{c.tags.map((t: string) => <Pill key={t} className={cx(t === 'Fidèle' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : t === 'Bloqué' ? 'bg-red-500/10 text-red-700 dark:text-red-300' : 'bg-amber-500/10 text-amber-700 dark:text-amber-300', 'px-2 py-0.5 text-[11px]')}>{t}</Pill>)}</span>
            {state.blocked[c.phone]
              ? <Button size="sm" onClick={() => { dispatch({ type: 'block', phone: c.phone, on: false }); toast('Client débloqué') }}><ShieldCheck size={13} />Débloquer</Button>
              : <Button size="sm" variant="danger" onClick={() => { dispatch({ type: 'block', phone: c.phone, on: true }); toast('Numéro bloqué : ses prochaines commandes iront en « À traiter »') }}><Ban size={13} />Bloquer</Button>}
          </div>
        ))}
      </div></div></Card>
    </>
  )
}
