// Cloche de notifications (J10), au dessin du prototype (components/Layout.tsx, Notifications).
// Les alertes viennent de l'API ; un clic ouvre la bonne page. Ouvrir la cloche les marque vues ;
// « Réglée » la retire de la liste.
import { Bell, Check } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useDonnees, useEnvoi } from '../lib/donnees'
import { useSession } from '../lib/session'
import { ago, cx } from './ui'

type Alerte = {
  id: string
  type: string
  gravite: 'urgent' | 'important' | 'normal'
  objet_type: string | null
  objet_id: string | null
  details: Record<string, unknown>
  vue_le: string | null
  cree_le: string
}
type Reponse = { alertes: Alerte[]; non_vues: number }

const TEXTES: Record<string, string> = {
  whatsapp_deconnecte: 'Un numéro WhatsApp est déconnecté : l’agent n’envoie plus rien dessus.',
  whatsapp_mauvais_numero: 'Le QR a été scanné avec un autre téléphone : numéro coupé.',
  whatsapp_passkey: 'WhatsApp demande une validation (passkey) sur un numéro.',
  whatsapp_arret: 'Envois arrêtés sur un numéro : vérifie-le, puis relance.',
  whatsapp_retrait: 'Numéro retiré 7 jours après deux arrêts.',
  whatsapp_repos: 'Numéro mis au repos 48 h pour le protéger.',
  whatsapp_ralentir: 'Envois ralentis de moitié sur un numéro pendant 24 h.',
  whatsapp_sans_nouveaux: 'WhatsApp bloque les nouveaux contacts sur un numéro.',
  whatsapp_bascule: 'Des premiers contacts sont passés sur un autre numéro.',
  whatsapp_envoi_incertain: 'Un message n’a peut-être pas été envoyé (coupure).',
  whatsapp_lid_inconnu: 'Un message attend : numéro caché par WhatsApp, pas encore retrouvé.',
  humain_requis: 'Une conversation attend un humain.',
  annulations_en_serie: 'Plusieurs commandes annulées en peu de temps.',
  transcription_plafond: 'Plafond de transcription des vocaux atteint pour aujourd’hui.',
}

const POINT: Record<Alerte['gravite'], string> = {
  urgent: 'bg-neg',
  important: 'bg-warn',
  normal: 'bg-brand',
}

export function lienAlerte(a: Pick<Alerte, 'type' | 'objet_type' | 'objet_id'>): string {
  if (a.objet_type === 'conversation' && a.objet_id) return `/conversations?c=${a.objet_id}`
  if (a.objet_type === 'commande' && a.objet_id) return `/commandes/${a.objet_id}`
  if (a.objet_type === 'numero_whatsapp') return '/whatsapp'
  if (a.type === 'annulations_en_serie') return '/commandes'
  if (a.type === 'transcription_plafond') return '/parametres'
  return '/'
}

function texte(a: Alerte) {
  const base = TEXTES[a.type] ?? 'Une alerte à regarder.'
  const nombre = a.details['nombre']
  const fois = a.details['fois']
  if (a.type === 'annulations_en_serie' && typeof nombre === 'number')
    return `${nombre} commandes annulées en moins d’une heure.`
  return typeof fois === 'number' && fois > 1 ? `${base} (${fois} fois)` : base
}

export function Cloche() {
  const { peut } = useSession()
  const visible = peut('commandes.voir')
  const cloche = useDonnees<Reponse>(visible ? '/alertes' : null)
  const { recharger } = cloche
  const { envoyer } = useEnvoi()
  const [ouverte, setOuverte] = useState(false)
  const nav = useNavigate()
  useEffect(() => {
    if (!visible) return
    const t = window.setInterval(recharger, 30_000)
    return () => window.clearInterval(t)
  }, [visible, recharger])
  if (!visible) return null
  const alertes = cloche.donnees?.alertes ?? []
  const nonVues = cloche.donnees?.non_vues ?? 0

  const ouvrir = () => {
    setOuverte(!ouverte)
    if (!ouverte && nonVues > 0)
      window.setTimeout(
        () => void envoyer('/alertes/vues', { methode: 'POST' }).then(recharger),
        1500,
      )
  }
  const regler = async (a: Alerte) => {
    if (await envoyer(`/alertes/${a.id}/reglee`, { methode: 'POST' })) recharger()
  }

  return (
    <div className="relative">
      <button
        aria-label="Notifications"
        onClick={ouvrir}
        className="relative flex h-10 w-10 items-center justify-center rounded-[10px] border border-line bg-surface hover:bg-surface2"
      >
        <Bell size={17} />
        {nonVues > 0 && (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[10.5px] font-bold text-white">
            {nonVues}
          </span>
        )}
      </button>
      {ouverte && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOuverte(false)} />
          <div className="absolute right-0 z-40 mt-2 w-[340px] overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
            <div className="border-b border-line px-4 py-3 text-sm font-semibold">
              Notifications
            </div>
            <div className="max-h-[360px] overflow-y-auto">
              {alertes.length === 0 && (
                <p className="px-4 py-6 text-center text-[13px] text-muted">Rien à signaler.</p>
              )}
              {alertes.map((a) => (
                <div key={a.id} className="flex items-start border-b border-line hover:bg-surface2">
                  <button
                    onClick={() => {
                      nav(lienAlerte(a))
                      setOuverte(false)
                    }}
                    className="flex flex-1 gap-3 px-4 py-3 text-left"
                  >
                    <span
                      className={cx(
                        'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                        a.vue_le ? 'bg-line' : POINT[a.gravite],
                      )}
                    />
                    <span className="flex flex-col gap-0.5">
                      <span className="text-[13px]">{texte(a)}</span>
                      <span className="text-[11.5px] text-muted">{ago(Date.parse(a.cree_le))}</span>
                    </span>
                  </button>
                  <button
                    aria-label="Marquer réglée"
                    title="Réglée"
                    onClick={() => void regler(a)}
                    className="m-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-ink"
                  >
                    <Check size={15} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
