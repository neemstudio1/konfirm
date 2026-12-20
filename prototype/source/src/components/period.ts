import { useMemo } from 'react'
import { NOW, useApp, useCat } from '../store'
import { WW, prevRange, weekWeights } from '../data/lifecycle'
import { fmtD } from './Filters'

// La période des filtres, prête pour les calculs à la semaine (prorata) et au jour (mouvements)
export function usePeriodWW() {
  const { ix } = useCat()
  const { filters } = useApp()
  const p = filters.period
  return useMemo(() => {
    const from = Math.max(p.from, ix.W[0]), to = Math.min(p.to, NOW)
    const ww: WW[] = weekWeights(ix, from, to, NOW)
    const pr = prevRange(from, to)
    const pww = p.key === 'all' ? [] : weekWeights(ix, pr.from, pr.to, NOW)
    const days = Math.max(1, Math.round((to - from) / 86_400_000))
    return { from, to, ww, prev: { ...pr, ww: pww }, label: p.label, range: `${fmtD(from)} → ${fmtD(to)}`, days, vs: p.key === 'all' ? undefined : 'période d’avant', weeks: ww.map((x) => x.w) }
  }, [ix, p])
}
