import { useState } from 'react'
import { BellRing, CalendarCheck, Clock, MessageCircle, Send, Sparkles, UserRound } from 'lucide-react'
import { useApp } from '../store'
import { TEAM } from '../data/mock'
import { ROLE_LABEL, Role, morningMessage, useBrief, wednesdayMessage } from '../components/brief'
import { PageHeader, Seg, cx } from '../components/ui'
import { PhoneMock } from './Today'

type Cfg = { on: boolean; hour: string; days: boolean[]; min: number; wed: boolean; live: boolean; who: Record<string, { on: boolean; role: Role }> }
const ROLE0: Record<string, Role> = { 'Propriétaire': 'patron', 'Media buyer': 'pub', 'Closeuse': 'confirmation', 'Coordinateur 3PL': 'logistique' }
const DEF: Cfg = { on: true, hour: '08:00', days: [true, true, true, true, true, true, false], min: 50_000, wed: true, live: true, who: Object.fromEntries(TEAM.map((m) => [m.id, { on: m.active, role: ROLE0[m.role] ?? 'patron' }])) }
const LS = 'konfirm.copilot'
const DAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']

export default function Copilot() {
  const b = useBrief()
  const { toast } = useApp()
  const [c, setC0] = useState<Cfg>(() => { try { return { ...DEF, ...JSON.parse(localStorage.getItem(LS) || '{}') } } catch { return DEF } })
  const setC = (n: Cfg) => { setC0(n); try { localStorage.setItem(LS, JSON.stringify(n)) } catch { /* */ } }
  const active = TEAM.filter((m) => c.who[m.id]?.on)
  const [view, setView] = useState<string>(TEAM[0].id)
  const [msg, setMsg] = useState<'matin' | 'mercredi'>('matin')
  const m = TEAM.find((x) => x.id === view) ?? TEAM[0], role = c.who[m.id]?.role ?? 'patron'
  const text = msg === 'matin' ? morningMessage(b, m.name.split(' ')[0], role, c.min) : wednesdayMessage(b, m.name.split(' ')[0])
  const Toggle = ({ v, on, label }: { v: boolean; on: (x: boolean) => void; label: string }) => (
    <button role="switch" aria-checked={v} aria-label={label} onClick={() => on(!v)} className={cx('relative h-6 w-11 shrink-0 rounded-full transition', v ? 'bg-brand' : 'bg-line')}><span className={cx('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all', v ? 'left-[22px]' : 'left-0.5')} /></button>)
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Copilote WhatsApp" sub="Chaque matin, Konfirm envoie à chaque membre de l’équipe un message court : ce qui s’est passé hier et les décisions du jour qui le concernent, classées par argent en jeu. Il part d’un numéro Konfirm, pas de tes numéros de confirmation." />

      <div className="grid gap-3 md:grid-cols-3">
        {[[Sparkles, '1. Konfirm calcule', 'Pendant la nuit : bénéfice d’hier, décisions du jour, maillon faible.'], [Send, '2. Il envoie à 8 h', 'Un message par personne, seulement ce qui la concerne.'], [MessageCircle, '3. Tu réponds', '« 1 », « 2 » ou « 3 » pour le détail, ou « Fait » pour cocher la décision.']].map(([I, t, d]: any) => (
          <div key={t} className="flex items-start gap-3 rounded-2xl bg-surface2/70 p-4"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface text-navy dark:text-ink"><I size={19} /></span><span className="flex flex-col"><b className="text-[13.5px]">{t}</b><span className="text-[12.5px] text-muted">{d}</span></span></div>))}
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex flex-col gap-4">
          <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 shadow-card">
            <div className="flex items-center gap-3"><b className="flex-1 text-[15px]">Le message du matin</b><Toggle v={c.on} on={(on) => setC({ ...c, on })} label="Activer le copilote" /><span className="text-[13px] font-semibold">{c.on ? 'Activé' : 'Coupé'}</span></div>
            <div className={cx('grid gap-4 sm:grid-cols-2', !c.on && 'pointer-events-none opacity-50')}>
              <label className="flex flex-col gap-1.5 text-[12.5px] font-semibold"><span className="flex items-center gap-1.5"><Clock size={14} />Heure d’envoi</span>
                <select value={c.hour} onChange={(e) => setC({ ...c, hour: e.target.value })} className="h-10 rounded-[10px] border border-line bg-surface px-2.5 text-[13px] font-normal">{['06:00', '07:00', '07:30', '08:00', '08:30', '09:00', '10:00'].map((h) => <option key={h}>{h}</option>)}</select>
                <span className="font-normal text-muted">heure de chaque pays</span></label>
              <div className="flex flex-col gap-1.5 text-[12.5px] font-semibold"><span className="flex items-center gap-1.5"><CalendarCheck size={14} />Jours</span>
                <div className="flex gap-1">{DAYS.map((d, i) => <button key={d} aria-pressed={c.days[i]} onClick={() => setC({ ...c, days: c.days.map((x, j) => (j === i ? !x : x)) })} className={cx('h-10 flex-1 rounded-[10px] text-[12px] font-semibold', c.days[i] ? 'bg-navy text-white' : 'bg-surface2 text-muted')}>{d}</button>)}</div></div>
              <label className="flex flex-col gap-1.5 text-[12.5px] font-semibold sm:col-span-2"><span>Ne parler que des décisions de plus de</span>
                <Seg value={String(c.min)} onChange={(v) => setC({ ...c, min: +v })} items={[['0', 'Toutes'], ['50000', '50 k F'], ['100000', '100 k F'], ['500000', '500 k F']]} />
                <span className="font-normal text-muted">Les décisions urgentes (compte à découvert, rupture, agence très en retard) passent toujours.</span></label>
            </div>
          </section>

          <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5 shadow-card">
            <b className="text-[15px]">Qui reçoit quoi</b>
            <span className="-mt-2 text-[12.5px] text-muted">Chacun reçoit ce qui le concerne. Le brief complet contient tout, avec le bénéfice d’hier et le frein n°1.</span>
            <div className="flex flex-col divide-y divide-line rounded-xl border border-line">
              {TEAM.map((mm) => { const w = c.who[mm.id] ?? { on: false, role: 'patron' as Role }
                return (
                  <div key={mm.id} className={cx('grid items-center gap-3 px-3.5 py-3 sm:grid-cols-[auto_minmax(0,1fr)_220px_auto]', !w.on && 'opacity-60')}>
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-surface2 text-[12px] font-bold">{mm.ini}</span>
                    <span className="flex min-w-0 flex-col"><b className="text-[13.5px]">{mm.name}</b><span className="truncate text-[12px] text-muted">{mm.role} · {mm.scope}</span></span>
                    <select aria-label={`Message de ${mm.name}`} value={w.role} onChange={(e) => setC({ ...c, who: { ...c.who, [mm.id]: { ...w, role: e.target.value as Role } } })} className="h-9 rounded-[10px] border border-line bg-surface px-2 text-[12.5px]">{(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
                    <span className="flex items-center gap-2"><Toggle v={w.on} on={(on) => setC({ ...c, who: { ...c.who, [mm.id]: { ...w, on } } })} label={`Envoyer à ${mm.name}`} /><button onClick={() => setView(mm.id)} className={cx('rounded-lg px-2 py-1 text-[12px] font-semibold', view === mm.id ? 'bg-brandsoft text-brandink' : 'text-muted hover:bg-surface2')}>Aperçu</button></span>
                  </div>) })}
            </div>
          </section>

          <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5 shadow-card">
            <b className="text-[15px]">Autres messages</b>
            <div className="flex items-start gap-3"><Toggle v={c.wed} on={(wed) => setC({ ...c, wed })} label="Rappel du mercredi" /><span className="flex flex-col"><b className="text-[13.5px]">Rappel du mercredi : clôturer la semaine</b><span className="text-[12.5px] text-muted">Pub, frais et reversements à saisir, envoyé au propriétaire et au media buyer.</span></span><button onClick={() => setMsg('mercredi')} className="ml-auto text-[12px] font-semibold text-brandink hover:underline">Aperçu</button></div>
            <div className="flex items-start gap-3"><Toggle v={c.live} on={(live) => setC({ ...c, live })} label="Alertes en direct" /><span className="flex flex-col"><b className="flex items-center gap-1.5 text-[13.5px]"><BellRing size={14} />Alertes en direct</b><span className="text-[12.5px] text-muted">Tout de suite, sans attendre le matin : compte à découvert, rupture de stock, pub à plus de 2 fois le CPA max, numéro WhatsApp déconnecté.</span></span></div>
          </section>
        </div>

        <aside className="flex flex-col gap-3 xl:sticky xl:top-4">
          <div className="flex flex-wrap items-center gap-2">
            <Seg value={msg} onChange={(v) => setMsg(v as any)} items={[['matin', 'Message du matin'], ['mercredi', 'Mercredi']]} />
            <select aria-label="Aperçu pour" value={view} onChange={(e) => setView(e.target.value)} className="h-9 flex-1 rounded-[10px] border border-line bg-surface px-2 text-[12.5px]">{TEAM.map((x) => <option key={x.id} value={x.id}>{x.name} · {ROLE_LABEL[c.who[x.id]?.role ?? 'patron']}</option>)}</select>
          </div>
          <PhoneMock text={text} who={m.name} buttons={msg === 'matin' ? undefined : ['📝 Saisir maintenant', '⏰ Ce soir']} />
          <button disabled={!c.on || !active.length} onClick={() => toast(`Message de test envoyé à ${m.name} (prototype : aucun envoi réel).`)} className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-navy text-[13px] font-semibold text-white hover:brightness-125 disabled:opacity-50"><UserRound size={15} />Envoyer un test à {m.name.split(' ')[0]}</button>
          <span className="text-center text-[11.5px] text-muted">{c.on ? `${active.length} personne${active.length > 1 ? 's' : ''} · ${c.hour} · ${c.days.filter(Boolean).length} jours par semaine` : 'Copilote coupé'}</span>
        </aside>
      </div>
    </div>
  )
}
