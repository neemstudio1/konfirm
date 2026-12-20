import { useEffect, useMemo, useState } from 'react'
import { Bot, FileUp, Sparkles, Wand2 } from 'lucide-react'
import { useApp } from '../store'
import { Order, STATUS, StatusKey, money } from '../data/mock'
import { Button, Modal, Select, StatusBadge, cx } from './ui'

// Ouvrir l'outil depuis n'importe où : window.dispatchEvent(new CustomEvent('konfirm:maj-statuts', { detail: 'texte collé' }))
export const openStatusImport = (text = '') => window.dispatchEvent(new CustomEvent('konfirm:maj-statuts', { detail: text }))

const KW: [RegExp, StatusKey][] = [
  [/\b(non[\s-]?livr|pas livr|refus|retour|rejet)/i, 'refusee'],
  [/\b(livr[ée]e?s?|delivered|remis|pay[ée]e?s?|encaiss)/i, 'livree'],
  [/\b(annul|cancel)/i, 'annulee'],
  [/\b(report|décal|decal|rappeler demain|plus tard)/i, 'reportee'],
  [/\b(injoign|pas de r[ée]ponse|ne r[ée]pond|messagerie|[ée]teint)/i, 'injoignable'],
  [/\b(en cours|en livraison|en route|sorti)/i, 'en_livraison'],
  [/\b(exp[ée]di|remis au livreur|envoy)/i, 'envoyee'],
  [/\b(confirm)/i, 'confirmee'],
]
const statusIn = (t: string): StatusKey | null => { for (const [re, s] of KW) if (re.test(t)) return s; return null }
const digits = (s: string) => s.replace(/\D/g, '')

type Prop = { o: Order; to: StatusKey; line: string; on: boolean; how: string }

// Lecture du message du livreur : numéros de commande, téléphones ou noms, et statut sur la ligne ou dans le titre de section
export function parseCourier(text: string, orders: Order[]): Prop[] {
  const out = new Map<string, Prop>()
  let section: StatusKey | null = null
  const byId = new Map(orders.map((o) => [o.id.replace('#', '').toUpperCase(), o]))
  const byPhone = orders.map((o) => ({ o, d: digits(o.phone).slice(-8) }))
  text.split(/\r?\n/).forEach((raw) => {
    const line = raw.trim(); if (!line) return
    const st = statusIn(line)
    const ids = [...line.toUpperCase().matchAll(/#?\s?([A-Z]{2,3})\s?-\s?(\d{3,6})/g)].map((m) => `${m[1]}-${m[2]}`)
    const phones = [...line.matchAll(/(\+?\d[\d\s.-]{7,}\d)/g)].map((m) => digits(m[1]).slice(-8)).filter((d) => d.length === 8)
    const hits: [Order, string][] = []
    ids.forEach((id) => { const o = byId.get(id); if (o) hits.push([o, 'numéro de commande']) })
    phones.forEach((p) => { const f = byPhone.find((x) => x.d === p); if (f && !hits.some(([o]) => o.id === f.o.id)) hits.push([f.o, 'téléphone']) })
    if (!hits.length) {
      const low = line.toLowerCase()
      const f = orders.find((o) => low.includes(o.name.toLowerCase()))
      if (f) hits.push([f, 'nom du client'])
    }
    if (!hits.length) { if (st && line.length < 40) section = st; return }
    const to = st ?? section
    if (!to) return
    hits.forEach(([o, how]) => out.set(o.id, { o, to, line, on: o.status !== to, how }))
  })
  return [...out.values()]
}

export function StatusImportHost() {
  const { state, dispatch, toast } = useApp()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [props, setProps] = useState<Prop[] | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { const h = (e: Event) => { setText((e as CustomEvent).detail || ''); setProps(null); setOpen(true) }; window.addEventListener('konfirm:maj-statuts', h); return () => window.removeEventListener('konfirm:maj-statuts', h) }, [])
  const pool = useMemo(() => state.orders.filter((o) => !o.test), [state.orders])
  const sample = () => { const ex = pool.filter((o) => ['envoyee', 'en_livraison', 'confirmee'].includes(o.status)).slice(0, 6)
    setText(`Point livraison d’aujourd’hui\n\nLIVRÉES\n${ex.slice(0, 3).map((o) => `${o.id} ${o.name} OK payé`).join('\n')}\n\nREFUSÉES / RETOUR\n${ex[3] ? `${ex[3].id} client a refusé à la porte` : ''}\n\nREPORTÉES\n${ex[4] ? `${ex[4].phone} demande demain` : ''}\n\n${ex[5] ? `${ex[5].name} : annulé, ne veut plus` : ''}`) }
  const analyse = async () => {
    setBusy(true)
    let res = parseCourier(text, pool)
    // Si l'IA est disponible, elle complète ce que la lecture automatique n'a pas compris
    try {
      const c = (window as any).claude; const fn = c?.use ? await c.use('sample') : null
      if (fn && text.length < 6000) {
        const cand = pool.filter((o) => !['livree', 'annulee', 'refusee'].includes(o.status)).slice(0, 250).map((o) => `${o.id}|${o.name}|${o.phone}|${o.product.name}`).join('\n')
        const r = await fn([{ role: 'user', content: `Voici un message d’un livreur ou d’une 3PL, puis la liste des commandes possibles (id|client|téléphone|produit). Réponds UNIQUEMENT par un tableau JSON [{"id":"#XX-1234","statut":"livree|refusee|annulee|reportee|injoignable|en_livraison|envoyee|confirmee"}] pour chaque commande que le message mentionne clairement. N’invente rien.\n\nMESSAGE :\n${text}\n\nCOMMANDES :\n${cand}` }], { cache: false, modelTier: 'default' })
        const arr = JSON.parse((r.text || '[]').match(/\[[\s\S]*\]/)?.[0] || '[]')
        arr.forEach((x: any) => { const o = pool.find((y) => y.id === x.id); if (o && STATUS[x.statut as StatusKey] && !res.some((p) => p.o.id === o.id)) res.push({ o, to: x.statut, line: 'compris par l’IA', on: o.status !== x.statut, how: 'IA' }) })
      }
    } catch { /* lecture automatique seule */ }
    setProps(res); setBusy(false)
  }
  const files = (f?: File) => { if (!f) return; const r = new FileReader(); r.onload = () => setText(String(r.result)); r.readAsText(f) }
  const chosen = (props ?? []).filter((p) => p.on)
  const apply = () => {
    const byTo = new Map<StatusKey, string[]>()
    chosen.forEach((p) => byTo.set(p.to, [...(byTo.get(p.to) ?? []), p.o.id]))
    byTo.forEach((ids, st) => dispatch({ type: 'status', ids, status: st, by: 'Agent IA · message du livreur', motif: st === 'refusee' ? 'refus_porte' : st === 'annulee' ? 'change_avis' : undefined } as any))
    const liv = chosen.filter((p) => p.to === 'livree')
    toast(`${chosen.length} commandes mises à jour${liv.length ? ` · ${liv.reduce((s, p) => s + p.o.amountXof, 0).toLocaleString('fr-FR')} F ajoutés au CA livré de la semaine` : ''}`)
    setOpen(false); setProps(null); setText('')
  }
  return (
    <Modal open={open} onClose={() => setOpen(false)} title="Mettre à jour les commandes avec l’agent IA" width="max-w-3xl"
      footer={props ? <><Button onClick={() => setProps(null)}>Modifier le texte</Button><Button variant="primary" disabled={!chosen.length} onClick={apply}><Wand2 size={15} />Appliquer {chosen.length} mise{chosen.length > 1 ? 's' : ''} à jour</Button></>
        : <><Button onClick={() => setOpen(false)}>Annuler</Button><Button variant="primary" disabled={!text.trim() || busy} onClick={analyse}><Sparkles size={15} />{busy ? 'Analyse…' : 'Analyser'}</Button></>}>
      {!props ? (
        <div className="flex flex-col gap-3 text-[13px]">
          <p className="text-muted">Colle le message WhatsApp, l’e-mail ou le fichier de ton livreur. L’agent retrouve chaque commande (numéro, téléphone ou nom du client) et propose le nouveau statut. Rien ne change avant que tu valides.</p>
          <textarea aria-label="Message du livreur" value={text} onChange={(e) => setText(e.target.value)} rows={11} placeholder={'Exemple :\nLIVRÉES\n#KO-1043 Awa Koné\n#VO-2210 payé\n\nREFUSÉES\n07 58 21 44 90 a refusé'} className="rounded-xl border border-line bg-surface p-3 font-mono text-[12.5px] outline-none focus:border-brand" />
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-line px-3 py-2 font-semibold hover:bg-surface2"><FileUp size={15} />Importer un fichier (.csv, .txt)<input type="file" accept=".csv,.txt,text/plain,text/csv" className="sr-only" onChange={(e) => files(e.target.files?.[0])} /></label>
            <button onClick={sample} className="text-[12.5px] font-semibold text-brandink hover:underline">Essayer avec un exemple</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2 text-[13px]">
          <p className="flex items-center gap-2 text-muted"><Bot size={15} />{props.length ? `${props.length} commandes reconnues. Décoche ce qui ne doit pas changer, ou corrige le statut.` : 'Aucune commande reconnue. Vérifie que le message contient des numéros de commande, des téléphones ou des noms.'}</p>
          <div className="max-h-[420px] overflow-y-auto rounded-xl border border-line">
            {props.map((p, i) => (
              <div key={p.o.id} className={cx('grid items-center gap-3 border-b border-line px-3 py-2 last:border-0', !p.on && 'opacity-50')} style={{ gridTemplateColumns: '24px 1.3fr .9fr 170px 1.3fr' }}>
                <input type="checkbox" aria-label={`Appliquer ${p.o.id}`} checked={p.on} onChange={(e) => setProps(props.map((x, k) => k === i ? { ...x, on: e.target.checked } : x))} />
                <span className="flex min-w-0 flex-col"><b>{p.o.id} · {p.o.name}</b><span className="truncate text-[11.5px] text-muted">{p.o.product.name} · {money(p.o)} · trouvé par {p.how}</span></span>
                <StatusBadge s={p.o.status} />
                <Select label={`Nouveau statut ${p.o.id}`} value={p.to} onChange={(v) => setProps(props.map((x, k) => k === i ? { ...x, to: v as StatusKey, on: true } : x))} options={(['livree', 'refusee', 'annulee', 'reportee', 'injoignable', 'en_livraison', 'envoyee', 'confirmee'] as StatusKey[]).map((s) => [s, STATUS[s].label])} />
                <span className="truncate font-mono text-[11px] text-muted" title={p.line}>« {p.line} »</span>
              </div>
            ))}
          </div>
          {chosen.some((p) => p.to === 'livree') && <p className="rounded-lg bg-pos/10 p-2.5 text-[12.5px] text-pos">Les commandes livrées comptent tout de suite dans le CA livré de la semaine, la carte produit et la baisse du stock.</p>}
        </div>
      )}
    </Modal>
  )
}
