import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, test } from 'vitest'
import { AppRoutes } from './App'
import type { Api } from './lib/api'
import { Contexte, type ContexteSession, type Droit } from './lib/session'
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
