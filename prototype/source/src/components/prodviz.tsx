// Petits graphiques des cartes produits (lisibles d'un coup d'œil)
import { C, nf } from './viz'

// Courbe d'essoufflement : livrées par semaine (barres) + moyenne sur 3 semaines (ligne). Dernière barre = semaine en cours (hachurée).
export function FatigueMini({ data, h = 56, down }: { data: number[]; h?: number; down?: boolean }) {
  const n = data.length, max = Math.max(1, ...data), W = n * 10
  const ma = data.map((_, i) => (i < 2 || i === n - 1 ? null : (data[i] + data[i - 1] + data[i - 2]) / 3))
  const y = (v: number) => h - 2 - (v / max) * (h - 6)
  const pts = ma.map((v, i) => (v === null ? null : `${i * 10 + 5},${y(v)}`)).filter(Boolean).join(' ')
  const col = down ? C.neg : C.c1
  return (
    <svg viewBox={`0 0 ${W} ${h}`} preserveAspectRatio="none" className="w-full" style={{ height: h }} aria-label="Livrées par semaine">
      <defs><pattern id="hz" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2" height="4" fill={col} opacity=".35" /></pattern></defs>
      {data.map((v, i) => { const hh = Math.max(1.5, (v / max) * (h - 6)); return <rect key={i} x={i * 10 + 1.5} y={h - 2 - hh} width={7} height={hh} rx={1.5} fill={i === n - 1 ? 'url(#hz)' : col} opacity={i === n - 1 ? 1 : 0.28 + 0.6 * (i / n)} /> })}
      {pts && <polyline points={pts} fill="none" stroke={C.c3} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
    </svg>
  )
}

// CPA réel par semaine face au CPA max : ligne du CPA, pointillés du CPA max, zone rouge quand le CPA dépasse.
export function CpaMini({ cpa, max, h = 56 }: { cpa: (number | null)[]; max: (number | null)[]; h?: number }) {
  const n = cpa.length, W = (n - 1) * 10 || 10
  const vals = [...cpa, ...max].filter((v): v is number => v !== null && isFinite(v))
  if (!vals.length) return <div className="flex items-center text-[11.5px] text-muted" style={{ height: h }}>Pub pas encore saisie</div>
  const hi = Math.max(...vals) * 1.08, lo = Math.min(0, ...vals)
  const y = (v: number) => h - 3 - ((v - lo) / (hi - lo || 1)) * (h - 8)
  const path = (arr: (number | null)[]) => { let d = '', pen = false; arr.forEach((v, i) => { if (v === null) { pen = false; return } d += `${pen ? 'L' : 'M'}${i * 10},${y(v)} `; pen = true }); return d }
  const over = cpa.map((v, i) => (v !== null && max[i] !== null && v > max[i]! ? i : -1)).filter((i) => i >= 0)
  return (
    <svg viewBox={`0 0 ${W} ${h}`} preserveAspectRatio="none" className="w-full overflow-visible" style={{ height: h }} aria-label="CPA réel face au CPA max">
      {over.map((i) => <rect key={i} x={i * 10 - 5} y={0} width={10} height={h} fill={C.neg} opacity=".08" />)}
      <path d={path(max)} fill="none" stroke={C.c3} strokeWidth={1.6} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
      <path d={path(cpa)} fill="none" stroke={C.c1} strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      {cpa.map((v, i) => v === null ? null : <circle key={i} cx={i * 10} cy={y(v)} r={2.2} fill={max[i] !== null && v > max[i]! ? C.neg : C.c1} vectorEffect="non-scaling-stroke" />)}
    </svg>
  )
}

export type Health = { key: 'none' | 'over' | 'down' | 'up' | 'ok' | 'watch'; label: string; cls: string; tip: string }
export function productHealth(o: { delivered: number; spend: number; cpa: number; max: number; profit: number; trend: string }): Health {
  if (!o.delivered) return { key: 'none', label: 'Pas encore de ventes', cls: 'bg-info/10 text-info', tip: 'Les chiffres apparaissent dès les premières livraisons.' }
  if (o.spend && o.cpa > o.max) return { key: 'over', label: 'Au-dessus du CPA max', cls: 'bg-neg/10 text-neg', tip: `Une vente coûte ${nf(o.cpa)} F de pub pour ${nf(o.max)} F de marge : chaque vente fait perdre de l’argent.` }
  if (o.trend === 'baisse') return { key: 'down', label: 'S’essouffle', cls: 'bg-warn/15 text-warn', tip: 'Les livraisons baissent depuis 3 semaines : nouvelle créa ou nouveau marché.' }
  if (o.profit < 0) return { key: 'watch', label: 'À surveiller', cls: 'bg-warn/15 text-warn', tip: 'Bénéfice négatif sur 4 semaines.' }
  if (o.trend === 'hausse') return { key: 'up', label: 'En croissance', cls: 'bg-pos/10 text-pos', tip: 'Les livraisons montent et chaque vente rapporte.' }
  return { key: 'ok', label: 'Rentable et stable', cls: 'bg-pos/10 text-pos', tip: 'Chaque vente rapporte, le volume tient.' }
}

// ROAS par semaine (CA livré ÷ pub) avec le ROAS minimum (en dessous : perte)
export function RoasMini({ data, min, h = 64 }: { data: (number | null)[]; min: number | null; h?: number }) {
  const n = data.length, W = Math.max(10, (n - 1) * 10)
  const vals = data.filter((v): v is number => v !== null && isFinite(v))
  if (!vals.length) return <div className="flex items-center text-[12px] text-muted" style={{ height: h }}>Pub pas encore saisie</div>
  const hi = Math.max(...vals, min ?? 0) * 1.12, lo = 0
  const y = (v: number) => h - 4 - ((v - lo) / (hi - lo || 1)) * (h - 10)
  const pts = data.map((v, i) => (v === null ? null : [i * 10, y(v)] as const))
  let line = '', area = '', first = -1, last = -1
  pts.forEach((p, i) => { if (!p) return; line += `${first < 0 ? 'M' : 'L'}${p[0]},${p[1]} `; if (first < 0) first = i; last = i })
  if (first >= 0) area = `${line} L${last * 10},${h} L${first * 10},${h} Z`
  return (
    <svg viewBox={`0 0 ${W} ${h}`} preserveAspectRatio="none" className="w-full overflow-visible" style={{ height: h }} aria-label="ROAS par semaine">
      <path d={area} fill={C.c2} opacity=".12" />
      {min !== null && <line x1="0" x2={W} y1={y(min)} y2={y(min)} stroke={C.neg} strokeWidth={1.5} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />}
      <path d={line} fill="none" stroke={C.c2} strokeWidth={2.2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}
