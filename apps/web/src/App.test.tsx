import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import App from './App'

test('affiche Bonjour Konfirm', () => {
  render(<App />)
  expect(screen.getByRole('heading').textContent).toBe('Bonjour Konfirm')
})
