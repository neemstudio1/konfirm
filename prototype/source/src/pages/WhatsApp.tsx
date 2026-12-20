import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Loader2, Pause, Play, Plus, QrCode, RefreshCw, Settings2, ShieldCheck, Smartphone, Unplug, TriangleAlert, BadgeCheck } from 'lucide-react'
import { WaSession, useApp } from '../store'
import { CMAP, REGIONS, STORES, SMAP } from '../data/mock'
import { Button, Card, CardHead, CountryTag, Input, Modal, PageHeader, Pill, cx, ago } from '../components/ui'

// QR « factice » : même allure qu'un vrai, régénéré à chaque expiration
function FakeQR({ seed, size = 220 }: { seed: number; size?: number }) {
  const N = 29
  let x = seed * 9301 + 49297
  const r = () => { x = (x * 9301 + 49297) % 233280; return x / 233280 }
  const finder = (i: number, j: number) => {
    for (const [a, b] of [[0, 0], [0, N - 7], [N - 7, 0]]) {
      const di = i - a, dj = j - b
      if (di >= 0 && di < 7 && dj >= 0 && dj < 7) return di === 0 || di === 6 || dj === 0 || dj === 6 || (di >= 2 && di <= 4 && dj >= 2 && dj <= 4) ? 1 : 0
      if (di >= -1 && di <= 7 && dj >= -1 && dj <= 7) return 0
    }
    return -1
  }
  const cells: [number, number][] = []
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const f = finder(i, j); if (f === 1 || (f === -1 && r() > 0.52)) cells.push([i, j]) }
  return (
    <svg role="img" aria-label="QR code de connexion WhatsApp" width={size} height={size} viewBox={`-2 -2 ${N + 4} ${N + 4}`} className="rounded-xl bg-white">
      {cells.map(([i, j]) => <rect key={`${i}-${j}`} x={j} y={i} width={1.02} height={1.02} fill="#0A1222" />)}
      <rect x={N / 2 - 3} y={N / 2 - 3} width={6} height={6} rx={1.4} fill="#fff" />
      <rect x={N / 2 - 2.2} y={N / 2 - 2.2} width={4.4} height={4.4} rx={1} fill="#1D5FD6" />
    </svg>
  )
}

const STATUS: Record<WaSession['status'], { l: string; c: string }> = {
  connecte: { l: 'Connecté', c: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' },
  deconnecte: { l: 'Déconnecté', c: 'bg-red-500/10 text-red-700 dark:text-red-300' },
  en_attente: { l: 'En attente du scan', c: 'bg-amber-500/10 text-amber-700 dark:text-amber-300' },
  pause: { l: 'En pause', c: 'bg-slate-500/10 text-muted' },
}

function Bar({ v, max, warn }: { v: number; max: number; warn?: boolean }) {
  const p = Math.min(100, (v / max) * 100)
  return <span className="block h-1.5 overflow-hidden rounded-full bg-surface2"><span className={cx('block h-full rounded-full', warn && p > 85 ? 'bg-accent' : 'bg-brand')} style={{ width: `${p}%` }} /></span>
}

type Step = 'mode' | 'qr' | 'linking' | 'setup'

function ConnectModal({ open, onClose, reconnect }: { open: boolean; onClose: () => void; reconnect?: WaSession | null }) {
  const { dispatch, toast } = useApp()
  const [step, setStep] = useState<Step>('mode')
  const [seed, setSeed] = useState(1)
  const [left, setLeft] = useState(45)
  const [label, setLabel] = useState('')
  const [stores, setStores] = useState<string[]>([])
  const [markets, setMarkets] = useState<string[]>([])
  useEffect(() => { if (open) { setStep(reconnect ? 'qr' : 'mode'); setLeft(45); setSeed(Date.now() % 997); setLabel(''); setStores([]); setMarkets([]) } }, [open])
  useEffect(() => {
    if (!open || step !== 'qr') return
    const t = setInterval(() => setLeft((l) => { if (l <= 1) { setSeed((s) => s + 1); return 45 } return l - 1 }), 1000)
    return () => clearInterval(t)
  }, [open, step])
  const scan = () => {
    setStep('linking')
    setTimeout(() => {
      if (reconnect) { dispatch({ type: 'session', id: reconnect.id, patch: { status: 'connecte', connectedAt: Date.now() } }); toast(`${reconnect.phone} reconnecté`); onClose() }
      else setStep('setup')
    }, 2600)
  }
  const save = () => {
    const phone = `+225 05 ${String(10 + (seed % 89)).padStart(2, '0')} 33 ${String(10 + (seed % 77)).padStart(2, '0')} 08`
    dispatch({ type: 'addSession', session: { id: 'w' + Date.now(), label: label || 'Nouveau numéro', phone, mode: 'qr', status: 'connecte', stores, markets, sentToday: 0, dailyCap: 60, delayMin: 15, delayMax: 45, warmup: 10, health: 100, connectedAt: Date.now(), device: 'Android · WhatsApp Business' } })
    toast('Numéro connecté · période de chauffe activée (60 messages / jour)'); onClose()
  }
  const toggle = (arr: string[], set: (v: string[]) => void, id: string) => set(arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id])
  const availableMarkets = (stores.length ? STORES.filter((s) => stores.includes(s.id)) : STORES).flatMap((s) => s.markets).filter((v, i, a) => a.indexOf(v) === i)

  return (
    <Modal open={open} onClose={onClose} width="max-w-2xl" title={reconnect ? `Reconnecter ${reconnect.phone}` : 'Connecter un numéro WhatsApp'}
      footer={step === 'setup' ? <><Button onClick={onClose}>Annuler</Button><Button variant="primary" onClick={save} disabled={!stores.length}>Enregistrer et activer l’agent</Button></> : undefined}>
      {step === 'mode' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <button onClick={() => setStep('qr')} className="flex flex-col gap-2.5 rounded-2xl border-2 border-brand bg-brandsoft/50 p-4 text-left">
            <span className="flex items-center gap-2 font-semibold"><QrCode size={18} className="text-brandink" />Scanner un QR code</span>
            <span className="text-[13px] text-muted">Ton numéro WhatsApp ou WhatsApp Business actuel, connecté comme un appareil (comme WhatsApp Web). Prêt en 30 secondes.</span>
            <span className="flex flex-col gap-1 text-xs"><span className="text-emerald-700 dark:text-emerald-300">+ Aucune validation Meta, garde ton numéro et tes conversations</span><span className="text-emerald-700 dark:text-emerald-300">+ Pas de frais par message</span><span className="text-amber-700 dark:text-amber-300">− Non officiel : risque de blocage si trop de messages</span><span className="text-amber-700 dark:text-amber-300">− Le téléphone doit rester actif</span></span>
            <Pill className="mt-1 self-start bg-brand text-white">Recommandé pour démarrer</Pill>
          </button>
          <button onClick={() => toast('API officielle : ouverture de l’inscription Meta (simulation)')} className="flex flex-col gap-2.5 rounded-2xl border border-line p-4 text-left hover:border-muted">
            <span className="flex items-center gap-2 font-semibold"><BadgeCheck size={18} className="text-brandink" />API officielle Meta</span>
            <span className="text-[13px] text-muted">Numéro dédié validé par Meta (WhatsApp Cloud API), via l’inscription intégrée Facebook.</span>
            <span className="flex flex-col gap-1 text-xs"><span className="text-emerald-700 dark:text-emerald-300">+ Aucun risque de bannissement lié à l’outil</span><span className="text-emerald-700 dark:text-emerald-300">+ Boutons interactifs, gros volumes</span><span className="text-amber-700 dark:text-amber-300">− Templates à faire approuver</span><span className="text-amber-700 dark:text-amber-300">− Facturation Meta par message</span></span>
            <Pill className="mt-1 self-start bg-surface2">Pour scaler</Pill>
          </button>
        </div>
      )}
      {step === 'qr' && (
        <div className="grid items-center gap-6 sm:grid-cols-[auto_1fr]">
          <div className="flex flex-col items-center gap-2">
            <div className="rounded-2xl border border-line p-3"><FakeQR seed={seed} /></div>
            <span className="text-xs text-muted">Le code se renouvelle dans <b className="text-ink">{left} s</b></span>
            <button onClick={() => { setSeed(seed + 1); setLeft(45) }} className="flex items-center gap-1 text-xs font-semibold text-brandink hover:underline"><RefreshCw size={12} />Nouveau code</button>
          </div>
          <div className="flex flex-col gap-3 text-[13.5px]">
            <b className="text-[15px]">Sur le téléphone du numéro à connecter :</b>
            <ol className="flex flex-col gap-2.5">
              {['Ouvre WhatsApp (ou WhatsApp Business)', 'Va dans Réglages › Appareils connectés', 'Touche « Connecter un appareil »', 'Scanne ce QR code'].map((t, i) => (
                <li key={i} className="flex items-start gap-2.5"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brandsoft text-xs font-bold text-brandink">{i + 1}</span>{t}</li>
              ))}
            </ol>
            <p className="rounded-xl bg-surface2 p-3 text-xs text-muted">Le téléphone peut ensuite être verrouillé, mais il doit rester allumé et connecté à Internet au moins une fois tous les 14 jours, sinon WhatsApp déconnecte la session.</p>
            <Button variant="primary" onClick={scan} className="self-start"><Smartphone size={15} />J’ai scanné (simulation)</Button>
          </div>
        </div>
      )}
      {step === 'linking' && (
        <div className="flex flex-col items-center gap-3 py-10 text-center"><Loader2 size={32} className="animate-spin text-brandink" /><b>Connexion en cours…</b><span className="text-[13px] text-muted">Synchronisation de la session et des contacts récents</span></div>
      )}
      {step === 'setup' && (
        <div className="flex flex-col gap-4 text-[13px]">
          <div className="flex items-center gap-2 rounded-xl bg-emerald-500/10 p-3 text-emerald-700 dark:text-emerald-300"><CheckCircle2 size={17} /><b>Numéro connecté.</b> Dis à l’agent pour quelles boutiques et quels marchés il l’utilise.</div>
          <label className="flex flex-col gap-1.5 font-medium">Nom de la session<Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Ex. : Kola · Côte d’Ivoire" /></label>
          <div className="flex flex-col gap-2"><span className="font-medium">Boutiques</span><div className="flex flex-wrap gap-2">{STORES.map((s) => <button key={s.id} onClick={() => toggle(stores, setStores, s.id)} className={cx('h-9 rounded-full border px-3.5 font-medium', stores.includes(s.id) ? 'border-brand bg-brand text-white' : 'border-line')}>{s.name}</button>)}</div></div>
          <div className="flex flex-col gap-2"><span className="font-medium">Marchés <span className="font-normal text-muted">(aucun = tous les marchés de ces boutiques)</span></span>
            <div className="flex flex-wrap gap-1.5">{availableMarkets.map((c) => <button key={c} onClick={() => toggle(markets, setMarkets, c)} className={cx('h-8 rounded-full border px-2.5 text-xs font-semibold', markets.includes(c) ? 'border-brand bg-brandsoft text-brandink' : 'border-line text-muted')}>{CMAP[c].n}</button>)}</div>
          </div>
          <p className="rounded-xl bg-surface2 p-3 text-xs text-muted">Nouveau numéro : période de chauffe de 14 jours. L’agent commence à 60 messages par jour puis augmente progressivement jusqu’à ta limite.</p>
        </div>
      )}
    </Modal>
  )
}

function SessionSettings({ s, onClose }: { s: WaSession | null; onClose: () => void }) {
  const { dispatch, toast } = useApp()
  const [d, setD] = useState<WaSession | null>(s)
  useEffect(() => setD(s), [s])
  if (!s || !d) return null
  return (
    <Modal open={!!s} onClose={onClose} title={`Réglages · ${s.label}`} footer={<><Button onClick={onClose}>Annuler</Button><Button variant="primary" onClick={() => { dispatch({ type: 'session', id: s.id, patch: d }); toast('Réglages enregistrés'); onClose() }}>Enregistrer</Button></>}>
      <div className="flex flex-col gap-4 text-[13px]">
        <label className="flex flex-col gap-1.5 font-medium">Nom<Input value={d.label} onChange={(e) => setD({ ...d, label: e.target.value })} /></label>
        <label className="flex flex-col gap-1.5">Limite de messages par jour : <b>{d.dailyCap}</b><input type="range" min={50} max={800} step={10} value={d.dailyCap} onChange={(e) => setD({ ...d, dailyCap: +e.target.value })} className="accent-[#1D5FD6]" /></label>
        <label className="flex flex-col gap-1.5">Délai aléatoire entre deux messages : <b>{d.delayMin} à {d.delayMax} s</b>
          <div className="flex gap-3"><input type="range" min={3} max={60} value={d.delayMin} onChange={(e) => setD({ ...d, delayMin: Math.min(+e.target.value, d.delayMax) })} className="flex-1 accent-[#1D5FD6]" /><input type="range" min={5} max={120} value={d.delayMax} onChange={(e) => setD({ ...d, delayMax: Math.max(+e.target.value, d.delayMin) })} className="flex-1 accent-[#1D5FD6]" /></div>
        </label>
        <div className="flex flex-col gap-2"><span className="font-medium">Boutiques</span><div className="flex flex-wrap gap-2">{STORES.map((st) => <button key={st.id} onClick={() => setD({ ...d, stores: d.stores.includes(st.id) ? d.stores.filter((x) => x !== st.id) : [...d.stores, st.id] })} className={cx('h-9 rounded-full border px-3.5 font-medium', d.stores.includes(st.id) ? 'border-brand bg-brand text-white' : 'border-line')}>{st.name}</button>)}</div></div>
        {REGIONS.map((r) => (
          <div key={r.title} className="flex flex-col gap-1.5"><span className="text-xs font-semibold uppercase text-muted">{r.title}</span>
            <div className="flex flex-wrap gap-1.5">{r.codes.map((c) => <button key={c} onClick={() => setD({ ...d, markets: d.markets.includes(c) ? d.markets.filter((x) => x !== c) : [...d.markets, c] })} className={cx('h-8 rounded-full border px-2.5 text-xs font-semibold', d.markets.includes(c) ? 'border-brand bg-brandsoft text-brandink' : 'border-line text-muted')}>{CMAP[c].n}</button>)}</div></div>
        ))}
      </div>
    </Modal>
  )
}

export default function WhatsApp() {
  const { state, dispatch, toast } = useApp()
  const [connect, setConnect] = useState(false)
  const [reconnect, setReconnect] = useState<WaSession | null>(null)
  const [settings, setSettings] = useState<WaSession | null>(null)
  const [confirmOff, setConfirmOff] = useState<WaSession | null>(null)
  const S = state.sessions
  const totals = useMemo(() => ({ on: S.filter((s) => s.status === 'connecte').length, sent: S.reduce((a, s) => a + s.sentToday, 0), cap: S.reduce((a, s) => a + s.dailyCap, 0) }), [S])
  const uncovered = useMemo(() => {
    const covered = new Set<string>()
    S.filter((s) => s.status === 'connecte').forEach((s) => s.stores.forEach((st) => (s.markets.length ? s.markets : SMAP[st].markets).forEach((m) => covered.add(`${st}:${m}`))))
    return STORES.flatMap((st) => st.markets.filter((m) => !covered.has(`${st.id}:${m}`)).map((m) => ({ st, m })))
  }, [S])

  return (
    <>
      <PageHeader title="Connexion WhatsApp" sub="Les numéros que l’agent utilise pour écrire aux clients. Connecte un numéro en scannant un QR code, comme WhatsApp Web."
        right={<Button variant="primary" onClick={() => { setReconnect(null); setConnect(true) }}><Plus size={15} />Connecter un numéro</Button>} />

      <div className="grid gap-3.5 sm:grid-cols-3">
        <Card className="flex flex-col gap-1 p-4"><span className="text-xs font-medium text-muted">Numéros connectés</span><span className="text-[26px] font-bold">{totals.on} / {S.length}</span></Card>
        <Card className="flex flex-col gap-1.5 p-4"><span className="text-xs font-medium text-muted">Messages envoyés aujourd’hui</span><span className="text-[26px] font-bold">{totals.sent} <span className="text-sm font-medium text-muted">/ {totals.cap}</span></span><Bar v={totals.sent} max={totals.cap} warn /></Card>
        <Card className={cx('flex flex-col gap-1 p-4', uncovered.length && 'border-accent/50')}><span className="text-xs font-medium text-muted">Marchés sans numéro actif</span><span className={cx('text-[26px] font-bold', uncovered.length && 'text-accent')}>{uncovered.length}</span>
          {uncovered.length > 0 && <span className="text-xs text-muted">{uncovered.slice(0, 4).map((u) => `${u.st.ini}·${u.m}`).join(', ')}{uncovered.length > 4 ? '…' : ''} : les commandes y attendent en « Nouvelle »</span>}</Card>
      </div>

      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(360px,1fr))]">
        {S.map((s) => (
          <Card key={s.id} className={cx('flex flex-col gap-4 p-5', s.status === 'deconnecte' && 'border-red-500/40')}>
            <div className="flex items-start gap-3">
              <span className={cx('flex h-11 w-11 items-center justify-center rounded-xl', s.status === 'connecte' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-300' : 'bg-surface2 text-muted')}><Smartphone size={20} /></span>
              <div className="flex flex-1 flex-col"><b>{s.label}</b><span className="text-[13px]">{s.phone}</span><span className="text-xs text-muted">{s.device} · {s.mode === 'qr' ? 'connecté par QR code' : 'API officielle'} · {ago(s.connectedAt)}</span></div>
              <Pill className={STATUS[s.status].c}>{STATUS[s.status].l}</Pill>
            </div>
            {s.status === 'deconnecte' && <div className="flex items-center gap-2 rounded-xl bg-red-500/10 p-3 text-[13px] text-red-700 dark:text-red-300"><TriangleAlert size={16} />Session déconnectée depuis le téléphone. L’agent n’envoie plus rien sur ce numéro.</div>}
            <div className="grid grid-cols-1 gap-3 text-[12.5px] sm:grid-cols-2">
              <div className="flex flex-col gap-1.5"><span className="flex flex-wrap items-baseline justify-between gap-x-2 text-muted">Envoyés aujourd’hui<b className="text-ink">{s.sentToday} / {s.dailyCap}</b></span><Bar v={s.sentToday} max={s.dailyCap} warn /></div>
              <div className="flex flex-col gap-1.5"><span className="flex flex-wrap items-baseline justify-between gap-x-2 text-muted">Santé du numéro<b className={cx(s.health > 80 ? 'text-emerald-600 dark:text-emerald-300' : 'text-amber-600 dark:text-amber-300')}>{s.health} / 100</b></span><Bar v={s.health} max={100} /></div>
              <div className="flex flex-col gap-1.5"><span className="flex flex-wrap items-baseline justify-between gap-x-2 text-muted">Chauffe du numéro<b className="text-ink">{s.warmup} %</b></span><Bar v={s.warmup} max={100} /></div>
              <div className="flex flex-col gap-1"><span className="text-muted">Délai entre messages</span><b>{s.delayMin} à {s.delayMax} s, aléatoire</b></div>
            </div>
            <div className="flex flex-col gap-1.5 text-[12.5px]">
              <span className="text-muted">Utilisé pour</span>
              <div className="flex flex-wrap items-center gap-1.5">{s.stores.map((st) => <Pill key={st} className="bg-brandsoft text-brandink">{SMAP[st].name}</Pill>)}{(s.markets.length ? s.markets : s.stores.flatMap((st) => SMAP[st].markets)).filter((v, i, a) => a.indexOf(v) === i).map((m) => <CountryTag key={m} c={m} />)}</div>
            </div>
            <div className="flex flex-wrap gap-2 border-t border-line pt-3">
              {s.status === 'deconnecte' || s.status === 'en_attente'
                ? <Button size="sm" variant="primary" onClick={() => { setReconnect(s); setConnect(true) }}><QrCode size={14} />Reconnecter</Button>
                : s.status === 'pause'
                  ? <Button size="sm" variant="primary" onClick={() => { dispatch({ type: 'session', id: s.id, patch: { status: 'connecte' } }); toast('Envois repris') }}><Play size={14} />Reprendre</Button>
                  : <Button size="sm" onClick={() => { dispatch({ type: 'session', id: s.id, patch: { status: 'pause' } }); toast('Envois en pause sur ce numéro') }}><Pause size={14} />Mettre en pause</Button>}
              <Button size="sm" onClick={() => setSettings(s)}><Settings2 size={14} />Réglages</Button>
              <Button size="sm" variant="danger" onClick={() => setConfirmOff(s)}><Unplug size={14} />Déconnecter</Button>
            </div>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(360px,1fr))]">
        <Card className="flex flex-col gap-3 p-5">
          <CardHead title="Protection anti-blocage" sub="Appliquée à tous les numéros connectés par QR code" right={<ShieldCheck size={18} className="text-emerald-600 dark:text-emerald-300" />} />
          {[
            ['Délais aléatoires et indicateur « en train d’écrire »', 'Les messages ne partent jamais en rafale, l’agent « tape » avant d’envoyer.'],
            ['Limite quotidienne et chauffe progressive', 'Un nouveau numéro démarre bas et monte sur 14 jours.'],
            ['Uniquement des clients qui ont commandé', 'Pas de prospection : chaque message répond à une commande réelle.'],
            ['Arrêt automatique', 'Si plusieurs clients bloquent ou signalent le numéro, l’agent le met en pause et te prévient.'],
            ['Répartition sur plusieurs numéros', 'Quand un numéro approche sa limite, l’agent bascule sur un autre numéro du même marché.'],
          ].map(([t, d]) => <div key={t} className="flex gap-2.5 text-[13px]"><CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-300" /><span><b>{t}</b><span className="block text-xs text-muted">{d}</span></span></div>)}
        </Card>
        <Card className="flex flex-col gap-3 p-5">
          <CardHead title="Comment l’agent choisit le numéro" />
          <p className="text-[13px] text-muted">Pour chaque commande, l’agent prend le numéro connecté qui couvre <b className="text-ink">la boutique et le marché</b> de la commande. S’il y en a plusieurs, il prend celui qui a le plus de marge sur sa limite du jour. Le client garde ensuite le même numéro pour toute la conversation.</p>
          <div className="rounded-xl bg-surface2 p-3 text-[12.5px]">
            <b>Exemple</b> : commande Kola Nutrition au Sénégal → session « {S.find((s) => s.stores.includes('kola'))?.label || '—'} ».<br />
            Commande Lumio Home au Cameroun → {S.find((s) => s.stores.includes('lumio') && s.status === 'connecte') ? 'session Lumio' : <span className="font-semibold text-accent">aucun numéro actif : la commande attend en « Nouvelle »</span>}.
          </div>
          <p className="text-xs text-muted">Une session QR utilise un numéro WhatsApp classique : pas de boutons interactifs officiels. L’agent les remplace par des réponses courtes (« Répondez 1 pour confirmer, 2 pour modifier »).</p>
        </Card>
      </div>

      <ConnectModal open={connect} onClose={() => setConnect(false)} reconnect={reconnect} />
      <SessionSettings s={settings} onClose={() => setSettings(null)} />
      <Modal open={!!confirmOff} onClose={() => setConfirmOff(null)} title="Déconnecter ce numéro ?" footer={<><Button onClick={() => setConfirmOff(null)}>Annuler</Button><Button variant="danger" onClick={() => { dispatch({ type: 'session', id: confirmOff!.id, patch: { status: 'deconnecte' } }); toast('Numéro déconnecté'); setConfirmOff(null) }}>Déconnecter</Button></>}>
        <p className="text-[13px] text-muted">L’agent arrêtera d’écrire depuis {confirmOff?.phone}. Les conversations en cours resteront visibles ici ; tu pourras reconnecter le numéro en scannant un nouveau QR code.</p>
      </Modal>
    </>
  )
}
