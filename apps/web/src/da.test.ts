// Lint de la direction artistique (CLAUDE.md, section 4) sur tout le code de l'interface.
import { describe, expect, test } from 'vitest'

const REGLES: [string, RegExp][] = [
  // bord coloré ou épais sur un côté : border-l-4, border-l-gold, border-t-2…
  ['bord coloré sur un côté', /\bborder-[lrset]-(?!0\b)[\w[]/],
  ['bord sur un côté (style)', /\bborder(Left|Right|Top|InlineStart|InlineEnd)\w*\s*:/],
  ['bord sur un côté (CSS)', /\bborder-(left|right|top|inline-start|inline-end)\s*:/],
  ['pastille générique', /\b(function|const)\s+(Pill|Chips?)\b|<(Pill|Chips?)\b/],
  ['emoji', /\p{Extended_Pictographic}/u],
]

export function infractions(texte: string): string[] {
  return REGLES.filter(([, re]) => re.test(texte)).map(([nom]) => nom)
}

// Tout le code de l'interface, hors tests, lu en texte brut par Vite.
const SOURCES = import.meta.glob<string>(['./**/*.{ts,tsx,css}', '!./**/*.test.{ts,tsx}'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

describe('direction artistique', () => {
  test('le lint repère chaque interdit', () => {
    expect(infractions('className="border-l-4 border-gold"')).toEqual(['bord coloré sur un côté'])
    expect(infractions('className="border-l-gold"')).toEqual(['bord coloré sur un côté'])
    expect(infractions('style={{ borderLeft: "3px solid red" }}')).toEqual([
      'bord sur un côté (style)',
    ])
    expect(infractions('.carte { border-left: 3px solid gold }')).toEqual([
      'bord sur un côté (CSS)',
    ])
    expect(infractions('export function Pill() {}')).toEqual(['pastille générique'])
    expect(infractions('<p>Bravo 🎉</p>')).toEqual(['emoji'])
    // permis : filet neutre d'un tiroir, soulignement des sous-onglets
    expect(infractions('className="border-l border-line"')).toEqual([])
    expect(infractions('className="border-b-2 border-gold"')).toEqual([])
  })

  test('aucun interdit dans apps/web/src', () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(10)
    const trouvees = Object.entries(SOURCES)
      .map(([f, texte]) => [f, infractions(texte)] as const)
      .filter(([, i]) => i.length > 0)
    expect(trouvees).toEqual([])
  })
})
