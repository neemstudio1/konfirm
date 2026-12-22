// Menu, raccourcis, sous-onglets et routes V1 (CLAUDE.md, section 7.1).
// Porté de prototype/source/src/components/Layout.tsx. Non créés : /appels (phase 2),
// /relances et /formulaires (hors de la liste de J02).
import {
  ClipboardPen,
  FlaskConical,
  HeartPulse,
  LayoutDashboard,
  LifeBuoy,
  MessageCircle,
  Package,
  Ship,
  ShoppingCart,
  Sparkles,
  Store,
  Sunrise,
  Flame,
  TrendingUp,
  Truck,
  Users,
  UsersRound,
  Wallet,
  type LucideIcon,
} from 'lucide-react'

export type Lien = { to: string; l: string; i: LucideIcon; match?: RegExp }

export const NAV: { group: string; items: Lien[] }[] = [
  {
    group: 'Pilotage',
    items: [
      { to: '/journee', l: 'Ta journée', i: Sunrise, match: /^\/journee/ },
      {
        to: '/',
        l: 'Tableau de bord',
        i: LayoutDashboard,
        match: /^\/($|observatoire|rapports|statistiques)/,
      },
      { to: '/sante', l: 'Santé du business', i: HeartPulse },
      { to: '/finances', l: 'Finances', i: Wallet, match: /^\/(finances|comptes)/ },
      { to: '/pub', l: 'Publicité et fatigue', i: Flame },
      {
        to: '/previsions',
        l: 'Prévisions et objectifs',
        i: TrendingUp,
        match: /^\/(previsions|objectifs)/,
      },
    ],
  },
  {
    group: 'Ventes',
    items: [
      {
        to: '/commandes',
        l: 'Commandes',
        i: ShoppingCart,
        match: /^\/(commandes|a-traiter|performance|analyse)/,
      },
      { to: '/conversations', l: 'Conversations', i: MessageCircle },
      { to: '/livraisons', l: 'Livraisons', i: Truck },
      { to: '/clients', l: 'Clients', i: Users },
    ],
  },
  {
    group: 'Produits',
    items: [
      { to: '/tests', l: 'Tests produits', i: FlaskConical, match: /^\/tests/ },
      { to: '/produits', l: 'Catalogue', i: Package, match: /^\/(produits|matrice)/ },
      { to: '/stock', l: 'Stock et expéditions', i: Ship, match: /^\/(stock|expeditions)/ },
    ],
  },
  {
    group: 'Configuration',
    items: [
      {
        to: '/boutiques',
        l: 'Boutiques et marchés',
        i: Store,
        match: /^\/(boutiques|marches|agences|transitaires)/,
      },
      { to: '/whatsapp', l: 'WhatsApp', i: MessageCircle, match: /^\/whatsapp/ },
      { to: '/agent', l: 'Agent IA', i: Sparkles },
      {
        to: '/equipe',
        l: 'Équipe et paramètres',
        i: UsersRound,
        match: /^\/(equipe|parametres|integrations)/,
      },
    ],
  },
  { group: 'Aide', items: [{ to: '/aide', l: 'Aide et tutoriel', i: LifeBuoy, match: /^\/aide/ }] },
]

export const QUICK: Lien[] = [
  { to: '/', l: 'Tableau de bord', i: LayoutDashboard },
  { to: '/a-traiter', l: 'Commandes à traiter', i: ShoppingCart },
  { to: '/tests', l: 'Tests produits', i: FlaskConical },
  { to: '/sante', l: 'Santé du business', i: HeartPulse },
]

export const SAISIE: Lien = { to: '/saisie', l: 'Saisie de la semaine', i: ClipboardPen }

// Sous-onglets : plusieurs pages proches derrière une seule entrée du menu.
export const TABS: { match: RegExp; tabs: [string, string][] }[] = [
  {
    match: /^\/journee/,
    tabs: [
      ['/journee', 'Ta journée'],
      ['/journee/tableau', 'Tableau des actions'],
    ],
  },
  {
    match: /^\/whatsapp/,
    tabs: [
      ['/whatsapp', 'Numéros'],
      ['/whatsapp/copilote', 'Copilote du matin'],
    ],
  },
  {
    match: /^\/aide/,
    tabs: [
      ['/aide', 'Bien démarrer'],
      ['/aide/ecrans', 'Guide des écrans'],
      ['/aide/lexique', 'Les mots de Konfirm'],
    ],
  },
  {
    match: /^\/($|observatoire|rapports|statistiques)$/,
    tabs: [
      ['/', 'Vue d’ensemble'],
      ['/statistiques', 'Statistiques des commandes'],
      ['/observatoire', 'Par pays'],
      ['/rapports', 'Rapport de la semaine'],
    ],
  },
  {
    match: /^\/saisie/,
    tabs: [
      ['/saisie', 'Pub par produit'],
      ['/saisie/frais', 'Frais de la semaine'],
      ['/saisie/reversements', 'Reversements des agences'],
    ],
  },
  {
    match: /^\/(finances|comptes)/,
    tabs: [
      ['/finances', 'Vue d’ensemble'],
      ['/finances/rentabilite', 'Rentabilité par produit'],
      ['/finances/mouvements', 'Entrées et sorties'],
      ['/comptes', 'Comptes'],
      ['/finances/regles', 'Comment l’argent bouge'],
    ],
  },
  {
    match: /^\/tests/,
    tabs: [
      ['/tests', 'Tests'],
      ['/tests/winrate', 'Win rate et analyses'],
    ],
  },
  {
    match: /^\/(previsions|objectifs)/,
    tabs: [
      ['/previsions', 'Prévisions'],
      ['/objectifs', 'Objectifs et paliers'],
    ],
  },
  {
    match: /^\/(commandes|a-traiter|performance|analyse)$/,
    tabs: [
      ['/commandes', 'Toutes les commandes'],
      ['/a-traiter', 'À traiter'],
      ['/performance', 'Performance par marché'],
      ['/analyse', 'Créas et produits'],
    ],
  },
  {
    match: /^\/(produits|matrice)$/,
    tabs: [
      ['/produits', 'Cartes produits'],
      ['/matrice', 'Matrice produit × pays'],
    ],
  },
  {
    match: /^\/(stock|expeditions)/,
    tabs: [
      ['/stock', 'Stock'],
      ['/expeditions', 'Achats et expéditions'],
      ['/stock/reappro', 'Planificateur de réappro'],
    ],
  },
  {
    match: /^\/(boutiques|marches|agences|transitaires)/,
    tabs: [
      ['/boutiques', 'Boutiques'],
      ['/marches', 'Marchés et coûts'],
      ['/agences', 'Agences de livraison'],
      ['/transitaires', 'Transitaires'],
    ],
  },
  {
    match: /^\/(equipe|parametres|integrations)/,
    tabs: [
      ['/equipe', 'Équipe'],
      ['/parametres', 'Paramètres'],
      ['/integrations', 'Intégrations'],
    ],
  },
]

// Toutes les routes V1, avec le titre de la page et le module qui la construira.
export const ROUTES: { path: string; titre: string; module: string }[] = [
  { path: '/journee', titre: 'Ta journée', module: 'M13' },
  { path: '/journee/tableau', titre: 'Tableau des actions', module: 'M13' },
  { path: '/', titre: 'Tableau de bord', module: 'M12' },
  { path: '/statistiques', titre: 'Statistiques des commandes', module: 'M12' },
  { path: '/observatoire', titre: 'Par pays', module: 'M12' },
  { path: '/rapports', titre: 'Rapport de la semaine', module: 'M12' },
  { path: '/sante', titre: 'Santé du business', module: 'M12' },
  { path: '/pub', titre: 'Publicité et fatigue', module: 'M12' },
  { path: '/previsions', titre: 'Prévisions', module: 'M12' },
  { path: '/objectifs', titre: 'Objectifs et paliers', module: 'M12' },
  { path: '/performance', titre: 'Performance par marché', module: 'M12' },
  { path: '/analyse', titre: 'Créas et produits', module: 'M12' },
  { path: '/finances', titre: 'Finances', module: 'M11' },
  { path: '/finances/rentabilite', titre: 'Rentabilité par produit', module: 'M11' },
  { path: '/finances/mouvements', titre: 'Entrées et sorties', module: 'M11' },
  { path: '/finances/regles', titre: 'Comment l’argent bouge', module: 'M11' },
  { path: '/comptes', titre: 'Comptes', module: 'M11' },
  { path: '/saisie', titre: 'Saisie de la semaine', module: 'M11' },
  { path: '/saisie/frais', titre: 'Frais de la semaine', module: 'M11' },
  { path: '/saisie/reversements', titre: 'Reversements des agences', module: 'M11' },
  { path: '/commandes', titre: 'Commandes', module: 'M3' },
  { path: '/commandes/:id', titre: 'Fiche commande', module: 'M3' },
  { path: '/a-traiter', titre: 'Commandes à traiter', module: 'M3' },
  { path: '/clients', titre: 'Clients', module: 'M3' },
  { path: '/conversations', titre: 'Conversations', module: 'M4' },
  { path: '/whatsapp', titre: 'WhatsApp', module: 'M4' },
  { path: '/whatsapp/copilote', titre: 'Copilote du matin', module: 'M13' },
  { path: '/agent', titre: 'Agent IA', module: 'M5' },
  { path: '/livraisons', titre: 'Livraisons', module: 'M7' },
  { path: '/agences', titre: 'Agences de livraison', module: 'M7' },
  { path: '/tests', titre: 'Tests produits', module: 'M8' },
  { path: '/tests/winrate', titre: 'Win rate et analyses', module: 'M8' },
  { path: '/produits', titre: 'Catalogue', module: 'M8' },
  { path: '/produits/:id', titre: 'Fiche produit', module: 'M8' },
  { path: '/matrice', titre: 'Matrice produit × pays', module: 'M8' },
  { path: '/stock', titre: 'Stock', module: 'M9' },
  { path: '/expeditions', titre: 'Achats et expéditions', module: 'M9' },
  { path: '/stock/reappro', titre: 'Planificateur de réappro', module: 'M9' },
  { path: '/transitaires', titre: 'Transitaires', module: 'M2' },
  { path: '/boutiques', titre: 'Boutiques', module: 'M2' },
  { path: '/marches', titre: 'Marchés et coûts', module: 'M2' },
  { path: '/equipe', titre: 'Équipe', module: 'M1' },
  { path: '/parametres', titre: 'Paramètres', module: 'M1' },
  { path: '/integrations', titre: 'Intégrations', module: 'M2' },
  { path: '/aide', titre: 'Bien démarrer', module: 'M16' },
  { path: '/aide/ecrans', titre: 'Guide des écrans', module: 'M16' },
  { path: '/aide/lexique', titre: 'Les mots de Konfirm', module: 'M16' },
]
