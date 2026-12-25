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
  /** How much smaller the whole toy is by the last copy, 0 to 0.9. */
  taper: number
  /** Size of a small extra wheel turning on the pen hole, 0 (none) to 1. */
  nest: number
  /** Petals the extra wheel gains (or loses, below 0) on the arm in one drawing. Whole, so it closes. */
  nestSpeed: number
  /** How deeply the pen slides in and out along its slot, 0 to 0.8. */
  wave: number
  /** Slides per petal. */
  waves: number
  /** Where in its cycle the wave and the extra wheel begin, in degrees. */
  phase: number
  /** Straight segments per petal, or 0 for a smooth line. */
  points: number
  /** Which way the wheel travels. */
  dir: 1 | -1
}

/** Every curve fits inside a circle of this radius, in artwork units. */
export const REACH = 400
const TAU = Math.PI * 2
/** Samples one whole curve may use, so the wildest settings stay drawable on a phone. */
const MOST = 120_000

/** Every setting beyond the two gears and the pen, at rest. */
export const PLAIN: Omit<Curve, 'ring' | 'wheel' | 'pen'> = {
  mode: 'inside',
  start: 0,
  repeat: 1,
  twist: 0,
  shrink: 0,
  size: 1,
  taper: 0,
  nest: 0,
  nestSpeed: 2,
  wave: 0,
  waves: 1,
  phase: 0,
  points: 0,
  dir: 1,
}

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

/** Ring radius times this is the reach of a full nested wheel. */
const NEST = 1.2

/** The toy's full reach divided by its ring radius. */
export const spanOf = (c: Curve, ratio = c.wheel / c.ring) =>
  (c.mode === 'inside' ? 1 : 1 + 2 * ratio) + c.nest * NEST

/** Ring and wheel radius on one copy. */
export function radii(c: Curve, copy = 0): { R: number; r: number } {
  const ratio = c.wheel / c.ring
  const R = (REACH * c.size * fade(c, c.taper, copy)) / spanOf(c)
  return { R, r: R * ratio }
}

/** What is left on this copy of something that loses `by` of itself over all of them. */
function fade(c: Curve, by: number, copy: number) {
  return 1 - (c.repeat > 1 ? (by * copy) / (c.repeat - 1) : 0)
}

/** How much of its reach the pen has at this point of this copy. */
export function penShare(c: Curve, { copy, frac }: { copy: number; frac: number }) {
  const swing = c.dir * frac * TAU * petalsOf(c) * c.waves + (c.phase * Math.PI) / 180
  return fade(c, c.shrink, copy) * (1 - (c.wave * (1 - Math.cos(swing))) / 2)
}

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
  /** Ring and wheel radius here. */
  R: number
  r: number
  /** Pen hole distance from the wheel centre. */
  d: number
  /** Pen hole, which carries the extra wheel. Without one the pen sits right in it. */
  hx: number
  hy: number
  /** Pen point. */
  x: number
  y: number
}

function poseAt(c: Curve, copy: number, frac: number): Pose {
  const { R, r } = radii(c, copy)
  const base = ((c.start + copy * c.twist - 90) * Math.PI) / 180
  const a = c.dir * frac * TAU * turnsOf(c)
  const inside = c.mode === 'inside'
  const reach = inside ? R - r : R + r
  const spin = base + a + (inside ? (-a * R) / r : Math.PI + (a * R) / r)
  const d = c.pen * penShare(c, { copy, frac }) * r
  const cx = reach * Math.cos(base + a)
  const cy = reach * Math.sin(base + a)
  const hx = cx + d * Math.cos(spin)
  const hy = cy + d * Math.sin(spin)
  const arm = c.nest * NEST * R
  // It starts pointing back at the centre, which lets it and the pen wave pull the same way.
  const turn =
    base + a + Math.PI + c.dir * frac * TAU * petalsOf(c) * c.nestSpeed + (c.phase * Math.PI) / 180
  const x = hx + arm * Math.cos(turn)
  const y = hy + arm * Math.sin(turn)
  return { base, R, r, cx, cy, spin, d, hx, hy, x, y }
}

/** Where everything is at `progress` (0 to 1) through the whole drawing. Everything visible uses this. */
export function pose(c: Curve, progress: number): Pose {
  const { copy, frac } = copyAt(c, progress)
  const at = poseAt(c, copy, frac)
  if (!c.points) return at
  // With few points the ink runs straight between them, so the pen does too.
  const steps = petalsOf(c) * c.points
  const i = Math.min(steps - 1, Math.floor(frac * steps))
  const a = poseAt(c, copy, i / steps)
  const b = poseAt(c, copy, (i + 1) / steps)
  const f = frac * steps - i
  return { ...at, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }
}

export interface Trace {
  /** Samples per copy, not counting the first point. */
  steps: number
  /** x, y pairs for each copy. */
  copies: Float32Array[]
  /** Line length up to each sample of each copy, so dashes can resume anywhere. */
  lengths: Float32Array[]
  /** Nearest and furthest the ink gets from the centre. */
  inner: number
  outer: number
}

const traces = new WeakMap<Curve, Trace>()

export function trace(c: Curve): Trace {
  const known = traces.get(c)
  if (known) return known
  const petals = petalsOf(c)
  // Every wiggle needs its own samples: the nested wheel and the pen wave add more of them.
  const busy = Math.max(1, c.nest && Math.abs(c.nestSpeed), c.wave && c.waves + 1)
  const smooth = Math.max(turnsOf(c) * 72, petals * 30 * busy)
  const steps = c.points ? petals * c.points : Math.ceil(Math.min(smooth, MOST / c.repeat))
  const copies: Float32Array[] = []
  const lengths: Float32Array[] = []
  let inner = Infinity
  let outer = 0
  for (let copy = 0; copy < c.repeat; copy++) {
    const pts = new Float32Array((steps + 1) * 2)
    const length = new Float32Array(steps + 1)
    for (let i = 0; i <= steps; i++) {
      const p = poseAt(c, copy, i / steps)
      pts[i * 2] = p.x
      pts[i * 2 + 1] = p.y
      if (i) length[i] = length[i - 1]! + Math.hypot(p.x - pts[i * 2 - 2]!, p.y - pts[i * 2 - 1]!)
      const away = Math.hypot(p.x, p.y)
      inner = Math.min(inner, away)
      outer = Math.max(outer, away)
    }
    copies.push(pts)
    lengths.push(length)
  }
  const result = { steps, copies, lengths, inner, outer }
  traces.set(c, result)
  return result
}
