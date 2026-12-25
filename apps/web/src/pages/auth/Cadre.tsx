// Cadre commun des écrans de connexion : logo, titre, carte centrée.
import { Check } from 'lucide-react'

export function CadreAuth({
  titre,
  sous,
  children,
}: {
  titre: string
  sous?: string
  children: React.ReactNode
}) {
  return (
    <div className="flex min-h-full items-start justify-center bg-bg px-4 py-[8vh]">
      <div className="flex w-full max-w-[420px] flex-col gap-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-[38px] w-[38px] items-center justify-center rounded-[11px] bg-gold text-goldink">
            <Check size={20} strokeWidth={3} />
          </div>
          <span className="text-lg font-bold tracking-tight">Konfirm</span>
        </div>
        <div className="flex flex-col gap-1.5">
          <h1 className="text-[26px] font-bold leading-tight tracking-[-0.02em]">{titre}</h1>
          {sous && <p className="text-[13.5px] text-muted">{sous}</p>}
        </div>
        <div className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 shadow-card">
          {children}
        </div>
      </div>
    </div>
  )
}

export function BoutonGoogle({ onClick, enCours }: { onClick: () => void; enCours?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={enCours}
      className="flex h-11 items-center justify-center gap-2.5 rounded-[10px] border border-line bg-surface text-[13.5px] font-semibold hover:bg-surface2 disabled:opacity-50"
    >
      <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
        <path
          fill="#FFC107"
          d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
        />
        <path
          fill="#FF3D00"
          d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
        />
        <path
          fill="#4CAF50"
          d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
        />
        <path
          fill="#1976D2"
          d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
        />
      </svg>
      Continuer avec Google
    </button>
  )
}

export function Separateur() {
  return (
    <div className="flex items-center gap-3 text-[12px] text-muted">
      <span className="h-px flex-1 bg-line" />
      ou
      <span className="h-px flex-1 bg-line" />
    </div>
  )
}

export function Champ({ libelle, children }: { libelle: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-[13px] font-medium">
      {libelle}
      {children}
    </label>
  )
}

// Traduit les messages de Supabase Auth en français simple.
export function messageAuth(m: string | undefined): string {
  if (!m) return 'Une erreur est survenue. Réessaie.'
  const t = m.toLowerCase()
  if (t.includes('invalid login')) return 'E-mail ou mot de passe incorrect.'
  if (t.includes('email not confirmed'))
    return 'Confirme d’abord ton adresse : regarde l’e-mail que Konfirm t’a envoyé.'
  if (t.includes('already registered') || t.includes('already been registered'))
    return 'Un compte existe déjà avec cette adresse : connecte-toi.'
  if (t.includes('password') && (t.includes('least') || t.includes('short')))
    return 'Le mot de passe doit faire au moins 8 caractères.'
  if (t.includes('rate limit') || t.includes('too many'))
    return 'Trop d’essais d’affilée. Attends quelques minutes.'
  if (t.includes('same') && t.includes('password'))
    return 'Choisis un mot de passe différent de l’ancien.'
  return 'Une erreur est survenue. Réessaie.'
}

// Page où revenir après la connexion (une invitation en attente, par exemple).
const CLE_APRES = 'konfirm.apresConnexion'
export function retenirApres(chemin: string) {
  try {
    sessionStorage.setItem(CLE_APRES, chemin)
  } catch {
    // rien à faire
  }
}
export function prendreApres(): string {
  try {
    const c = sessionStorage.getItem(CLE_APRES)
    sessionStorage.removeItem(CLE_APRES)
    return c && c.startsWith('/') && !c.startsWith('//') ? c : '/'
  } catch {
    return '/'
  }
}
