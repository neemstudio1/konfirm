import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, test } from 'vitest'
import { AppRoutes } from './App'
import { NAV, QUICK, ROUTES, SAISIE } from './navigation'

function ouvrir(chemin: string) {
  return render(
    <MemoryRouter initialEntries={[chemin]}>
      <AppRoutes />
    </MemoryRouter>,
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
