// Les 15 marchés (CLAUDE.md, section 1.4). Le référentiel complet vivra en base (M2).
export const MARCHES = {
  CI: "Côte d'Ivoire",
  SN: 'Sénégal',
  CM: 'Cameroun',
  MA: 'Maroc',
  ML: 'Mali',
  BF: 'Burkina Faso',
  KE: 'Kenya',
  CD: 'RD Congo',
  GA: 'Gabon',
  CG: 'Congo-Brazzaville',
  GN: 'Guinée',
  NE: 'Niger',
  TD: 'Tchad',
  ZM: 'Zambie',
  CF: 'Centrafrique',
} as const

export type CodeMarche = keyof typeof MARCHES
