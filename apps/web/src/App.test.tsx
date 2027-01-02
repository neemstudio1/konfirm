import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, test } from 'vitest'
import { AppRoutes } from './App'
import type { Api } from './lib/api'
import { Contexte, type ContexteSession, type Droit } from './lib/session'
import { lienAlerte } from './components/cloche'
import { NAV, QUICK, ROUTES, SAISIE } from './navigation'

const TOUS: Droit[] = [
  'equipe.voir',
  'equipe.gerer',
  'organisation.modifier',
  'audit.voir',
  'organisation.supprimer',
  'configuration.voir',
  'configuration.modifier',
  'tresorerie.voir',
  'tresorerie.gerer',
]

// Fausse API : des listes vides, et les quelques objets attendus par les écrans.
const REPONSES: Record<string, unknown> = {
  '/moi': {
    profil: { email: 'awa@exemple.com', nom: 'Awa', langue: 'fr' },
    fournisseurs: ['google'],
  },
  '/organisations/courante': {
    organisation: { nom: 'Neem Shop', fuseau: 'Africa/Abidjan', debut_semaine: 3 },
    droits: TOUS,
  },
  '/config/reglages': { seuil_low: 15000, seuil_middle: 29900 },
  '/config/pays': [
    {
      code: 'CI',
      nom: "Côte d'Ivoire",
      devise: 'XOF',
      fuseau: 'Africa/Abidjan',
      indicatif: '+225',
      langue: 'fr',
      deja_cree: true,
    },
    {
      code: 'BJ',
      nom: 'Bénin',
      devise: 'XOF',
      fuseau: 'Africa/Porto-Novo',
      indicatif: '+229',
      langue: 'fr',
      deja_cree: false,
    },
    {
      code: 'FR',
      nom: 'France',
      devise: 'EUR',
      fuseau: 'Europe/Paris',
      indicatif: '+33',
      langue: 'fr',
      deja_cree: false,
    },
  ],
  '/config/marches': [
    {
      id: 'm1',
      code: 'CI',
      nom: "Côte d'Ivoire",
      actif: true,
      langue: 'fr',
      devise: 'XOF',
      taux_vers_xof: '1',
      fuseau: 'Africa/Abidjan',
      indicatif: '+225',
      villes: [],
    },
  ],
  '/config/agences': [
    {
      id: 'a1',
      marche_id: 'm1',
      marche: 'CI',
      nom: 'Rapido Express',
      type: 'agence',
      contact: null,
      delai_reversement_jours: 7,
      stockage_par_unite_mois: 0,
      livraison: 2000,
      colis_refuse: 1000,
      commission_pct: '3',
      frais_par_commande: 200,
      active: true,
    },
  ],
  '/config/couts-pays': [
    {
      marche_id: 'm1',
      code: 'CI',
      livraison: 2200,
      colis_refuse: 1000,
      commission_pct: '3',
      source: 'agence',
      agence_id: 'a1',
    },
  ],
}
const ETAPES_VIDES = Object.fromEntries(
  ['confirmer', 'relancer', 'route', 'livrees', 'perdues'].map((e) => [
    e,
    { commandes: 0, montant: 0, part: null },
  ]),
)
const COMMANDE = {
  id: 'c42',
  numero: '#1042',
  origine: 'shopify',
  statut: 'nouvelle',
  motif: null,
  montant: 15000,
  unites: 1,
  en_test: false,
  recue_le: '2026-12-27T10:00:00Z',
  livree_le: null,
  ville: 'Cocody',
  adresse: null,
  reprise_en_main: false,
  boutique_id: 'b1',
  boutique: 'Kola',
  produit: 'Crème',
  client: 'Awa',
  telephone: '+2250707123456',
  pays: 'CI',
  risque: 20,
  etiquettes: [],
}
REPONSES['/commandes'] = {
  commandes: [COMMANDE],
  total: 1,
  par_page: 30,
  trajet: { ...ETAPES_VIDES, confirmer: { commandes: 1, montant: 15000, part: '100.0' } },
  par_statut: { nouvelle: 1 },
  commandes_reelles: 1,
  tests: 0,
  etiquettes: { risque: 0, sans_reponse: 0, gros_panier: 0 },
  etapes: {
    confirmer: ['nouvelle', 'contactee', 'discussion', 'a_traiter'],
    relancer: ['injoignable', 'reportee', 'liste_attente'],
    route: ['confirmee', 'envoyee', 'en_livraison'],
    livrees: ['livree'],
    perdues: ['annulee', 'refusee'],
  },
}
REPONSES['/commandes/42'] = {
  ...COMMANDE,
  marche: { nom: "Côte d'Ivoire", fuseau: 'Africa/Abidjan' },
  historique: [
    {
      id: 'h1',
      ancien: null,
      nouveau: 'nouvelle',
      motif: null,
      par: 'import',
      cree_le: '2026-12-27T10:00:00Z',
      membre: null,
    },
  ],
  notes: [],
  autres_commandes: [],
}
REPONSES['/whatsapp/numeros'] = {
  numeros: [
    {
      id: 'n1',
      boutique_id: 'b1',
      boutique: 'Kola',
      libelle: 'Kola · Côte d’Ivoire',
      numero: '+2250700000099',
      mode: 'qr',
      statut: 'deconnecte',
      delai_min_s: 45,
      delai_max_s: 120,
      sante: 100,
      connecte_le: null,
      envoyes_aujourdhui: 0,
      en_file: 3,
      envoi: {
        age_jours: 5,
        palier: 1,
        palier_max: 7,
        prochain_palier_le: '2027-01-07T10:00:00Z',
        nouveaux_24h: 2,
        nouveaux_max: 5,
        par_heure_max: 5,
        restriction: { id: 'r1', type: 'arret', motif: 'erreur_401', fin: null },
      },
    },
  ],
  boutiques: [
    { id: 'b1', nom: 'Kola', connectes: 0 },
    { id: 'b2', nom: 'Lumio', connectes: 0 },
  ],
}
REPONSES['/conversations'] = [
  {
    id: 'c1',
    non_lu: true,
    reprise_en_main: false,
    attend_humain: true,
    client: 'Awa Koné',
    telephone: '+2250707123456',
    stop: false,
    numero: 'Kola CI',
    boutique: 'Kola',
    commande: '1042',
    statut: 'contactee',
    dernier_auteur: 'client',
    dernier_type: 'vocal',
    dernier_texte: 'Oui, livrez-moi demain',
    dernier_le: '2026-12-30T10:00:00Z',
  },
  {
    id: 'c2',
    non_lu: false,
    reprise_en_main: false,
    attend_humain: false,
    client: 'Bruno Mba',
    telephone: '+237690000000',
    stop: false,
    numero: 'Kola CM',
    boutique: 'Kola',
    commande: null,
    statut: null,
    dernier_auteur: 'client',
    dernier_type: 'texte',
    dernier_texte: 'Bonsoir',
    dernier_le: '2026-12-30T09:00:00Z',
  },
]
REPONSES['/conversations/c2'] = {
  conversation: {
    id: 'c2',
    client: 'Bruno Mba',
    telephone: '+237690000000',
    stop: false,
    numero: 'Kola CM',
    boutique: 'Kola',
    reprise_en_main: false,
    attend_humain: false,
    non_lu: false,
  },
  messages: [
    {
      id: 'm9',
      auteur: 'client',
      type: 'texte',
      texte: 'Bonsoir, c’est pour la montre',
      transcription: null,
      latitude: null,
      longitude: null,
      duree_s: null,
      statut_envoi: null,
      cree_le: '2026-12-30T09:00:00Z',
      envoye_le: null,
      prevu_le: null,
    },
  ],
  commande: null,
  notes: [],
}
REPONSES['/conversations/c1'] = {
  conversation: {
    id: 'c1',
    client: 'Awa Koné',
    telephone: '+2250707123456',
    stop: false,
    numero: 'Kola CI',
    boutique: 'Kola',
    reprise_en_main: false,
    attend_humain: true,
    non_lu: false,
  },
  messages: [
    {
      id: 'm1',
      auteur: 'agent',
      type: 'texte',
      texte: 'Bonjour Awa, tu confirmes ta commande ?',
      transcription: null,
      latitude: null,
      longitude: null,
      duree_s: null,
      statut_envoi: 'lu',
      cree_le: '2026-12-30T09:00:00Z',
      envoye_le: '2026-12-30T09:00:00Z',
      prevu_le: null,
    },
    {
      id: 'm2',
      auteur: 'client',
      type: 'vocal',
      texte: null,
      transcription: 'Oui, livrez-moi demain',
      latitude: null,
      longitude: null,
      duree_s: 6,
      statut_envoi: null,
      cree_le: '2026-12-30T09:05:00Z',
      envoye_le: null,
      prevu_le: null,
    },
    {
      id: 'm3',
      auteur: 'client',
      type: 'position',
      texte: null,
      transcription: null,
      latitude: '5.360000',
      longitude: '-4.008300',
      duree_s: null,
      statut_envoi: null,
      cree_le: '2026-12-30T09:06:00Z',
      envoye_le: null,
      prevu_le: null,
    },
  ],
  commande: {
    id: 'o1',
    numero: '1042',
    statut: 'contactee',
    motif: null,
    montant: 15000,
    unites: 1,
    ville: 'Cocody',
    produit: 'Crème éclat',
  },
  notes: [
    { id: 'n1', texte: 'Appeler après 18 h', cree_le: '2026-12-30T08:00:00Z', auteur: 'Idriss' },
  ],
}
REPONSES['/alertes'] = {
  alertes: [
    {
      id: 'a1',
      type: 'humain_requis',
      gravite: 'important',
      objet_type: 'conversation',
      objet_id: 'c1',
      details: {},
      vue_le: null,
      cree_le: '2026-12-30T09:10:00Z',
    },
    {
      id: 'a2',
      type: 'annulations_en_serie',
      gravite: 'important',
      objet_type: null,
      objet_id: null,
      details: { nombre: 6 },
      vue_le: null,
      cree_le: '2026-12-30T09:00:00Z',
    },
  ],
  non_vues: 2,
}
const fausseApi: Api = async <T,>(chemin: string) => (REPONSES[chemin] ?? []) as T

function contexte(p: Partial<ContexteSession> = {}): ContexteSession {
  const org = { id: 'o1', nom: 'Neem Shop', role: 'proprietaire' as const }
  return {
    pret: true,
    session: { user: { id: 'u1', email: 'awa@exemple.com' } } as Session,
    organisations: [org],
    organisation: org,
    droits: TOUS,
    supabase: null,
    api: fausseApi,
    peut: (d) => (p.droits ?? TOUS).includes(d),
    choisir: () => undefined,
    recharger: async () => undefined,
    deconnecter: async () => undefined,
    ...p,
  }
}

function ouvrir(chemin: string, session: Partial<ContexteSession> = {}) {
  return render(
    <Contexte.Provider value={contexte(session)}>
      <MemoryRouter initialEntries={[chemin]}>
        <AppRoutes />
      </MemoryRouter>
    </Contexte.Provider>,
  )
}
const titre = () => screen.getByRole('heading', { level: 1 }).textContent

beforeEach(() => {
  localStorage.clear()
  document.documentElement.classList.remove('dark')
})

describe('coquille', () => {
  test.each(ROUTES.map((r) => [r.path.replace(':id', '42'), r.titre]))(
    '%s affiche une page titrée « %s »',
    (chemin, t) => {
      ouvrir(chemin)
      expect(titre()).toBe(t)
    },
  )

  const LIENS = [...QUICK, SAISIE, ...NAV.flatMap((g) => g.items)]
  test.each(LIENS.map((l) => [l.l, l.to]))('le lien « %s » du menu ouvre %s', (_, to) => {
    ouvrir('/aide')
    const menu = screen.getAllByRole('complementary')[0]
    if (!menu) throw new Error('menu absent')
    const lien = within(menu)
      .getAllByRole('link')
      .find((a) => a.getAttribute('href') === to)
    if (!lien) throw new Error(`lien absent : ${to}`)
    fireEvent.click(lien)
    expect(titre()).toBe(ROUTES.find((r) => r.path === to)?.titre)
  })

  test('les pages hors V1 de J02 ne sont pas créées', () => {
    for (const chemin of ['/appels', '/relances', '/formulaires']) {
      const { unmount } = ouvrir(chemin)
      expect(titre()).toBe('Page introuvable')
      unmount()
    }
  })

  test('un sous-onglet mène à la page voisine', () => {
    ouvrir('/stock')
    fireEvent.click(screen.getByRole('link', { name: 'Achats et expéditions' }))
    expect(titre()).toBe('Achats et expéditions')
  })

  test('le mode sombre se bascule et reste mémorisé', () => {
    const premier = ouvrir('/')
    fireEvent.click(screen.getByRole('button', { name: 'Changer de thème' }))
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(localStorage.getItem('konfirm.theme')).toBe('sombre')
    premier.unmount()
    ouvrir('/')
    expect(
      screen.getByRole('button', { name: 'Changer de thème' }).getAttribute('aria-pressed'),
    ).toBe('true')
  })

  test('l’aide de l’en-tête renvoie au guide des écrans', () => {
    ouvrir('/commandes')
    fireEvent.click(screen.getByRole('button', { name: 'Aide sur cette page' }))
    fireEvent.click(screen.getByRole('link', { name: /Guide des écrans/ }))
    expect(titre()).toBe('Guide des écrans')
  })

  test('sur mobile, le bouton Menu ouvre le menu', () => {
    ouvrir('/')
    const avant = screen.getAllByRole('complementary').length
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    expect(screen.getAllByRole('complementary').length).toBe(avant + 1)
  })
})

describe('connexion et organisation', () => {
  test('sans session, toute page renvoie à la connexion, avec le bouton Google', () => {
    ouvrir('/equipe', { session: null, organisation: null, organisations: [] })
    expect(titre()).toBe('Content de te revoir')
    expect(screen.getByRole('button', { name: 'Continuer avec Google' })).toBeTruthy()
  })

  test('sans organisation, on arrive sur sa création', () => {
    ouvrir('/', { organisation: null, organisations: [] })
    expect(titre()).toBe('Bienvenue sur Konfirm')
  })

  test('l’inscription et le mot de passe oublié sont accessibles sans compte', () => {
    const vide = { session: null, organisation: null, organisations: [] }
    const a = ouvrir('/inscription', vide)
    expect(screen.getByRole('button', { name: 'Continuer avec Google' })).toBeTruthy()
    a.unmount()
    ouvrir('/mot-de-passe-oublie', vide)
    expect(titre()).toBe('Mot de passe oublié')
  })

  test('une invitation sans compte propose de se connecter ou de s’inscrire', () => {
    ouvrir('/invitation/abc', { session: null, organisation: null, organisations: [] })
    expect(titre()).toBe('Tu es invité sur Konfirm')
    expect(screen.getByRole('link', { name: 'Créer mon compte' })).toBeTruthy()
  })

  test('l’en-tête montre l’organisation et permet de se déconnecter', () => {
    ouvrir('/')
    expect(screen.getByText('Neem Shop')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Se déconnecter' })).toBeTruthy()
  })
})

describe('commandes', () => {
  test('la liste montre le trajet et la fiche prend le numéro pour titre', async () => {
    ouvrir('/commandes')
    expect(await screen.findByText('Le trajet de tes 1 commandes')).toBeTruthy()
    expect(screen.getByText('Awa')).toBeTruthy()
    ouvrir('/commandes/42')
    expect(await screen.findByRole('heading', { name: 'Commande #1042' })).toBeTruthy()
    expect(screen.getByText('Commande reçue · Shopify (Kola)')).toBeTruthy()
  })
})

describe('whatsapp', () => {
  test('les numéros, leur état, et la connexion par QR commence par la boutique', async () => {
    ouvrir('/whatsapp')
    expect(await screen.findByText('Kola · Côte d’Ivoire')).toBeTruthy()
    expect(screen.getByText('Déconnecté')).toBeTruthy()
    expect(screen.getByText(/Kola, Lumio : leurs commandes attendent/)).toBeTruthy()
    // J09 : santé d'envoi calculée par l'API, et l'arrêt « jusqu'à intervention »
    expect(screen.getByText('palier 1 / 7')).toBeTruthy()
    expect(screen.getByText('2 / 5')).toBeTruthy()
    expect(screen.getByText(/WhatsApp a refusé l’envoi \(erreur 401\)/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Relancer les envois/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Connecter un numéro/ }))
    fireEvent.click(await screen.findByRole('button', { name: /Scanner un QR code/ }))
    expect(screen.getByLabelText('Boutique')).toBeTruthy()
    expect(screen.getByPlaceholderText('+225 07 00 00 00 00')).toBeTruthy()
  })

  test('supprimer un numéro depuis ses réglages, après confirmation', async () => {
    const appels: string[] = []
    const api: Api = async <T,>(chemin: string, options?: { methode?: string }) => {
      if (options?.methode) appels.push(`${options.methode} ${chemin}`)
      return (REPONSES[chemin] ?? []) as T
    }
    ouvrir('/whatsapp', { api })
    expect(await screen.findByText('Kola · Côte d’Ivoire')).toBeTruthy()
    const reglages = screen.getAllByRole('button', { name: /Réglages/ })[0]
    if (!reglages) throw new Error('bouton Réglages absent')
    fireEvent.click(reglages)
    fireEvent.click(screen.getByRole('button', { name: /Supprimer ce numéro/ }))
    expect(appels).toEqual([]) // rien sans confirmation
    fireEvent.click(screen.getByRole('button', { name: /Oui, supprimer/ }))
    await waitFor(() => expect(appels).toEqual(['POST /whatsapp/numeros/n1/supprimer']))
  })

  test('sans le droit de modifier, ni connexion ni déconnexion', async () => {
    ouvrir('/whatsapp', { droits: ['configuration.voir'] })
    expect(await screen.findByText('Kola · Côte d’Ivoire')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Connecter un numéro/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Reconnecter/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Relancer les envois/ })).toBeNull()
  })
})

const AVEC_COMMANDES: Droit[] = [...TOUS, 'commandes.voir', 'commandes.gerer']

describe('conversations et cloche', () => {
  test('boîte commune : vocal transcrit, position, commande, reprise en main', async () => {
    ouvrir('/conversations', { droits: AVEC_COMMANDES })
    expect(await screen.findByText('TRANSCRIPTION AUTOMATIQUE')).toBeTruthy()
    expect(screen.getByText('Humain requis', { selector: 'span' })).toBeTruthy()
    expect(screen.getAllByText('Oui, livrez-moi demain').length).toBe(2) // liste et bulle
    expect(screen.getByTitle('Position du client')).toBeTruthy()
    expect(screen.getByText('Appeler après 18 h')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Reprendre la main/ })).toBeTruthy()
    expect(screen.getByLabelText('Message')).toBeTruthy()
  })

  test('changer de conversation ne fait pas tomber l’écran', async () => {
    // Chrome renvoie une promesse depuis scrollIntoView : un effet qui la renvoyait plantait
    // React au changement de conversation (« destroy is not a function »).
    const avant = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = (() =>
      Promise.resolve()) as unknown as Element['scrollIntoView']
    try {
      ouvrir('/conversations', { droits: AVEC_COMMANDES })
      expect(await screen.findByText('TRANSCRIPTION AUTOMATIQUE')).toBeTruthy()
      // un message commencé ici ne suit pas dans l'autre conversation
      fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Bonjour Awa' } })
      fireEvent.click(screen.getByText('Bruno Mba'))
      expect(await screen.findByText('Bonsoir, c’est pour la montre')).toBeTruthy()
      expect(screen.getByRole('heading', { name: 'Conversations' })).toBeTruthy()
      expect(screen.getByText('Aucune commande en cours pour ce client.')).toBeTruthy()
      expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('')
    } finally {
      Element.prototype.scrollIntoView = avant
    }
  })

  test('un long message, sans limite de caractères, part avec Entrée', async () => {
    const envois: unknown[] = []
    const api: Api = async <T,>(
      chemin: string,
      options?: { methode?: string; corps?: unknown },
    ) => {
      if (chemin.endsWith('/messages') && options?.methode === 'POST') envois.push(options.corps)
      return (REPONSES[chemin] ?? []) as T
    }
    ouvrir('/conversations', { droits: AVEC_COMMANDES, api })
    expect(await screen.findByText('TRANSCRIPTION AUTOMATIQUE')).toBeTruthy()
    const zone = screen.getByLabelText('Message') as HTMLInputElement
    expect(zone.tagName).toBe('INPUT') // une seule ligne : le texte défile dedans
    expect(zone.maxLength).toBe(-1) // aucune limite de caractères
    const long = 'Bonjour Awa, ta commande est prête. '.repeat(40)
    fireEvent.change(zone, { target: { value: long } })
    fireEvent.click(screen.getByRole('button', { name: /Envoyer/ }))
    await waitFor(() => expect(envois).toEqual([{ texte: long.trim() }]))
  })

  test('sans le droit de gérer : on lit, on n’écrit pas', async () => {
    ouvrir('/conversations', { droits: ['commandes.voir'] })
    expect(await screen.findByText('TRANSCRIPTION AUTOMATIQUE')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Reprendre la main/ })).toBeNull()
    expect(screen.queryByLabelText('Message')).toBeNull()
  })

  test('cloche : alertes non vues, un clic ouvre la bonne page', async () => {
    ouvrir('/whatsapp', { droits: AVEC_COMMANDES })
    const cloche = await screen.findByRole('button', { name: 'Notifications' })
    await waitFor(() => expect(cloche.textContent).toBe('2'))
    fireEvent.click(cloche)
    expect(screen.getByText('6 commandes annulées en moins d’une heure.')).toBeTruthy()
    fireEvent.click(screen.getByText('Une conversation attend un humain.'))
    expect(await screen.findByRole('heading', { name: 'Conversations' })).toBeTruthy()
  })

  test('cloche : liens vers la bonne page', () => {
    expect(lienAlerte({ type: 'humain_requis', objet_type: 'conversation', objet_id: 'c1' })).toBe(
      '/conversations?c=c1',
    )
    expect(
      lienAlerte({ type: 'whatsapp_deconnecte', objet_type: 'numero_whatsapp', objet_id: 'n' }),
    ).toBe('/whatsapp')
    expect(lienAlerte({ type: 'annulations_en_serie', objet_type: null, objet_id: null })).toBe(
      '/commandes',
    )
  })
})

describe('configuration', () => {
  test('marchés : les coûts appliqués viennent de l’API, agence comprise', async () => {
    ouvrir('/marches')
    await waitFor(() => expect(screen.getAllByText('Rapido Express').length).toBeGreaterThan(0))
    expect(screen.getAllByTitle('Tarif de Rapido Express')[0]?.textContent).toBe('2\u202f200')
  })

  test('marchés : seuls les pays choisis, et « Ajouter un marché » ouvre le monde', async () => {
    ouvrir('/marches')
    await waitFor(() => expect(screen.getByRole('switch', { name: /Activer Côte/ })).toBeTruthy())
    expect(screen.queryByRole('switch', { name: /Activer Sénégal/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Ajouter un marché/ }))
    fireEvent.change(await screen.findByLabelText('Chercher un pays'), {
      target: { value: 'benin' },
    })
    expect(await screen.findByText('Bénin')).toBeTruthy()
    expect(screen.queryByText('France')).toBeNull()
  })

  test('sans le droit de modifier, pas de bouton pour ajouter', async () => {
    ouvrir('/agences', { droits: ['configuration.voir'] })
    await waitFor(() => expect(screen.getByText('Rapido Express')).toBeTruthy())
    expect(screen.queryByRole('button', { name: /Nouvelle agence/ })).toBeNull()
  })

  test('la trésorerie reste fermée sans son droit', () => {
    ouvrir('/comptes', { droits: ['configuration.voir'] })
    expect(screen.getByText('Ton rôle ne donne pas accès à la trésorerie.')).toBeTruthy()
  })
})
