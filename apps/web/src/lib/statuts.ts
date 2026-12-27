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

export const STATUTS: Record<Statut, { label: string; cls: string; dot: string }> = {
  nouvelle: {
    label: 'Nouvelle',
    cls: 'text-slate-600 bg-slate-500/10 dark:text-slate-300',
    dot: 'bg-slate-400',
  },
  contactee: {
    label: 'Contactée',
    cls: 'text-blue-700 bg-blue-500/10 dark:text-blue-300',
    dot: 'bg-blue-500',
  },
  discussion: {
    label: 'En discussion',
    cls: 'text-violet-700 bg-violet-500/10 dark:text-violet-300',
    dot: 'bg-violet-500',
  },
  a_traiter: {
    label: 'À traiter',
    cls: 'text-fuchsia-700 bg-fuchsia-500/10 dark:text-fuchsia-300',
    dot: 'bg-fuchsia-500',
  },
  confirmee: {
    label: 'Confirmée',
    cls: 'text-emerald-700 bg-emerald-500/10 dark:text-emerald-300',
    dot: 'bg-emerald-500',
  },
  reportee: {
    label: 'Reportée',
    cls: 'text-amber-700 bg-amber-500/10 dark:text-amber-300',
    dot: 'bg-amber-500',
  },
  injoignable: {
    label: 'Injoignable',
    cls: 'text-orange-700 bg-orange-500/10 dark:text-orange-300',
    dot: 'bg-orange-500',
  },
  annulee: {
    label: 'Annulée',
    cls: 'text-red-700 bg-red-500/10 dark:text-red-300',
    dot: 'bg-red-500',
  },
  envoyee: {
    label: 'Envoyée 3PL',
    cls: 'text-cyan-700 bg-cyan-500/10 dark:text-cyan-300',
    dot: 'bg-cyan-500',
  },
  en_livraison: {
    label: 'En livraison',
    cls: 'text-sky-700 bg-sky-500/10 dark:text-sky-300',
    dot: 'bg-sky-500',
  },
  livree: {
    label: 'Livrée',
    cls: 'text-teal-700 bg-teal-500/10 dark:text-teal-300',
    dot: 'bg-teal-500',
  },
  refusee: {
    label: 'Refusée',
    cls: 'text-rose-700 bg-rose-500/10 dark:text-rose-300',
    dot: 'bg-rose-500',
  },
  liste_attente: {
    label: 'Liste d’attente',
    cls: 'text-yellow-800 bg-yellow-400/20 dark:text-yellow-200',
    dot: 'bg-yellow-400',
  },
}

// Ordre d'affichage des statuts (prototype).
export const STATUTS_ORDRE: Statut[] = [
  'nouvelle',
  'contactee',
  'discussion',
  'a_traiter',
  'confirmee',
  'reportee',
  'liste_attente',
  'injoignable',
  'annulee',
  'envoyee',
  'en_livraison',
  'livree',
  'refusee',
]

// Motifs (section 3.7), mêmes codes que l'API (konfirm_db.commandes.MOTIFS).
export const MOTIFS: Record<string, string> = {
  pas_reponse: 'Pas de réponse',
  sans_whatsapp: 'Numéro sans WhatsApp',
  numero_invalide: 'Numéro invalide',
  pas_commande: 'N’a pas commandé',
  prix: 'Prix contesté',
  change_avis: 'A changé d’avis',
  doublon: 'Doublon',
  hors_zone: 'Adresse hors zone',
  absent: 'Absent à la livraison',
  refus_porte: 'Refus à la porte',
  test_pas_interesse: 'Test : ne veut pas attendre',
  liste_noire: 'Numéro en liste noire',
  annulee_sur_shopify: 'Annulée sur Shopify',
}

// Statuts pour lesquels il faut dire pourquoi (comme l'API).
export const MOTIF_OBLIGATOIRE: Statut[] = ['annulee', 'refusee', 'injoignable']
