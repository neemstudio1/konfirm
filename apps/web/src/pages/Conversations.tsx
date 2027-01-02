// Boîte commune (J10) : toutes les conversations WhatsApp, reprise en main par un humain,
// vocaux transcrits, positions GPS sur une mini-carte. Portée de
// prototype/source/src/pages/Conversations.tsx et components/Chat.tsx. Une réponse humaine passe
// par la même file anti-blocage que l'agent : l'API la met en file, elle part à son heure.
import {
  Bot,
  CheckCheck,
  Clock,
  ExternalLink,
  MapPin,
  Mic,
  Search,
  Send,
  Sparkles,
  TriangleAlert,
  UserRound,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button, Card, PageHeader, Seg, StatusBadge, ago, cx, hm, initials } from '../components/ui'
import { Chargement, MessageErreur, useDonnees, useEnvoi } from '../lib/donnees'
import { useSession } from '../lib/session'
import type { Statut } from '../lib/statuts'
import { useToast } from '../lib/toast'

type Filtre = 'toutes' | 'non_lues' | 'humain' | 'agent'
type Ligne = {
  id: string
  non_lu: boolean
  reprise_en_main: boolean
  attend_humain: boolean
  client: string | null
  telephone: string | null
  stop: boolean
  numero: string
  boutique: string
  commande: string | null
  statut: Statut | null
  dernier_auteur: string | null
  dernier_type: string | null
  dernier_texte: string | null
  dernier_le: string | null
}
type Message = {
  id: string
  auteur: 'client' | 'agent' | 'humain' | 'systeme'
  type: string
  texte: string | null
  transcription: string | null
  latitude: string | null
  longitude: string | null
  duree_s: number | null
  statut_envoi: string | null
  cree_le: string
  envoye_le: string | null
  prevu_le: string | null
}
type Fiche = {
  conversation: {
    id: string
    client: string | null
    telephone: string | null
    stop: boolean
    numero: string
    numero_supprime: boolean
    boutique: string
    reprise_en_main: boolean
    attend_humain: boolean
    non_lu: boolean
  }
  messages: Message[]
  commande: {
    id: string
    numero: string | null
    statut: Statut
    motif: string | null
    montant: number
    unites: number
    ville: string | null
    produit: string
  } | null
  notes: { id: string; texte: string; cree_le: string; auteur: string | null }[]
}

const FILTRES: [Filtre, string][] = [
  ['toutes', 'Toutes'],
  ['non_lues', 'Non lues'],
  ['humain', 'Humain requis'],
  ['agent', 'Agent actif'],
]
const RAPIDES = [
  'Bonjour, tu confirmes ta commande pour aujourd’hui ?',
  'Tu peux partager ta position pour le livreur ?',
  'Le livreur va t’appeler dans l’heure.',
  'Quelle date t’arrange pour la livraison ?',
]
const ONDE = [30, 55, 80, 45, 70, 95, 60, 40, 75, 50, 85, 35, 65, 90, 45, 70, 30, 55, 40, 25]
const F = (n: number) => `${n.toLocaleString('fr-FR')} F`
const date = (d: string | null) => (d ? Date.parse(d) : 0)

function apercu(l: Ligne) {
  const qui =
    l.dernier_auteur === 'agent' || l.dernier_auteur === 'systeme'
      ? 'Agent : '
      : l.dernier_auteur === 'humain'
        ? 'Toi : '
        : ''
  const quoi =
    l.dernier_type === 'vocal' && !l.dernier_texte
      ? 'Message vocal'
      : l.dernier_type === 'position'
        ? 'Position partagée'
        : l.dernier_type === 'media'
          ? 'Photo ou fichier'
          : (l.dernier_texte ?? '')
  return qui + quoi
}

export default function Conversations() {
  const [filtre, setFiltre] = useState<Filtre>('toutes')
  const [q, setQ] = useState('')
  const [params, setParams] = useSearchParams()
  const liste = useDonnees<Ligne[]>('/conversations', { filtre })
  const { recharger } = liste
  // Pas encore de temps réel : la liste se relit toutes les 15 s.
  useEffect(() => {
    const t = window.setInterval(recharger, 15_000)
    return () => window.clearInterval(t)
  }, [recharger])
  const lignes = useMemo(
    () =>
      (liste.donnees ?? []).filter(
        (l) =>
          !q ||
          `${l.client ?? ''} ${l.telephone ?? ''} ${l.commande ?? ''}`
            .toLowerCase()
            .includes(q.toLowerCase()),
      ),
    [liste.donnees, q],
  )
  const courante = params.get('c') ?? lignes[0]?.id ?? null

  return (
    <>
      <PageHeader
        title="Conversations"
        sub="Tous les échanges WhatsApp de l’agent. Reprends la main quand tu veux."
        right={<Seg value={filtre} onChange={setFiltre} items={FILTRES} />}
      />
      <MessageErreur texte={liste.erreur} />
      <div className="grid items-stretch gap-4 lg:grid-cols-[340px_minmax(0,1fr)_300px]">
        <Card className="flex max-h-[78vh] flex-col overflow-hidden">
          <label className="m-3 flex h-10 items-center gap-2 rounded-[10px] border border-line px-3 text-muted">
            <Search size={15} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Chercher un client…"
              aria-label="Chercher un client"
              className="flex-1 bg-transparent text-[13px] text-ink outline-none"
            />
          </label>
          <div className="flex-1 overflow-y-auto border-t border-line">
            {!liste.donnees && !liste.erreur && <Chargement />}
            {liste.donnees && lignes.length === 0 && (
              <p className="p-6 text-center text-[13px] text-muted">Aucune conversation.</p>
            )}
            {lignes.map((l) => (
              <button
                key={l.id}
                onClick={() => setParams({ c: l.id })}
                className={cx(
                  'flex w-full gap-2.5 border-b border-line px-4 py-3 text-left hover:bg-surface2',
                  courante === l.id && 'bg-brandsoft',
                )}
              >
                <span className="relative">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brandsoft text-xs font-bold text-brandink">
                    {initials(l.client ?? l.telephone ?? '?')}
                  </span>
                  {l.non_lu && (
                    <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-surface bg-brand" />
                  )}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex justify-between gap-2">
                    <b className={cx('text-[13px]', l.non_lu ? 'font-bold' : 'font-semibold')}>
                      {l.client ?? l.telephone ?? 'Client'}
                    </b>
                    {l.dernier_le && (
                      <span className="text-[11px] text-muted">{ago(date(l.dernier_le))}</span>
                    )}
                  </span>
                  <span className="truncate text-xs text-muted">{apercu(l)}</span>
                  <span className="flex flex-wrap items-center gap-1.5">
                    {l.statut && <StatusBadge s={l.statut} className="px-2 py-0.5 text-[11px]" />}
                    {(l.reprise_en_main || l.attend_humain) && (
                      <span className="text-[11px] font-semibold text-accent">
                        {l.attend_humain ? 'Humain requis' : 'Humain'}
                      </span>
                    )}
                    {l.stop && <span className="text-[11px] font-semibold text-neg">STOP</span>}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </Card>
        {courante ? (
          // Une clé par conversation : le brouillon et l'erreur ne suivent pas au changement.
          <Conversation key={courante} id={courante} onChange={recharger} />
        ) : (
          <Card className="p-10 text-center text-muted lg:col-span-2">Aucune conversation.</Card>
        )}
      </div>
    </>
  )
}

function Conversation({ id, onChange }: { id: string; onChange: () => void }) {
  const { peut } = useSession()
  const toast = useToast()
  const gerer = peut('commandes.gerer')
  const fiche = useDonnees<Fiche>(`/conversations/${id}`)
  const { recharger } = fiche
  const { envoyer, enCours, erreur } = useEnvoi()
  const [brouillon, setBrouillon] = useState('')
  const fil = useRef<HTMLDivElement>(null)
  const f = fiche.donnees
  useEffect(() => {
    const t = window.setInterval(recharger, 5_000)
    return () => window.clearInterval(t)
  }, [recharger])
  // Descend au dernier message, dans la zone des messages seulement. Pas de scrollIntoView :
  // il fait défiler toute la page, et Chrome renvoie une promesse que React prendrait pour un
  // nettoyage (l'écran entier tombait au changement de conversation).
  useEffect(() => {
    const el = fil.current
    if (el) el.scrollTop = el.scrollHeight
  }, [f?.messages.length, id])
  const nonLu = f?.conversation.non_lu
  useEffect(() => {
    if (nonLu && gerer) void envoyer(`/conversations/${id}/lu`, { methode: 'POST' }).then(onChange)
  }, [nonLu, gerer, id, envoyer, onChange])

  if (!f)
    return (
      <Card className="lg:col-span-2">
        {fiche.erreur ? <MessageErreur texte={fiche.erreur} /> : <Chargement />}
      </Card>
    )
  const c = f.conversation
  // STOP ou numéro supprimé : la conversation se lit, mais plus personne n'y écrit.
  const fermee = c.stop || c.numero_supprime

  const reprendre = async (oui: boolean) => {
    if (await envoyer(`/conversations/${id}/reprise`, { methode: 'POST', corps: { oui } })) {
      toast(oui ? 'Tu as repris la main : l’agent se tait' : 'Conversation rendue à l’agent')
      recharger()
      onChange()
    }
  }
  const repondre = async (texte: string) => {
    if (!texte.trim()) return
    if (!c.reprise_en_main) await reprendre(true) // écrire ici te donne la main
    const ok = await envoyer(`/conversations/${id}/messages`, {
      methode: 'POST',
      corps: { texte: texte.trim() },
    })
    if (ok) {
      setBrouillon('')
      toast('Message en file : il part à l’heure permise par la protection anti-blocage')
      window.setTimeout(recharger, 1500)
    }
  }

  return (
    <>
      <Card className="flex max-h-[78vh] min-w-0 flex-col overflow-hidden">
        <div className="flex flex-wrap items-center gap-2.5 border-b border-line px-5 py-3.5">
          <div className="flex flex-1 flex-col">
            <b className="text-[15px]">{c.client ?? c.telephone ?? 'Client'}</b>
            <span className="text-xs text-muted">
              {c.telephone ?? 'numéro caché'} · {c.boutique} · numéro {c.numero}
            </span>
          </div>
          {f.commande && <StatusBadge s={f.commande.statut} />}
          {gerer && !fermee && (
            <Button
              onClick={() => void reprendre(!c.reprise_en_main)}
              className={cx(c.reprise_en_main && 'border-accent text-accent')}
            >
              {c.reprise_en_main ? (
                <>
                  <Bot size={15} />
                  Rendre à l’agent
                </>
              ) : (
                <>
                  <UserRound size={15} />
                  Reprendre la main
                </>
              )}
            </Button>
          )}
        </div>
        <div
          ref={fil}
          className="flex min-h-[300px] flex-1 flex-col gap-2.5 overflow-y-auto bg-surface2/60 p-4"
        >
          {f.messages.map((m) => (
            <Bulle key={m.id} m={m} />
          ))}
        </div>
        <div className="flex flex-col gap-2 border-t border-line p-3">
          <MessageErreur texte={erreur} />
          {c.stop ? (
            <span className="flex items-center gap-2 text-xs text-neg">
              <TriangleAlert size={14} />
              Ce client a demandé STOP : plus aucun message, sur aucun numéro.
            </span>
          ) : c.numero_supprime ? (
            <span className="flex items-center gap-2 text-xs text-muted">
              <TriangleAlert size={14} />
              Le numéro de cette conversation a été supprimé : elle se lit seulement.
            </span>
          ) : (
            <span className="flex items-center gap-2 text-xs text-muted">
              {c.reprise_en_main ? (
                <>
                  <UserRound size={14} className="text-accent" />
                  Tu as la main : l’agent est en pause sur cette conversation.
                </>
              ) : (
                <>
                  <Sparkles size={14} className="text-brandink" />
                  L’agent IA répond automatiquement. Écrire ici te donne la main.
                </>
              )}
            </span>
          )}
          {gerer && !fermee && (
            <>
              <div className="flex flex-wrap gap-1.5">
                {RAPIDES.map((r) => (
                  <button
                    key={r}
                    onClick={() => void repondre(r)}
                    className="rounded-full border border-line px-2.5 py-1 text-[11.5px] text-muted hover:border-brand hover:text-ink"
                  >
                    {r.slice(0, 38)}…
                  </button>
                ))}
              </div>
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  void repondre(brouillon)
                }}
              >
                {/* Une seule ligne : un long texte défile dedans. Pas de limite de longueur. */}
                <input
                  value={brouillon}
                  onChange={(e) => setBrouillon(e.target.value)}
                  placeholder="Écrire au client sur WhatsApp…"
                  aria-label="Message"
                  className="h-11 min-w-0 flex-1 rounded-[10px] border border-line bg-surface px-3 text-[13px] outline-none focus:border-brand"
                />
                <Button
                  variant="primary"
                  className="h-11 shrink-0"
                  type="submit"
                  disabled={enCours}
                >
                  <Send size={15} />
                  Envoyer
                </Button>
              </form>
            </>
          )}
        </div>
      </Card>
      <Card className="flex flex-col gap-3 p-4 lg:max-h-[78vh] lg:overflow-y-auto">
        <span className="text-[13px] font-semibold">Commande</span>
        {f.commande ? (
          <>
            <div className="flex flex-col gap-1 rounded-xl bg-surface2 p-3 text-[13px]">
              <span className="font-semibold">
                {f.commande.produit} × {f.commande.unites}
              </span>
              <span className="text-muted">{c.boutique}</span>
              <span className="flex items-center justify-between pt-1">
                <span className="text-xs text-muted">{f.commande.ville ?? ''}</span>
                <b>{F(f.commande.montant)}</b>
              </span>
            </div>
            <span className="text-[13px] font-semibold">Notes</span>
            {f.notes.length === 0 ? (
              <span className="text-xs text-muted">Aucune note sur cette commande.</span>
            ) : (
              f.notes.map((n) => (
                <div key={n.id} className="rounded-xl border border-line p-2.5 text-[12.5px]">
                  {n.texte}
                  <span className="block pt-1 text-[11px] text-muted">
                    {n.auteur ?? 'Équipe'} · {ago(date(n.cree_le))}
                  </span>
                </div>
              ))
            )}
            <Link
              to={`/commandes/${f.commande.id}`}
              className="inline-flex items-center gap-1 text-[13px] font-medium text-brandink hover:underline"
            >
              <ExternalLink size={14} />
              Ouvrir la fiche complète
            </Link>
          </>
        ) : (
          <span className="text-xs text-muted">Aucune commande en cours pour ce client.</span>
        )}
      </Card>
    </>
  )
}

function Bulle({ m }: { m: Message }) {
  const nous = m.auteur !== 'client'
  const quand = date(m.envoye_le ?? m.cree_le)
  return (
    <div
      className={cx(
        'flex max-w-[84%] flex-col gap-2 px-3 py-2.5',
        nous
          ? 'self-end rounded-[14px] rounded-br-[4px] bg-brand text-white'
          : 'self-start rounded-[14px] rounded-bl-[4px] border border-line bg-surface',
      )}
    >
      {m.type === 'vocal' && (
        <>
          <div className="flex items-center gap-2">
            <Mic size={15} />
            <div aria-hidden className="flex items-center gap-[2px]">
              {ONDE.map((v, i) => (
                <span
                  key={i}
                  className="w-[3px] rounded-sm bg-muted"
                  style={{ height: v * 0.18 }}
                />
              ))}
            </div>
            {m.duree_s !== null && <span className="text-[11.5px] text-muted">{m.duree_s} s</span>}
          </div>
          <span className="text-[10.5px] font-bold text-brandink">
            {m.transcription ? 'TRANSCRIPTION AUTOMATIQUE' : 'MESSAGE VOCAL'}
          </span>
          <span className="text-[13px] leading-[1.45]">
            {m.transcription ?? 'Pas de transcription : écoute-le sur ton téléphone.'}
          </span>
        </>
      )}
      {m.type === 'position' && m.latitude && m.longitude && (
        <MiniCarte lat={Number(m.latitude)} lon={Number(m.longitude)} />
      )}
      {m.type === 'media' && (
        <span className="text-[13px] text-muted">
          Photo ou fichier reçu : à voir sur ton téléphone.
        </span>
      )}
      {m.texte && <span className="whitespace-pre-line text-[13px] leading-[1.45]">{m.texte}</span>}
      <span
        className={cx('flex items-center gap-1 text-[10.5px]', nous ? 'opacity-80' : 'text-muted')}
      >
        {(m.auteur === 'agent' || m.auteur === 'systeme') && (
          <>
            <Bot size={11} />
            Agent IA ·
          </>
        )}
        {m.auteur === 'humain' && (
          <>
            <UserRound size={11} />
            Équipe ·
          </>
        )}{' '}
        {nous && m.prevu_le && !m.envoye_le ? (
          <>
            <Clock size={11} />
            prévu à {hm(date(m.prevu_le))}
          </>
        ) : (
          hm(quand)
        )}
        {nous && m.statut_envoi === 'echec' && ' · non envoyé'}
        {nous && (m.statut_envoi === 'livre' || m.statut_envoi === 'lu') && (
          <CheckCheck size={12} aria-label={m.statut_envoi === 'lu' ? 'Lu' : 'Livré'} />
        )}
      </span>
    </div>
  )
}

// Mini-carte : une vignette OpenStreetMap et un lien pour ouvrir l'itinéraire.
function MiniCarte({ lat, lon }: { lat: number; lon: number }) {
  const d = 0.004
  const cadre = `${lon - d},${lat - d},${lon + d},${lat + d}`
  return (
    <div className="flex flex-col gap-1.5">
      <span className="flex items-center gap-1.5 text-xs font-semibold text-brandink">
        <MapPin size={14} />
        Position GPS partagée
      </span>
      <iframe
        title="Position du client"
        className="h-36 w-64 max-w-full rounded-lg border border-line"
        loading="lazy"
        src={`https://www.openstreetmap.org/export/embed.html?bbox=${cadre}&layer=mapnik&marker=${lat},${lon}`}
      />
      <a
        className="text-xs font-medium underline"
        href={`https://www.google.com/maps?q=${lat},${lon}`}
        target="_blank"
        rel="noreferrer"
      >
        Ouvrir l’itinéraire
      </a>
    </div>
  )
}
