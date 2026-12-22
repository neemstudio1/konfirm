import { render } from '@testing-library/react'
import { describe, expect, test } from 'vitest'
import { NICHES } from '../lib/niches'
import { DaySky, type Phase } from './daySky'
import { Kolis } from './kolis'
import { NICHE_HUE, NicheArt } from './nicheArt'
import { Spot, type SpotKind } from './spots'

const SPOTS: SpotKind[] = [
  'megaphone',
  'film',
  'boxes',
  'truckCoins',
  'chat',
  'clipboard',
  'boxCheck',
  'flask',
  'wallet',
  'phone',
  'scooter',
  'bank',
  'calm',
  'hourglass',
  'board',
]

describe('illustrations', () => {
  test.each(SPOTS)('Spot « %s » a son dessin', (k) => {
    const { container } = render(<Spot k={k} />)
    // le fond + au moins un élément propre au sujet
    expect(container.querySelector('svg > g')).not.toBeNull()
  })

  test('les 27 niches ont chacune leur dessin, différent du dessin par défaut', () => {
    expect(NICHES).toHaveLength(27)
    const defaut = render(<NicheArt n="Niche inconnue" bg={false} />).container.innerHTML
    for (const n of NICHES) {
      expect(NICHE_HUE[n], n).toBeDefined()
      const dessin = render(<NicheArt n={n} bg={false} />).container.innerHTML
      expect(dessin, n).not.toBe(defaut)
    }
  })

  test.each<Phase>(['jour', 'soir', 'nuit'])('DaySky « %s »', (phase) => {
    const { container } = render(<DaySky phase={phase} />)
    expect(container.querySelector('svg')).not.toBeNull()
  })

  test('Kolis, au repos et en train de parler', () => {
    const repos = render(<Kolis />).container
    expect(repos.querySelector('.k-idle')).not.toBeNull()
    const parle = render(<Kolis talking />).container
    expect(parle.querySelector('.k-talk')).not.toBeNull()
  })
})
