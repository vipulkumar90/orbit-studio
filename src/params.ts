import { petalsOf, teethFor, type Curve } from './curve'
import { LIMITS } from './model'

/** Shape settings a gesture can drive. */
export const PARAMS = ['pen', 'petals', 'copies', 'twist', 'shrink', 'size', 'start'] as const
export type Param = (typeof PARAMS)[number]

const RANGE: Record<Param, readonly [number, number, step: number]> = {
  pen: [...LIMITS.pen, 0.01],
  petals: [2, 72, 1],
  copies: [...LIMITS.repeat, 1],
  twist: [...LIMITS.twist, 0.5],
  shrink: [...LIMITS.shrink, 0.01],
  size: [...LIMITS.size, 0.01],
  start: [...LIMITS.start, 1],
}

export function readParam(c: Curve, p: Param): number {
  if (p === 'petals') return petalsOf(c)
  if (p === 'copies') return c.repeat
  return c[p]
}

export function showParam(c: Curve, p: Param): string {
  const v = readParam(c, p)
  if (p === 'pen' || p === 'shrink' || p === 'size') return `${Math.round(v * 100)}%`
  return p === 'twist' || p === 'start' ? `${v}°` : String(v)
}

/** Moves a setting by a share of its range. The angle wraps; everything else stops at its limits. */
export function nudgeParam(from: Curve, p: Param, share: number): Partial<Curve> {
  const [lo, hi, step] = RANGE[p]
  let v = readParam(from, p) + share * (hi - lo)
  v = p === 'start' ? v - 360 * Math.round(v / 360) : Math.min(hi, Math.max(lo, v))
  v = Number((Math.round(v / step) * step).toFixed(2))
  if (p === 'petals') return teethFor(v, from.wheel / from.ring)
  if (p === 'copies')
    return { repeat: v, ...(v > 1 && !from.twist && !from.shrink && { twist: 3 }) }
  // Twist and shrink only show between copies, so make some.
  if (p === 'twist' || p === 'shrink') return { [p]: v, ...(from.repeat === 1 && { repeat: 6 }) }
  return { [p]: v }
}
