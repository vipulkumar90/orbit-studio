import { copiesOf, petalsOf, PLAIN, sketch, teethFor, type Curve, type Gear } from './curve'
import { isDark, LIMITS, MATERIALS, type Style } from './model'
import { PALETTES } from './palettes'
import { copiesFor } from './params'
import { PRESETS, SHAPES, surprise } from './presets'
import { pick, seeded, type Random } from './random'

/** Turns one design into others: small steps, bold ones, or a fresh start. */

export interface Design {
  curve: Curve
  style: Style
}
export const STRENGTHS = ['gentle', 'creative', 'wild'] as const
export type Strength = (typeof STRENGTHS)[number]

/** Parts of a design that can be held still. Between them they cover every setting once. */
export const PARTS = ['shape', 'loops', 'complexity', 'colors', 'stroke'] as const
export type Part = (typeof PARTS)[number]

const CURVE_PARTS: Record<'shape' | 'loops' | 'complexity', (keyof Curve)[]> = {
  shape: ['mode', 'ring', 'wheel', 'track', 'sides', 'bend', 'knots', 'points', 'morph'],
  loops: ['pen', 'wave', 'waves', 'phase', 'gears'],
  complexity: ['repeat', 'twist', 'shrink', 'taper'],
}
const STYLE_PARTS: Record<'colors' | 'stroke', (keyof Style)[]> = {
  colors: ['fill', 'colors', 'cycles'],
  stroke: ['material', 'width', 'alpha', 'line'],
}

const copyKeys = <T>(to: T, from: T, keys: (keyof T)[]) => {
  for (const k of keys) to[k] = from[k]
}

/** `next` with every locked part, and the placing of the toy, as in `base`. */
function hold(next: Design, base: Design, locks: readonly Part[]): Design {
  const curve = {
    ...next.curve,
    size: base.curve.size,
    start: base.curve.start,
    dir: base.curve.dir,
  }
  const style = { ...next.style }
  for (const part of locks) {
    if (part === 'colors' || part === 'stroke') copyKeys(style, base.style, STYLE_PARTS[part])
    else copyKeys(curve, base.curve, CURVE_PARTS[part])
  }
  return { curve, style }
}

const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v))
const tidy = (v: number, step: number) => Number((Math.round(v / step) * step).toFixed(2))

// --- Mutations. Each makes one change that can be seen, sized by `far` (about 0.5 to 2). ---

type Change = (c: Curve, far: number, rnd: Random) => Partial<Curve>
const sign = (rnd: Random) => (rnd() < 0.5 ? -1 : 1)

const newPetals: Change = (c, far, rnd) => {
  const now = petalsOf(c)
  const step = Math.max(1, Math.round((1 + rnd() * 2) * far))
  const next = now <= 3 ? now + step : now + sign(rnd) * step
  return teethFor(clamp(next, [3, 36]), c.wheel / c.ring)
}
const newRatio: Change = (c, far, rnd) => {
  const petals = petalsOf(c)
  // One and two petals have a single way to close, so they gain some first.
  const n = petals < 5 ? petals + 3 : petals
  return teethFor(
    Math.min(n, 48),
    clamp(c.wheel / c.ring + sign(rnd) * (0.12 + 0.12 * far), [0.15, 0.85]),
  )
}
const newDepth: Change = (c, far, rnd) => {
  const by = 0.16 + 0.14 * far * rnd()
  return { pen: tidy(clamp(c.pen > 0.75 ? c.pen - by : c.pen + sign(rnd) * by, [0.3, 1]), 0.01) }
}
const newCopies: Change = (c, far, rnd) => {
  const repeat = clamp(
    c.repeat + Math.max(2, Math.round(3 * far * rnd() + 1)) * (c.repeat > 9 ? -1 : 1),
    [1, 16],
  )
  const spread = copiesFor(c, repeat)
  return {
    ...spread,
    ...(rnd() < 0.5
      ? { taper: tidy(clamp((c.taper || 0.2) + 0.2 * far, [0, 0.85]), 0.01) }
      : { shrink: tidy(clamp((c.shrink || 0.2) + 0.2 * far, [0, 0.85]), 0.01) }),
  }
}
const newTwist: Change = (c, far, rnd) => {
  const repeat = Math.max(4, c.repeat)
  const petal = 360 / petalsOf(c)
  // Shares of a petal keep the copies falling into place with each other.
  const share = pick([0.25, 0.5, 0.75, 1], rnd) * Math.min(1.5, far + 0.5)
  return {
    repeat,
    twist: tidy(clamp((petal * share) / repeat, [0.5, 60]), 0.5),
    taper: c.taper || 0.4,
  }
}
const newWave: Change = (c, far, rnd) => ({
  wave: tidy(c.wave > 0.4 ? 0.1 * rnd() : clamp(c.wave + 0.25 + 0.2 * far * rnd(), [0, 0.8]), 0.01),
  waves: pick([1, 2, 2, 3], rnd),
  phase: pick([0, 0, 90, 180], rnd),
})
const newGear = (rnd: Random): Gear => ({
  size: tidy(0.14 + 0.3 * rnd(), 0.01),
  ratio: pick([2, 3, 3, 4], rnd),
  laps: pick([-3, -2, -1, 1, 2, 3], rnd),
  pen: tidy(0.4 + 0.6 * rnd(), 0.01),
  phase: 0,
})
const newGears: Change = (c, _far, rnd) => {
  const [first, ...rest] = c.gears
  if (!first) return { gears: [newGear(rnd)] }
  return rnd() < 0.3
    ? { gears: rest }
    : { gears: [{ ...first, ...newGear(rnd), size: first.size }, ...rest] }
}
const newTrack: Change = (c, far, rnd) => {
  const track = pick(
    (['circle', 'ellipse', 'polygon', 'star'] as const).filter((k) => k !== c.track),
    rnd,
  )
  // A track with as many sides as petals keeps the whole drawing symmetrical.
  const petals = petalsOf(c)
  const sides =
    petals >= 3 && petals <= 8 ? petals : ([3, 4, 5, 6].find((n) => petals % n === 0) ?? 5)
  return { track, sides, bend: tidy(clamp(0.4 + 0.3 * far * rnd(), [0.3, 1]), 0.01) }
}
const newSide: Change = (c) =>
  c.mode === 'inside'
    ? { mode: 'outside' }
    : // A wheel as big as the ring only fits outside, so the teeth are chosen again.
      { mode: 'inside', ...(c.wheel >= c.ring && teethFor(Math.max(3, petalsOf(c)), 0.6)) }

/** What each of six variations changes first. Different leads are what keeps them apart. */
const LEADS: Record<'shape' | 'loops' | 'complexity', Change[]> = {
  shape: [newPetals, newRatio, newTrack, newSide],
  loops: [newDepth, newWave, newGears],
  complexity: [newCopies, newTwist],
}

// --- Judging ---

const POINTS = 420

interface Look {
  points: { x: number; y: number }[]
  dense: number
  open: boolean
}

function lookAt({ curve, style }: Design): Look {
  const points = sketch(curve, POINTS)
  let length = 0
  let inner = Infinity
  let outer = 0
  points.forEach((p, i) => {
    const away = Math.hypot(p.x, p.y)
    inner = Math.min(inner, away)
    outer = Math.max(outer, away)
    if (i) length += Math.hypot(p.x - points[i - 1]!.x, p.y - points[i - 1]!.y)
  })
  return {
    points,
    dense: (length * style.width) / (Math.PI * outer * outer || 1),
    // A bare ring, or something too small to see, is not worth showing.
    open: outer > 90 * curve.size && (outer - inner > outer * 0.12 || copiesOf(curve) > 3),
  }
}

/** How different two drawings look, 0 for the same: where their ink lies, on a coarse grid. */
function apart(a: Look, b: Look): number {
  const grid = (l: Look) => {
    const cells = new Float32Array(256)
    for (const p of l.points) {
      const x = Math.min(15, Math.max(0, Math.floor((p.x / 420 + 1) * 8)))
      const y = Math.min(15, Math.max(0, Math.floor((p.y / 420 + 1) * 8)))
      cells[y * 16 + x]! += 1 / l.points.length
    }
    return cells
  }
  const x = grid(a)
  const y = grid(b)
  return x.reduce((sum, v, i) => sum + Math.abs(v - y[i]!), 0) / 2
}

const good = (l: Look) => l.open && l.dense > 0.004 && l.dense < 0.75

/** Petals drawn in all. The coarse look misses how dense a drawing with hundreds of them is. */
const busy = ({ curve }: Design) => petalsOf(curve) * curve.repeat

// --- Making ---

/** `alone` numbers the variations when only the look may change, so that each one differs. */
function restyle(
  style: Style,
  strength: Strength,
  dark: boolean,
  rnd: Random,
  alone: number | null,
): Style {
  if (alone !== null) {
    const palettes = PALETTES.filter((p) => isDark(p.paper) === dark)
    const materials = MATERIALS.filter((m) => m !== style.material)
    const { colors } = palettes[alone % palettes.length]!
    return { ...style, colors, fill: 'blend', material: materials[alone % materials.length]! }
  }
  if (strength === 'gentle') return style
  const next = { ...style }
  if (strength === 'wild' || rnd() < 0.4) {
    // Its own colours the other way round, or a palette made for paper this light or dark.
    next.colors =
      strength === 'creative' && rnd() < 0.5
        ? style.colors.toReversed()
        : pick(
            PALETTES.filter((p) => isDark(p.paper) === dark),
            rnd,
          ).colors
    if (next.colors.length > 1) next.fill = pick(['blend', 'blend', 'flow', 'cycle'] as const, rnd)
  }
  if (rnd() < (strength === 'wild' ? 0.6 : 0.2)) next.material = pick(MATERIALS, rnd)
  return next
}

function child(
  base: Design,
  lead: number,
  strength: Strength,
  locks: readonly Part[],
  dark: boolean,
  rnd: Random,
): Design {
  const free = (['shape', 'loops', 'complexity'] as const).filter((p) => !locks.includes(p))
  const { morph } = base.curve
  // Relatives of a blend are blends too, a little nearer to one end or the other.
  const t = morph && clamp(morph.t + sign(rnd) * (0.06 + 0.12 * rnd()), [0.05, 0.95])
  let curve: Curve = { ...base.curve, morph: morph && { to: morph.to, t: tidy(t!, 0.01) } }
  if (strength === 'wild') {
    // A new family, then one twist of its own.
    const from = rnd()
    curve =
      from < 0.4
        ? pick(SHAPES, rnd).curve
        : from < 0.6
          ? pick(PRESETS, rnd).curve
          : surprise(dark, rnd).curve
    curve = hold({ curve: { ...PLAIN, ...curve }, style: base.style }, base, locks).curve
  }
  if (free.length) {
    const far = { gentle: 0.5, creative: 1.1, wild: 1.4 }[strength]
    const part = free[lead % free.length]!
    const leads = LEADS[part]
    curve = { ...curve, ...leads[Math.floor(lead / free.length) % leads.length]!(curve, far, rnd) }
    const extra = { gentle: 0, creative: 1, wild: 1 }[strength]
    for (let i = 0; i < extra; i++)
      curve = { ...curve, ...pick(LEADS[pick(free, rnd)], rnd)(curve, far, rnd) }
  }
  const style = restyle(base.style, strength, dark, rnd, free.length ? null : lead)
  // Even a wild relative keeps one trait of its parent.
  const kept = strength === 'wild' && free.length ? [...locks, pick(PARTS, rnd)] : locks
  const next = hold({ curve, style }, base, kept)
  if (!kept.includes('stroke')) {
    // Busy drawings get a finer line.
    const { dense } = lookAt(next)
    if (dense > 0.3)
      next.style.width = tidy(clamp((next.style.width * 0.3) / dense, [0.7, LIMITS.width[1]]), 0.1)
  }
  return next
}

/** `count` relatives of a design, different from it and from each other. The same seed gives the same ones. */
export function evolve(
  base: Design,
  seed: number,
  strength: Strength,
  locks: readonly Part[],
  dark: boolean,
  count = 6,
): Design[] {
  const rnd = seeded(seed)
  const pool: { design: Design; look: Look }[] = []
  for (let i = 0; i < count * 5; i++) {
    const design = child(base, i, strength, locks, dark, rnd)
    pool.push({ design, look: lookAt(design) })
  }
  const start = lookAt(base)
  const fine = pool.filter((p) => good(p.look) && busy(p.design) <= Math.max(200, busy(base)))
  const from = fine.length >= count ? fine : pool
  const chosen: typeof pool = []
  while (chosen.length < count && from.length) {
    // Next comes whichever is furthest from everything already on show.
    let best = 0
    let most = -1
    from.forEach((p, i) => {
      let near = Math.min(...[start, ...chosen.map((c) => c.look)].map((l) => apart(l, p.look)))
      // A gentle step should still look like its parent.
      if (strength === 'gentle') near = Math.min(near, 0.45 - apart(start, p.look) / 4)
      if (near > most) {
        most = near
        best = i
      }
    })
    chosen.push(from.splice(best, 1)[0]!)
  }
  return chosen.map((c) => c.design)
}

export const newSeed = () => Math.floor(Math.random() * 100_000)
