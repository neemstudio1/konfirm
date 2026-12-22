// Statuts d'une commande (CLAUDE.md, section 3.7) et leur couleur à l'écran.
export type Statut =
  | 'nouvelle'
  | 'contactee'
  | 'discussion'
  | 'a_traiter'
  | 'confirmee'
  | 'reportee'
  | 'injoignable'
  | 'annulee'
  | 'envoyee'
  | 'en_livraison'
  | 'livree'
  | 'refusee'
  | 'liste_attente'

export const STATUTS: Record<Statut, { label: string; cls: string }> = {
  nouvelle: { label: 'Nouvelle', cls: 'text-slate-600 bg-slate-500/10 dark:text-slate-300' },
  contactee: { label: 'Contactée', cls: 'text-blue-700 bg-blue-500/10 dark:text-blue-300' },
  discussion: {
    label: 'En discussion',
    cls: 'text-violet-700 bg-violet-500/10 dark:text-violet-300',
  },
  a_traiter: {
    label: 'À traiter',
    cls: 'text-fuchsia-700 bg-fuchsia-500/10 dark:text-fuchsia-300',
  },
  confirmee: {
    label: 'Confirmée',
    cls: 'text-emerald-700 bg-emerald-500/10 dark:text-emerald-300',
  },
  reportee: { label: 'Reportée', cls: 'text-amber-700 bg-amber-500/10 dark:text-amber-300' },
  injoignable: {
    label: 'Injoignable',
    cls: 'text-orange-700 bg-orange-500/10 dark:text-orange-300',
  },
  annulee: { label: 'Annulée', cls: 'text-red-700 bg-red-500/10 dark:text-red-300' },
  envoyee: { label: 'Envoyée 3PL', cls: 'text-cyan-700 bg-cyan-500/10 dark:text-cyan-300' },
  en_livraison: { label: 'En livraison', cls: 'text-sky-700 bg-sky-500/10 dark:text-sky-300' },
  livree: { label: 'Livrée', cls: 'text-teal-700 bg-teal-500/10 dark:text-teal-300' },
  refusee: { label: 'Refusée', cls: 'text-rose-700 bg-rose-500/10 dark:text-rose-300' },
  liste_attente: {
    label: 'Liste d’attente',
    cls: 'text-yellow-800 bg-yellow-400/20 dark:text-yellow-200',
  },
}
