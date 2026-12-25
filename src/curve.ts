/** Gear maths. Teeth are the only source of truth; petals and turns follow from them. */

export interface Curve {
  mode: 'inside' | 'outside'
  /** Teeth on the fixed ring. */
  ring: number
  /** Teeth on the moving wheel. */
  wheel: number
  /** Pen hole distance as a fraction of the wheel radius. */
  pen: number
  /** Start angle in degrees, clockwise from the top. */
  start: number
  /** How many copies of the curve to draw. */
  repeat: number
  /** Degrees each copy turns from the one before. */
  twist: number
  /** How far the pen hole has moved inward by the last copy, 0 to 0.9. */
  shrink: number
  /** Scale of the whole toy, 1 being full size. */
  size: number
  /** Which way the wheel travels. */
  dir: 1 | -1
}

/** Every curve fits inside a circle of this radius, in artwork units. */
export const REACH = 400
const TAU = Math.PI * 2

export const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
export const petalsOf = (c: Curve) => c.ring / gcd(c.ring, c.wheel)
export const turnsOf = (c: Curve) => c.wheel / gcd(c.ring, c.wheel)

/** Turn counts that close into exactly `petals` petals and still look like a gear. */
export function turnOptions(petals: number): number[] {
  const out: number[] = []
  for (let q = 1; q < petals; q++) {
    if (gcd(petals, q) === 1 && q / petals >= 0.1 && q / petals <= 0.9) out.push(q)
  }
  return out
}

/** A ring and wheel pair for this many petals, with the wheel as close to `ratio` as possible. */
export function teethFor(petals: number, ratio: number): { ring: number; wheel: number } {
  const turns = turnOptions(petals).reduce((best, q) =>
    Math.abs(q / petals - ratio) < Math.abs(best / petals - ratio) ? q : best,
  )
  const k = Math.max(1, Math.round(96 / petals))
  return { ring: petals * k, wheel: turns * k }
}

export function radii(c: Curve): { R: number; r: number } {
  const ratio = c.wheel / c.ring
  const full = REACH * c.size
  const R = c.mode === 'inside' ? full : full / (1 + 2 * ratio)
  return { R, r: R * ratio }
}

/** How much of its reach the pen still has on this copy. */
export const penShare = (c: Curve, copy: number) =>
  1 - (c.repeat > 1 ? (c.shrink * copy) / (c.repeat - 1) : 0)
const penOf = (c: Curve, copy: number) => c.pen * penShare(c, copy)

/** Which copy is being drawn at `progress`, and how far through it. */
export function copyAt(c: Curve, progress: number): { copy: number; frac: number } {
  const t = Math.min(1, Math.max(0, progress)) * c.repeat
  const copy = Math.min(c.repeat - 1, Math.floor(t))
  return { copy, frac: t - copy }
}

/** Progress that leaves the wheel where it stands when its teeth change from `a` to `b`. */
export function carryProgress(a: Curve, b: Curve, progress: number): number {
  const { copy, frac } = copyAt(a, progress)
  const turned = frac * turnsOf(a)
  return (Math.min(copy, b.repeat - 1) + (turned % turnsOf(b)) / turnsOf(b)) / b.repeat
}

/** Wheel sizes worth stopping at: they close within a few turns. */
export function wheelStops(c: Curve): number[] {
  const out: number[] = []
  for (let wheel = 6; wheel < c.ring; wheel++) if (turnsOf({ ...c, wheel }) <= 11) out.push(wheel)
  return out
}

export interface Pose {
  /** Rotation of the whole frame, in radians. */
  base: number
  /** Wheel centre. */
  cx: number
  cy: number
  /** Absolute rotation of the wheel. The pen hole sits at this angle from its centre. */
  spin: number
  /** Pen distance from the wheel centre. */
  d: number
  /** Pen point. */
  x: number
  y: number
}

function poseAt(c: Curve, copy: number, frac: number): Pose {
  const { R, r } = radii(c)
  const base = ((c.start + copy * c.twist - 90) * Math.PI) / 180
  const a = c.dir * frac * TAU * turnsOf(c)
  const inside = c.mode === 'inside'
  const reach = inside ? R - r : R + r
  const spin = base + a + (inside ? (-a * R) / r : Math.PI + (a * R) / r)
  const d = penOf(c, copy) * r
  const cx = reach * Math.cos(base + a)
  const cy = reach * Math.sin(base + a)
  return { base, cx, cy, spin, d, x: cx + d * Math.cos(spin), y: cy + d * Math.sin(spin) }
}

/** Where everything is at `progress` (0 to 1) through the whole drawing. Everything visible uses this. */
export function pose(c: Curve, progress: number): Pose {
  const { copy, frac } = copyAt(c, progress)
  return poseAt(c, copy, frac)
}

export interface Trace {
  /** Samples per copy, not counting the first point. */
  steps: number
  /** x, y pairs for each copy. */
  copies: Float32Array[]
  /** Nearest and furthest the ink gets from the centre. */
  inner: number
  outer: number
}

const traces = new WeakMap<Curve, Trace>()

export function trace(c: Curve): Trace {
  const known = traces.get(c)
  if (known) return known
  const steps = Math.ceil(turnsOf(c) * Math.max(72, (30 * c.ring) / c.wheel))
  const copies: Float32Array[] = []
  const { R, r } = radii(c)
  const reach = c.mode === 'inside' ? R - r : R + r
  let inner = Infinity
  let outer = 0
  for (let copy = 0; copy < c.repeat; copy++) {
    const pts = new Float32Array((steps + 1) * 2)
    for (let i = 0; i <= steps; i++) {
      const p = poseAt(c, copy, i / steps)
      pts[i * 2] = p.x
      pts[i * 2 + 1] = p.y
    }
    copies.push(pts)
    const d = penOf(c, copy) * r
    inner = Math.min(inner, Math.abs(reach - d))
    outer = Math.max(outer, reach + d)
  }
  const result = { steps, copies, inner, outer }
  traces.set(c, result)
  return result
}
