import { passedAt, spotAt, trackOf, type Track, type TrackKind } from './track'

/** Gear maths. Teeth are the only source of truth; petals and turns follow from them. */

/** A wheel that rolls inside a round hole centred on its parent's pen hole. */
export interface Gear {
  /** Radius of the hole, in ring radii. */
  size: number
  /** Teeth of the hole for every tooth of the wheel. Whole, so it closes. */
  ratio: number
  /** Trips round the hole per petal. Below zero it goes the other way; 0 locks it to its parent. */
  laps: number
  /** Pen hole distance as a fraction of this wheel's radius. */
  pen: number
  /** Where in the hole it starts, in degrees. */
  phase: number
}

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
  /** Wheels rolling inside holes in the wheel, each in the one before it. */
  gears: Gear[]
  /** Outline of the fixed ring. The rest of the track settings are described in track.ts. */
  track: TrackKind
  sides: number
  bend: number
  knots: number[]
  /** A second curve this one is blended with. That is a drawing trick: no gears draw what is between. */
  morph: { to: Curve; t: number } | null
  /** How deeply the pen slides in and out along its slot, 0 to 0.8. */
  wave: number
  /** Slides per petal. */
  waves: number
  /** Where in its cycle the wave begins, in degrees. */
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
  gears: [],
  track: 'circle',
  sides: 5,
  bend: 1,
  knots: [1, 0.8, 1, 0.8, 1, 0.8, 1, 0.8],
  morph: null,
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

/** The toy's full reach divided by its ring radius. */
export const spanOf = (c: Curve, ratio = c.wheel / c.ring) =>
  (c.mode === 'inside' ? 1 : 1 + 2 * ratio) +
  c.gears.reduce((sum, g) => sum + g.size * (1 - (1 - g.pen) / g.ratio), 0)

/** Copies drawn in all. A blend of two curves has as many as the busier one. */
export const copiesOf = (c: Curve) => Math.max(c.repeat, c.morph?.to.repeat ?? 1)

/** Ring and wheel radius on one copy. */
export function radii(c: Curve, copy = 0): { R: number; r: number } {
  const ratio = c.wheel / c.ring
  const R = (REACH * c.size * fade(c, c.taper, copy)) / spanOf(c)
  return { R, r: R * ratio * (trackOf(c)?.length ?? 1) }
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
  const count = copiesOf(c)
  const t = Math.min(1, Math.max(0, progress)) * count
  const copy = Math.min(count - 1, Math.floor(t))
  return { copy, frac: t - copy }
}

/** Progress that leaves the wheel where it stands when its teeth change from `a` to `b`. */
export function carryProgress(a: Curve, b: Curve, progress: number): number {
  const { copy, frac } = copyAt(a, progress)
  const turned = frac * turnsOf(a)
  return (Math.min(copy, copiesOf(b) - 1) + (turned % turnsOf(b)) / turnsOf(b)) / copiesOf(b)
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
  /** Where the wheel touches the ring, and the direction out of the track there. */
  kx: number
  ky: number
  face: number
  /** Pen hole of the wheel. Without more gears the pen sits right in it. */
  hx: number
  hy: number
  /** The gears inside, outermost first: hole centre and radius, wheel centre, radius and rotation. */
  inner: { hx: number; hy: number; hole: number; cx: number; cy: number; r: number; spin: number }[]
  /** Pen point. */
  x: number
  y: number
}

function poseAt(c: Curve, copy: number, frac: number): Pose {
  const { R, r } = radii(c, copy)
  const track = trackOf(c)
  const base = ((c.start + copy * c.twist - 90) * Math.PI) / 180
  const a = c.dir * frac * TAU * turnsOf(c)
  const inside = c.mode === 'inside'
  const spot = track && spotAt(track, a / TAU)
  const face = base + (spot ? spot.face : a)
  const kx = spot ? R * (spot.x * Math.cos(base) - spot.y * Math.sin(base)) : R * Math.cos(face)
  const ky = spot ? R * (spot.x * Math.sin(base) + spot.y * Math.cos(base)) : R * Math.sin(face)
  const side = inside ? -r : r
  const cx = kx + side * Math.cos(face)
  const cy = ky + side * Math.sin(face)
  // The track's turning, plus or minus one turn for every wheel's length rolled.
  const rolled = (a * c.ring) / c.wheel
  const spin = face + (inside ? -rolled : Math.PI + rolled)
  const d = c.pen * penShare(c, { copy, frac }) * r
  const hx = cx + d * Math.cos(spin)
  const hy = cy + d * Math.sin(spin)
  let x = hx
  let y = hy
  let turn = spin
  const inner: Pose['inner'] = []
  for (const g of c.gears) {
    const hole = g.size * R
    const small = hole / g.ratio
    const around = c.dir * frac * TAU * petalsOf(c) * g.laps + (g.phase * Math.PI) / 180
    const gx = x + (hole - small) * Math.cos(turn + around)
    const gy = y + (hole - small) * Math.sin(turn + around)
    turn -= (g.ratio - 1) * around
    inner.push({ hx: x, hy: y, hole, cx: gx, cy: gy, r: small, spin: turn })
    x = gx + g.pen * small * Math.cos(turn)
    y = gy + g.pen * small * Math.sin(turn)
  }
  return { base, R, r, cx, cy, spin, d, kx, ky, face, hx, hy, inner, x, y }
}

const corners = (c: Curve) => petalsOf(c) * c.points

/** The pen on a plain curve. With few points the ink runs straight between them, so the pen does too. */
function plainTip(c: Curve, copy: number, frac: number): { x: number; y: number } {
  if (!c.points) return poseAt(c, copy, frac)
  const steps = corners(c)
  const i = Math.min(steps - 1, Math.floor(frac * steps))
  const a = poseAt(c, copy, i / steps)
  const b = poseAt(c, copy, (i + 1) / steps)
  const f = frac * steps - i
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }
}

const pairs = new WeakMap<Curve, [Curve, Curve]>()

/** Both ends of a blend, standing in the same place and travelling the same way. */
function endsOf(c: Curve): [Curve, Curve] {
  let ends = pairs.get(c)
  if (!ends) {
    const { size, start, dir } = c
    ends = [
      { ...c, morph: null },
      { ...c.morph!.to, size, start, dir, morph: null },
    ]
    pairs.set(c, ends)
  }
  return ends
}

/** Which copy of a curve with `n` copies stands in for copy `k` of `all`. */
const standIn = (k: number, n: number, all: number) =>
  all > 1 ? Math.round((k * (n - 1)) / (all - 1)) : 0

/**
 * The curve whose gears really are drawing: this one, one end of a blend, or none in between.
 * Copies are renumbered, so ask `pose` for positions.
 */
export function rolling(c: Curve): Curve | null {
  if (!c.morph) return c
  return c.morph.t === 0 ? endsOf(c)[0] : c.morph.t === 1 ? endsOf(c)[1] : null
}

/** Where everything is at `progress` (0 to 1) through the whole drawing. Everything visible uses this. */
export function pose(c: Curve, progress: number): Pose {
  const { copy, frac } = copyAt(c, progress)
  if (!c.morph) {
    const at = poseAt(c, copy, frac)
    return c.points ? { ...at, ...plainTip(c, copy, frac) } : at
  }
  const [from, to] = endsOf(c)
  const { t } = c.morph
  const all = copiesOf(c)
  const i = standIn(copy, from.repeat, all)
  const j = standIn(copy, to.repeat, all)
  const at = t === 1 ? poseAt(to, j, frac) : poseAt(from, i, frac)
  const a = plainTip(from, i, frac)
  const b = plainTip(to, j, frac)
  return { ...at, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
}

/** Signed laps the wheel makes when its contact point is dragged from one angle to another. */
export function lapsBetween(c: Curve, base: number, from: number, to: number): number {
  const track: Track | null = trackOf(rolling(c) ?? c)
  const laps = track ? passedAt(track, to - base) - passedAt(track, from - base) : (to - from) / TAU
  return laps - Math.round(laps)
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

/** Samples per copy: every wiggle needs its own, and each wheel adds some. */
function stepsOf(c: Curve): number {
  if (c.morph) {
    // Both ends are walked at the same pace, so the finer one decides.
    const [from, to] = endsOf(c)
    const most = Math.ceil(MOST / 4 / copiesOf(c))
    return Math.min(most, Math.max(480, stepsOf(from), stepsOf(to)))
  }
  if (c.points) return corners(c)
  const petals = petalsOf(c)
  let busy = c.wave ? c.waves + 1 : 1
  for (const g of c.gears) busy = Math.max(busy, Math.abs(g.laps) * g.ratio)
  const bends = c.track === 'circle' ? 72 : 180
  return Math.ceil(Math.min(Math.max(turnsOf(c) * bends, petals * 30 * busy), MOST / c.repeat))
}

const ends = new Map<string, Float32Array>()

/** One end of a blend, sampled at a shared pace. Kept, so moving the slider only mixes numbers. */
function endPoints(c: Curve, copy: number, steps: number): Float32Array {
  const key = `${copy} ${steps} ${JSON.stringify(c)}`
  const known = ends.get(key)
  if (known) return known
  const pts = new Float32Array((steps + 1) * 2)
  for (let i = 0; i <= steps; i++) {
    const p = plainTip(c, copy, i / steps)
    pts[i * 2] = p.x
    pts[i * 2 + 1] = p.y
  }
  if (ends.size > 120) ends.delete(ends.keys().next().value!)
  ends.set(key, pts)
  return pts
}

function blendEnds(c: Curve, steps: number) {
  const [from, to] = endsOf(c)
  const { t } = c.morph!
  const all = copiesOf(c)
  const a = Array.from({ length: all }, (_, k) =>
    endPoints(from, standIn(k, from.repeat, all), steps),
  )
  const b = Array.from({ length: all }, (_, k) => endPoints(to, standIn(k, to.repeat, all), steps))
  return (copy: number, i: number) => {
    const p = a[copy]!
    const q = b[copy]!
    return {
      x: p[i * 2]! + (q[i * 2]! - p[i * 2]!) * t,
      y: p[i * 2 + 1]! + (q[i * 2 + 1]! - p[i * 2 + 1]!) * t,
    }
  }
}

/** A few points of a curve, for judging it without keeping it. */
export function sketch(c: Curve, count: number): { x: number; y: number }[] {
  return Array.from({ length: count + 1 }, (_, i) => {
    const { copy, frac } = copyAt(c, i / count)
    return plainTip(c, copy, frac)
  })
}

const traces = new WeakMap<Curve, Trace>()

export function trace(c: Curve): Trace {
  const known = traces.get(c)
  if (known) return known
  const count = copiesOf(c)
  const steps = stepsOf(c)
  const ends = c.morph && blendEnds(c, steps)
  const copies: Float32Array[] = []
  const lengths: Float32Array[] = []
  let inner = Infinity
  let outer = 0
  for (let copy = 0; copy < count; copy++) {
    const pts = new Float32Array((steps + 1) * 2)
    const length = new Float32Array(steps + 1)
    for (let i = 0; i <= steps; i++) {
      const p = ends ? ends(copy, i) : poseAt(c, copy, i / steps)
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
