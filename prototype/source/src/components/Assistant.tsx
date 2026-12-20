import React, { useEffect, useRef, useState } from 'react'
import { Maximize2, Minimize2, Send, Sparkles, Square, X, RotateCcw } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { Kolis } from './kolis'
import { fcfa, useBrief } from './brief'
import { TEAM } from '../data/mock'
import { useApp, useOrders, usePrevOrders } from '../store'
import { STORES, CMAP } from '../data/mock'
import { buckets, creatives, localAnswer, marketDetail, series, snapshot } from '../lib/analytics'
import { cx } from './ui'
import { openStatusImport } from './StatusImport'

type Msg = { role: 'user' | 'assistant'; content: string; mode?: 'ia' | 'local'; pending?: boolean }

const SUGGESTIONS = [
  'Mets à jour mes commandes avec le message de mon livreur',
  'Résume-moi la période en 5 lignes',
  'Quel marché va le moins bien, et pourquoi ?',
  'Comment améliorer mon taux de livraison ?',
  'Quelles créas posent problème ?',
]
// questions proposées selon l'écran où l'on est
const BY_PAGE: [RegExp, string, string[]][] = [
  [/^\/journee\/tableau/, 'Tableau des actions', ['Par quoi je commence aujourd’hui ?', 'Comment répartir les actions dans l’équipe ?', 'Qu’est-ce qui attend depuis trop longtemps ?']],
  [/^\/journee/, 'Ta journée', ['Par quoi je commence aujourd’hui ?', 'Comment renforcer mon maillon faible ?', 'Résume-moi la période en 5 lignes']],
  [/^\/statistiques/, 'Statistiques des commandes', ['Quels jours mettre plus de budget ?', 'Comment préparer le pic de ma niche ?', 'C’est quoi une valeur sûre ?']],
  [/^\/(tests|produits|matrice)/, 'Produits', ['Comment trouver un produit gagnant ?', 'Quel CPA max pour un produit à 15 000 F ?', 'Quand arrêter un test ?']],
  [/^\/(pub)/, 'Publicité', ['Quelles créas posent problème ?', 'Quel CPA max pour un produit à 15 000 F ?', 'Comment faire une bonne créa COD ?']],
  [/^\/(finances|comptes|saisie)/, 'Finances', ['Résume-moi la période en 5 lignes', 'Pourquoi mon bénéfice baisse ?', 'Comment récupérer l’argent des agences plus vite ?']],
]
const GENERAL = ['Comment trouver un produit gagnant ?', 'Comment améliorer mon taux de livraison ?']
// réponses de coach quand l'IA n'est pas disponible (prototype)
const COACH: [RegExp, string][] = [
  [/produit gagnant|trouver un produit/i, '**Un produit gagnant COD, c’est trois choses :**\n- un problème visible en 3 secondes dans une vidéo (le « waouh » avant/après) ;\n- une marge qui laisse de la place à la pub : vise un prix de vente d’au moins **3 fois** le coût rendu chez toi ;\n- un produit qu’on ne trouve pas au marché du coin.\n\n**Ma méthode :** teste 2 jours par marché avec un petit budget, regarde le coût par commande confirmée face à ton CPA max, et ne garde que ce qui passe. Lance au moins **2 tests par semaine** : le volume de tests fait les gagnants.'],
  [/cpa max/i, '**Le CPA max, c’est le plus que tu peux payer en pub pour une commande livrée sans perdre d’argent.**\n- Exemple à **15 000 F** : achat et transit 4 500 F, livraison et commission 2 500 F, retours ≈ 800 F. Il reste ≈ **7 200 F** : c’est ton CPA max par commande livrée.\n- Avec 60 % de commandes livrées, ça fait ≈ **4 300 F** par commande reçue sur Facebook.\n\nKonfirm le calcule pour chaque produit et chaque pays dans Tests produits.'],
  [/arrêter un test/i, '**Règle simple :** au bout de 2 jours, si le coût par réservation dépasse ton maximum dans tous les pays, tu coupes. Si un pays passe et les autres non, garde ce pays seulement. Un test « presque bon » se prolonge 1 jour avec une nouvelle créa, pas plus.'],
  [/bonne créa|créa cod/i, '**Une créa COD qui marche :**\n- les 3 premières secondes montrent le problème ou le résultat ;\n- une vraie personne, un vrai décor, en français local ;\n- le prix et « paiement à la livraison » écrits à l’écran ;\n- un appel clair : « Commande maintenant, tu paies à la réception ».\nPrévois **2 nouvelles créas par semaine** par produit qui tourne.'],
  [/valeur sûre/i, '**Une valeur sûre**, c’est un produit rentable qui tient son rythme habituel au moins 7 semaines sur 8, sans baisse récente. Ce sont eux qui méritent le stock et le budget en premier. Tu les vois avec le badge vert dans Statistiques des commandes.'],
  [/pic de ma niche|préparer le pic/i, '**Pour préparer un pic de niche :**\n- regarde dans Statistiques des commandes le mois fort de ta niche ;\n- commande le stock **avant** (délai du transitaire + 2 semaines) ;\n- prépare 3 créas d’avance et monte le budget progressivement 2 semaines avant le pic.'],
  [/agences plus vite|argent des agences/i, '**Pour récupérer ton argent plus vite :**\n- fixe un jour de reversement par semaine avec chaque agence ;\n- saisis chaque reversement dès qu’il arrive : Konfirm signale les retards de plus de 2 semaines ;\n- si une agence traîne, envoie-lui moins de colis jusqu’à ce qu’elle soit à jour.'],
  [/répartir les actions|équipe/i, '**Pour répartir les actions :** chaque carte a déjà un responsable (pub pour le media buyer, stock pour la logistique, commandes pour les closeuses). Le matin, chacun glisse ses cartes dans « En cours », **3 au maximum**. Ce qui n’est pas commencé à midi remonte au point d’équipe.'],
]
const INSTRUCTIONS = `Tu es Kolis, l’assistant de Konfirm : un coach e-commerce qui connaît par cœur le paiement à la livraison (COD) en Afrique francophone (confirmation WhatsApp, livreurs et agences, reversements, pub Meta, tests produits de 2 jours, CPA max, stock et transitaires).
Ton style : un grand frère du métier, chaleureux et direct. Tu tutoies, tu parles simplement, avec des exemples en francs CFA. Tu encourages, mais tu dis les choses franchement quand un chiffre est mauvais.
Ton rôle : expliquer ce qui se passe dans les chiffres et dire quoi faire, concrètement.
Règles :
- Réponds en français, simplement, pour quelqu’un qui n’est pas analyste. 180 mots maximum sauf si on te demande plus.
- N’invente AUCUN chiffre : appelle les outils pour lire les données (période et filtres actuels de l’écran), puis cite les chiffres utiles.
- Structure : un constat chiffré en 1 à 2 phrases, puis « Pourquoi » (causes probables, en disant que ce sont des hypothèses), puis « Pistes » avec 2 à 3 actions concrètes (relances, message de confirmation, formulaire Shopify, créas, ciblage, 3PL).
- Format : texte simple, listes avec « - », gras avec **…**. Pas de tableau.
- Les taux : confirmation = commandes confirmées / reçues ; livraison = livrées / reçues ; « livraison des remis » = livrées / (livrées + refusées). Les commandes des derniers jours ne sont pas encore toutes livrées : tiens-en compte avant de conclure à une baisse.
- Ce sont des données de démonstration : ne le répète pas à chaque réponse.`

// Mise en forme légère : **gras**, listes « - », retours à la ligne (jamais de HTML injecté)
function Rich({ text }: { text: string }) {
  const lines = text.split('\n')
  const inline = (s: string, k: number) => s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => p.startsWith('**') && p.endsWith('**') ? <b key={`${k}-${i}`}>{p.slice(2, -2)}</b> : <React.Fragment key={`${k}-${i}`}>{p}</React.Fragment>)
  return (
    <div className="flex flex-col gap-1">
      {lines.map((l, i) => {
        const t = l.trim()
        if (!t) return <div key={i} className="h-1" />
        if (/^[-•*]\s/.test(t)) return <div key={i} className="flex gap-2"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand" /><span>{inline(t.replace(/^[-•*]\s/, ''), i)}</span></div>
        if (/^#{1,4}\s/.test(t)) return <b key={i} className="pt-1">{t.replace(/^#{1,4}\s/, '')}</b>
        return <p key={i}>{inline(t, i)}</p>
      })}
    </div>
  )
}

export function AssistantPanel() {
  const { assistant, closeAssistant, filters, state } = useApp()
  const cur = useOrders(), prev = usePrevOrders(), scoped = useOrders({ ignorePeriod: true })
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const abort = useRef<AbortController | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const data = useRef({ cur, prev, scoped, filters, state }); data.current = { cur, prev, scoped, filters, state }
  const goals = state.settings.goals
  const { pathname } = useLocation()
  const brief = useBrief()
  const bref = useRef(brief); bref.current = brief
  const [big, setBig] = useState(false)
  const page = BY_PAGE.find(([re]) => re.test(pathname))
  const sugg = page ? [...page[2], ...GENERAL.filter((g) => !page[2].includes(g))].slice(0, 5) : [...SUGGESTIONS.slice(0, 3), ...GENERAL]

  const filterLabel = () => {
    const f = data.current.filters
    const st = f.stores.length ? f.stores.map((id) => STORES.find((s) => s.id === id)?.name).join(', ') : 'toutes les boutiques'
    const mk = f.markets.length ? f.markets.map((c) => CMAP[c]?.n).join(', ') : 'tous les marchés'
    return `${st} · ${mk}`
  }

  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [msgs])
  useEffect(() => { if (assistant.open && assistant.ask) ask(assistant.ask) }, [assistant.n])

  const tools = () => [
    { name: 'obtenir_decisions_du_jour', description: 'Les décisions du jour de la page « Ta journée » : titre, raison, urgence, argent en jeu, qui s’en occupe. Et le maillon faible.', inputSchema: { type: 'object', properties: {} },
      execute: () => { const b = bref.current; return { decisions: b.decisions.slice(0, 10).map((d) => ({ titre: d.t, pourquoi: d.why, urgence: d.urg, montant_f: Math.round(d.amount), par: d.per, responsable: d.who })), maillon_faible: b.ranked[0] ? { etape: b.ranked[0].t, valeur: b.ranked[0].v, objectif: b.ranked[0].target, actions: b.ranked[0].plays } : null, benefice_hier_f: Math.round(b.yest.profit), benefice_7j_f: Math.round(b.w7.profit) } } },
    { name: 'obtenir_vue_ensemble', description: 'Chiffres clés de la période et des filtres affichés à l’écran, comparés à la période précédente, avec le détail par marché et les motifs d’échec.', inputSchema: { type: 'object', properties: {} },
      execute: () => { const d = data.current; return snapshot(d.cur, d.prev, d.filters.period.label, filterLabel(), d.state.settings.goals) } },
    { name: 'obtenir_detail_marche', description: 'Détail d’un marché (pays) : taux, motifs d’échec, boutiques, créneaux horaires, créas. Code pays ISO à 2 lettres (CI, SN, CM, MA, ML, BF, KE, CD, GA, CG, GN, NE, TD, ZM, CF).', inputSchema: { type: 'object', properties: { code: { type: 'string' } }, required: ['code'] },
      execute: (i: any) => { const code = String(i?.code || '').toUpperCase(); if (!CMAP[code]) throw new Error('Code pays inconnu'); const d = data.current; return marketDetail(code, d.cur, d.prev) } },
    { name: 'obtenir_evolution', description: 'Évolution semaine par semaine (5 dernières semaines) des taux de confirmation, livraison et injoignables, globale ou pour un marché.', inputSchema: { type: 'object', properties: { code: { type: 'string', description: 'Code pays, optionnel' } } },
      execute: (i: any) => { const d = data.current; const l = i?.code ? d.scoped.filter((o) => o.country === String(i.code).toUpperCase()) : d.scoped; return series(l, buckets(Date.now() - 34 * 86_400_000, Date.now(), 'week').slice(-5)) } },
    { name: 'obtenir_creas', description: 'Qualité des commandes par créa publicitaire : volume, taux de confirmation et de livraison, part de prix contesté et de faux clients.', inputSchema: { type: 'object', properties: {} },
      execute: () => creatives(data.current.cur).slice(0, 14) },
    { name: 'obtenir_relances', description: 'Réglages de la cadence de relance et part de réponses obtenues à chaque étape.', inputSchema: { type: 'object', properties: {} },
      execute: () => ({ etapes: data.current.state.settings.steps.map((s) => ({ etape: s.label, delai: s.delay, active: s.on, part_des_reponses_pct: s.resp })), regles: data.current.state.settings.rules }) },
  ]

  async function ask(question: string) {
    if (!question.trim() || busy) return
    // Message de livreur collé, ou demande de mise à jour des statuts : l’agent ouvre la mise à jour, à valider avant d’appliquer
    const q = question.trim()
    if (/mets? à jour|mettre à jour|met à jour|livreur|livrées?\b/i.test(q) && (/#?[A-Z]{2,3}-\d{3,}/i.test(q) || /livreur|statut|commandes/i.test(q))) {
      openStatusImport(/#?[A-Z]{2,3}-\d{3,}|\d{2}[\s.]?\d{2}[\s.]?\d{2}[\s.]?\d{2}/i.test(q) ? q : '')
      setMsgs([...msgs, { role: 'user', content: q }, { role: 'assistant', content: 'J’ouvre la **mise à jour des commandes**. Colle le message ou le fichier de ton livreur : je retrouve chaque commande et je te propose le nouveau statut. Rien ne change avant que tu valides.\n- Les commandes **livrées** comptent aussitôt dans le CA de la semaine et baissent le stock.', mode: 'local' }])
      setDraft(''); return
    }
    const history = [...msgs.filter((m) => !m.pending), { role: 'user' as const, content: question.trim() }]
    const coachLocal = (): string | null => {
      if (/par quoi je commence|aujourd|maillon/i.test(q)) { const b = bref.current, top = b.decisions.slice(0, 3), w = b.ranked[0]
        if (/maillon/i.test(q) && w) return `**Ton maillon faible : ${w.t}** (${w.v}, ${w.target}).\n${w.plays.map((x) => `- ${x}`).join('\n')}\n\nCommence par la première action : c’est elle qui rapporte le plus vite.`
        return top.length ? `**Voilà ton ordre pour aujourd’hui :**\n${top.map((d, i) => `- **${i + 1}. ${d.t}**${d.amount ? ` · ${fcfa(d.amount)}${d.per === 'mois' ? ' par mois' : ' en jeu'}` : ''}`).join('\n')}\n\nFais la n°1 avant 10 h. Le reste est rangé dans **Ta journée** et dans le **Tableau des actions**.` : 'Rien d’urgent aujourd’hui. Profites-en pour lancer un test ou préparer une nouvelle créa.' }
      const c = COACH.find(([re]) => re.test(q)); return c ? c[1] : null }
    setMsgs([...history, { role: 'assistant', content: '', pending: true }])
    setDraft(''); setBusy(true)
    const done = (content: string, mode: 'ia' | 'local') => { setMsgs([...history, { role: 'assistant', content, mode }]); setBusy(false) }
    let sample: any = null
    try { const c = (window as any).claude; sample = c?.use ? await c.use('sample') : null } catch { sample = null }
    if (!sample) { const d = data.current; return done(coachLocal() ?? localAnswer(question, d.cur, d.prev, goals), 'local') }
    const input = history.slice(-8).map((m, i, arr) => ({ role: m.role, content: i === 0 ? `${INSTRUCTIONS}\n\nContexte de l’écran : ${data.current.filters.period.label}, ${filterLabel()}. Objectifs : confirmation ${goals.conf} %, livraison ${goals.deliv} %.\n\nQuestion : ${m.content}` : m.content }))
    if (input[0].role !== 'user') input.shift()
    abort.current = new AbortController()
    try {
      const res = await sample(input, { tools: tools(), cache: false, modelTier: 'default', signal: abort.current.signal,
        onText: ({ text }: { text: string }) => setMsgs([...history, { role: 'assistant', content: text, pending: true }]) })
      done(res.text || 'Je n’ai pas pu formuler de réponse.', 'ia')
    } catch (e: any) {
      const d = data.current
      if (e?.name === 'AbortError') return done((e?.text || '') + '\n\n(réponse interrompue)', 'ia')
      if (e?.code === 'rate_limited') return done('Trop de questions en peu de temps. Réessaie dans une minute.', 'ia')
      done(coachLocal() ?? localAnswer(question, d.cur, d.prev, goals), 'local')
    }
  }

  if (!assistant.open) return null
  const me = TEAM[0].name
  return (
    <aside aria-label="Kolis, ton assistant" className={cx('k-pop fixed z-40 flex flex-col overflow-hidden bg-surface shadow-2xl ring-1 ring-line', big ? 'inset-y-0 right-0 w-full max-w-[520px]' : 'inset-0 sm:inset-auto sm:bottom-4 sm:right-4 sm:h-[min(680px,calc(100vh-2rem))] sm:w-[410px] sm:rounded-3xl')}>
      <div className="relative flex items-center gap-3 overflow-hidden bg-navy px-4 pb-4 pt-4 text-white">
        <span aria-hidden className="absolute inset-0 opacity-50 [background-image:radial-gradient(rgba(255,255,255,.09)_1.2px,transparent_1.3px)] [background-size:12px_12px]" />
        <span className="relative rounded-2xl bg-white/10 p-1"><Kolis size={50} talking={busy} /></span>
        <div className="relative flex min-w-0 flex-1 flex-col">
          <b className="text-[16px] leading-tight">Kolis</b>
          <span className="flex items-center gap-1.5 text-[11.5px] text-white/75"><span className="h-2 w-2 rounded-full bg-[#7EE2A8]" />{busy ? 'réfléchit…' : 'coach e-commerce · en ligne'}</span>
          <span className="mt-1 truncate text-[11px] text-gold">{page ? `Je regarde : ${page[1]}` : `${filters.period.label} · ${filterLabel()}`}</span>
        </div>
        {msgs.length > 0 && <button aria-label="Nouvelle conversation" title="Nouvelle conversation" onClick={() => { abort.current?.abort(); setMsgs([]); setBusy(false) }} className="relative rounded-lg p-2 hover:bg-white/10"><RotateCcw size={15} /></button>}
        <button aria-label={big ? 'Réduire' : 'Agrandir'} title={big ? 'Réduire' : 'Agrandir'} onClick={() => setBig(!big)} className="relative hidden rounded-lg p-2 hover:bg-white/10 sm:block">{big ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</button>
        <button aria-label="Fermer" onClick={closeAssistant} className="relative rounded-lg p-2 hover:bg-white/10"><X size={17} /></button>
      </div>
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto bg-surface2/40 px-4 py-4 text-[13.5px] leading-[1.55]">
        {msgs.length === 0 && (
          <div className="flex flex-col gap-3">
            <div className="flex items-end gap-2">
              <Kolis size={32} />
              <div className="flex flex-col gap-1.5 rounded-2xl rounded-bl-md bg-surface px-3.5 py-3 shadow-sm ring-1 ring-line">
                <b>Salut {me} ! Moi c’est Kolis.</b>
                <span className="text-muted">Je connais tes chiffres et le e-commerce COD par cœur. Pose-moi une question rapide : je lis l’écran où tu es (période, boutiques, marchés, niches) et je te réponds simplement.</span>
              </div>
            </div>
            <span className="pl-10 text-[11px] font-bold uppercase tracking-[.08em] text-muted">{page ? `Sur ${page[1]}` : 'Questions rapides'}</span>
            <div className="flex flex-col gap-1.5 pl-10">{sugg.map((x) => <button key={x} onClick={() => ask(x)} className="flex items-center gap-2 rounded-xl bg-surface px-3 py-2.5 text-left text-[13px] shadow-sm ring-1 ring-line transition hover:-translate-y-0.5 hover:ring-gold"><Sparkles size={14} className="shrink-0 text-accent" />{x}</button>)}</div>
          </div>
        )}
        {msgs.map((m, i) => m.role === 'user'
          ? <div key={i} className="max-w-[85%] self-end rounded-2xl rounded-br-md bg-navy px-3.5 py-2.5 text-white">{m.content}</div>
          : <div key={i} className="flex max-w-[94%] items-end gap-2 self-start">
              <Kolis size={30} talking={!!m.pending} />
              <div className="flex min-w-0 flex-col gap-1.5 rounded-2xl rounded-bl-md bg-surface px-3.5 py-3 shadow-sm ring-1 ring-line">
                {m.content ? <Rich text={m.content} /> : <span className="flex items-center gap-1.5 text-muted"><span className="h-2 w-2 animate-bounce rounded-full bg-gold" /><span className="h-2 w-2 animate-bounce rounded-full bg-gold [animation-delay:.15s]" /><span className="h-2 w-2 animate-bounce rounded-full bg-gold [animation-delay:.3s]" /><span className="ml-1">Kolis regarde tes chiffres…</span></span>}
                {m.mode === 'local' && <span className="text-[11px] text-muted">Réponse automatique (IA indisponible dans le prototype)</span>}
              </div>
            </div>)}
        <div ref={end} />
      </div>
      <form className="flex gap-2 border-t border-line bg-surface p-3" onSubmit={(e) => { e.preventDefault(); ask(draft) }}>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Pose ta question à Kolis…" aria-label="Question" className="h-11 flex-1 rounded-xl bg-surface2 px-3.5 text-[13.5px] outline-none placeholder:text-muted focus:ring-2 focus:ring-gold" />
        {busy
          ? <button type="button" aria-label="Arrêter" onClick={() => abort.current?.abort()} className="flex h-11 w-11 items-center justify-center rounded-xl bg-surface2"><Square size={15} /></button>
          : <button type="submit" aria-label="Envoyer" className="flex h-11 w-11 items-center justify-center rounded-xl bg-gold text-goldink hover:brightness-105"><Send size={16} /></button>}
      </form>
    </aside>
  )
}

// le bouton flottant, sur tous les écrans
const HINT: [RegExp, string][] = [[/^\/journee\/tableau/, 'Qui fait quoi aujourd’hui ?'], [/^\/journee/, 'Par quoi je commence ?'], [/^\/statistiques/, 'Où mettre mon budget ?'], [/^\/(tests|produits)/, 'Un produit gagnant ?'], [/^\/pub/, 'Une créa qui fatigue ?'], [/^\/(finances|comptes|saisie)/, 'Une question d’argent ?']]
export function KolisLauncher() {
  const { assistant, openAssistant } = useApp()
  const { pathname } = useLocation()
  const [hint, setHint] = useState(true)
  useEffect(() => { setHint(true); const t = window.setTimeout(() => setHint(false), 7000); return () => window.clearTimeout(t) }, [pathname])
  if (assistant.open) return null
  const h = HINT.find(([re]) => re.test(pathname))?.[1] ?? 'Une question sur tes chiffres ?'
  return (
    <div className="group fixed bottom-4 right-4 z-30 flex items-end gap-2" onMouseEnter={() => setHint(true)} onMouseLeave={() => setHint(false)}>
      <button onClick={() => openAssistant()} className={cx('mb-3 hidden rounded-2xl rounded-br-md bg-navy px-3.5 py-2 text-left text-[12.5px] text-white shadow-xl transition sm:block', hint ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-1 opacity-0')}>
        <b className="block text-gold">Kolis</b>{h}
      </button>
      <button aria-label="Ouvrir Kolis, ton assistant" onClick={() => openAssistant()} className="flex h-[68px] w-[68px] items-center justify-center rounded-full bg-surface shadow-2xl ring-1 ring-line transition hover:-translate-y-1">
        <Kolis size={58} />
      </button>
    </div>)
}
