import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, test, vi } from 'vitest'
import {
  Avatar,
  Button,
  Card,
  CardHead,
  CountryTag,
  Drawer,
  Empty,
  Input,
  Kpi,
  Modal,
  PageHeader,
  Risk,
  Row,
  SectionNumber,
  Seg,
  Select,
  StatusBadge,
  Table,
  Toggle,
} from './ui'

describe('composants de base', () => {
  test('Card et CardHead', () => {
    render(
      <Card>
        <CardHead title="Titre" sub="Sous-titre" />
      </Card>,
    )
    expect(screen.getByRole('heading', { name: 'Titre' })).toBeTruthy()
    expect(screen.getByText('Sous-titre')).toBeTruthy()
  })

  test('Button principal en jaune, et clic', () => {
    const clic = vi.fn()
    render(
      <Button variant="primary" onClick={clic}>
        Valider
      </Button>,
    )
    const b = screen.getByRole('button', { name: 'Valider' })
    expect(b.className).toContain('bg-gold')
    fireEvent.click(b)
    expect(clic).toHaveBeenCalledOnce()
  })

  test('StatusBadge affiche le libellé du statut', () => {
    render(<StatusBadge s="liste_attente" />)
    expect(screen.getByText('Liste d’attente')).toBeTruthy()
  })

  test('CountryTag affiche le code et le nom du pays', () => {
    render(<CountryTag c="CI" nom="Côte d'Ivoire" />)
    expect(screen.getByText('CI')).toBeTruthy()
    expect(screen.getByText("Côte d'Ivoire")).toBeTruthy()
  })

  test('Risk donne le bon niveau', () => {
    const { rerender } = render(<Risk v={10} />)
    expect(screen.getByText('Faible')).toBeTruthy()
    rerender(<Risk v={80} />)
    expect(screen.getByText('Élevé')).toBeTruthy()
  })

  test('Toggle bascule', () => {
    const change = vi.fn()
    render(<Toggle on={false} onChange={change} label="Activer" />)
    fireEvent.click(screen.getByRole('switch', { name: 'Activer' }))
    expect(change).toHaveBeenCalledWith(true)
  })

  test('Seg choisit une valeur', () => {
    const change = vi.fn()
    render(
      <Seg
        value="a"
        onChange={change}
        items={[
          ['a', 'Cartes'],
          ['b', 'Lignes'],
        ]}
      />,
    )
    expect(screen.getByRole('button', { name: 'Cartes' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Lignes' }))
    expect(change).toHaveBeenCalledWith('b')
  })

  test('Select et Input', () => {
    const change = vi.fn()
    render(
      <>
        <Select
          label="Pays"
          value="CI"
          onChange={change}
          options={[
            ['CI', "Côte d'Ivoire"],
            ['SN', 'Sénégal'],
          ]}
        />
        <Input placeholder="Nom" />
      </>,
    )
    fireEvent.change(screen.getByRole('combobox', { name: 'Pays' }), { target: { value: 'SN' } })
    expect(change).toHaveBeenCalledWith('SN')
    expect(screen.getByPlaceholderText('Nom')).toBeTruthy()
  })

  test('Avatar, Empty et SectionNumber', () => {
    render(
      <>
        <Avatar ini="ID" />
        <Empty text="Rien ici" />
        <SectionNumber n={2} />
      </>,
    )
    expect(screen.getByText('ID')).toBeTruthy()
    expect(screen.getByText('Rien ici')).toBeTruthy()
    expect(screen.getByText('2').className).toContain('text-gold')
  })

  test('Kpi sépare la valeur et son unité', () => {
    render(<Kpi label="CA livré" value="12 500 F" delta="+4 %" bars={[1, 3, 2]} />)
    expect(screen.getByText('12 500')).toBeTruthy()
    expect(screen.getByText('FCFA')).toBeTruthy()
    expect(screen.getByText('+4 %')).toBeTruthy()
  })

  test('Modal s’ouvre et se ferme avec Échap', () => {
    const fermer = vi.fn()
    render(
      <Modal open onClose={fermer} title="Nouvelle saisie">
        Contenu
      </Modal>,
    )
    expect(screen.getByRole('dialog', { name: 'Nouvelle saisie' })).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(fermer).toHaveBeenCalled()
  })

  test('Drawer fermé ne rend rien, ouvert affiche son contenu', () => {
    const { rerender } = render(
      <Drawer open={false} onClose={() => {}} title="Détail">
        Contenu
      </Drawer>,
    )
    expect(screen.queryByText('Contenu')).toBeNull()
    rerender(
      <Drawer open onClose={() => {}} title="Détail">
        Contenu
      </Drawer>,
    )
    expect(screen.getByText('Contenu')).toBeTruthy()
  })

  test('PageHeader donne la rubrique selon la page', () => {
    render(
      <MemoryRouter initialEntries={['/commandes']}>
        <PageHeader title="Commandes" />
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Commandes' })).toBeTruthy()
    expect(screen.getByText('Ventes')).toBeTruthy()
  })

  test('Table et Row', () => {
    const clic = vi.fn()
    render(
      <Table head={['Commande', 'Montant']} cols="1fr 1fr">
        <Row cols="1fr 1fr" onClick={clic}>
          <span>#1001</span>
          <span>12 500 F</span>
        </Row>
      </Table>,
    )
    expect(screen.getByText('Montant')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /#1001/ }))
    expect(clic).toHaveBeenCalledOnce()
  })
})
