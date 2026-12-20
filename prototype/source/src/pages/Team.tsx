import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useApp } from '../store'
import { TEAM } from '../data/mock'
import { Button, Card, CardHead, Input, Modal, PageHeader, Pill, Select, cx } from '../components/ui'

const PERMS = [
  ['Voir et traiter les commandes', [1, 1, 0, 1]], ['Reprendre une conversation WhatsApp', [1, 1, 0, 0]], ['Envoyer à la 3PL', [1, 0, 0, 1]],
  ['Voir les finances', [1, 0, 1, 0]], ['Régler l’agent et les relances', [1, 0, 0, 0]], ['Connecter des boutiques', [1, 0, 0, 0]],
] as [string, number[]][]
const ROLES = ['Propriétaire', 'Closeuse', 'Media buyer', 'Coordinateur 3PL']

export default function Team() {
  const { state, toast } = useApp()
  const [members, setMembers] = useState(TEAM)
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('Closeuse')
  const assigned = (id: string) => state.orders.filter((o) => o.assignee === id).length
  return (
    <>
      <PageHeader title="Équipe" sub="Les closeuses ne voient que les commandes de leurs pays. L’agent leur passe la main sur les cas difficiles." right={<Button variant="primary" onClick={() => setOpen(true)}><Plus size={15} />Inviter</Button>} />
      <Card className="overflow-hidden">
        {members.map((m) => (
          <div key={m.id} className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3.5 text-[13px]">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brandsoft text-xs font-bold text-brandink">{m.ini}</span>
            <div className="flex min-w-[180px] flex-1 flex-col"><b>{m.name}</b><span className="text-xs text-muted">{m.email}</span></div>
            <Pill className="bg-surface2">{m.role}</Pill>
            <span className="w-48 text-muted">Périmètre : {m.scope}</span>
            <span className="w-28 text-muted">{assigned(m.id)} assignée(s)</span>
            <Pill className={m.active ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-slate-500/10 text-muted'}>{m.active ? 'Actif' : 'Invitation envoyée'}</Pill>
          </div>
        ))}
      </Card>
      <Card className="flex flex-col gap-3 p-5">
        <CardHead title="Permissions par rôle" />
        <div className="overflow-x-auto"><div className="min-w-[640px]">
          <div className="grid gap-3 border-b border-line py-2" style={{ gridTemplateColumns: '2fr repeat(4, 1fr)' }}><span className="th">Permission</span>{ROLES.map((r) => <span key={r} className="th text-center">{r}</span>)}</div>
          {PERMS.map(([p, v]) => (
            <div key={p} className="grid items-center gap-3 border-b border-line py-2.5 text-[13px]" style={{ gridTemplateColumns: '2fr repeat(4, 1fr)' }}><span>{p}</span>{v.map((x, i) => <span key={i} className={cx('text-center font-bold', x ? 'text-emerald-600 dark:text-emerald-300' : 'text-muted')}>{x ? '✓' : '—'}</span>)}</div>
          ))}
        </div></div>
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title="Inviter un membre" footer={<><Button onClick={() => setOpen(false)}>Annuler</Button><Button variant="primary" disabled={!email} onClick={() => { setMembers([...members, { id: 'n' + Date.now(), name: email.split('@')[0], email, role, ini: email.slice(0, 2).toUpperCase(), scope: 'À définir', active: false }]); toast('Invitation envoyée'); setOpen(false); setEmail('') }}>Envoyer l’invitation</Button></>}>
        <div className="flex flex-col gap-3 text-[13px]">
          <label className="flex flex-col gap-1.5">E-mail<Input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="prenom@neem.media" /></label>
          <label className="flex flex-col gap-1.5">Rôle<Select label="Rôle" value={role} onChange={setRole} options={ROLES.slice(1).map((r) => [r, r])} /></label>
        </div>
      </Modal>
    </>
  )
}
