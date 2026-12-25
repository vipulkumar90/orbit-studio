import { copiesOf, copyAt, petalsOf, trace, type Curve } from './curve'
import type { Material, Style } from './model'

/**
 * How ink looks. A material is a few plain strokes ("passes") laid over each other, so canvas, PNG
 * and SVG all draw the same thing. All lengths here are multiples of the line width.
 */
export interface Pass {
  width: number
  alpha: number
  /** Mixes the colour with white (up to 1) or black (down to -1). */
  tone?: number
  /** Distance to the left of the true line. */
  side?: number
  /** How far that distance wanders. */
  sway?: number
  /** Moves the pass toward the light, whichever way the line runs. */
  light?: number
  dash?: number[]
}

const PASSES: Record<Material, Pass[]> = {
  ink: [{ width: 1, alpha: 1 }],
  graphite: [
    { width: 1, alpha: 0.26, sway: 0.08 },
    { width: 0.42, alpha: 0.5, side: -0.24, sway: 0.2, dash: [5.3, 0.5, 2.1, 0.35, 8.7, 0.6] },
    { width: 0.36, alpha: 0.45, side: 0.2, sway: 0.22, dash: [3.1, 0.4, 6.7, 0.7, 1.9, 0.5] },
  ],
  chalk: [
    { width: 0.9, alpha: 0.3, sway: 0.1 },
    { width: 0.4, alpha: 0.75, side: -0.32, sway: 0.16, dash: [0.9, 0.35, 0.4, 0.25, 1.7, 0.5] },
    { width: 0.42, alpha: 0.8, sway: 0.14, dash: [1.3, 0.3, 0.6, 0.45, 2.3, 0.35, 0.3, 0.2] },
    { width: 0.36, alpha: 0.7, side: 0.34, sway: 0.18, dash: [0.5, 0.4, 1.1, 0.3, 0.3, 0.55] },
  ],
  neon: [
    { width: 4.2, alpha: 0.09 },
    { width: 2.3, alpha: 0.2 },
    { width: 1, alpha: 1 },
    { width: 0.34, alpha: 0.9, tone: 0.68 },
  ],
  metal: [
    { width: 1.1, alpha: 1, tone: -0.5 },
    { width: 0.74, alpha: 1, light: 0.1 },
    { width: 0.26, alpha: 0.95, tone: 0.72, light: 0.24 },
  ],
  water: [
    { width: 2.8, alpha: 0.24, sway: 0.22 },
    { width: 1.5, alpha: 0.22, side: 0.2, sway: 0.4 },
    { width: 0.24, alpha: 0.42, tone: -0.12, side: 1.32, sway: 0.22 },
    { width: 0.24, alpha: 0.42, tone: -0.12, side: -1.32, sway: 0.22 },
  ],
  silk: [
    { width: 0.26, alpha: 0.95, tone: -0.22, side: -0.48, sway: 0.16 },
    { width: 0.24, alpha: 0.95, side: -0.16, sway: 0.2 },
    { width: 0.22, alpha: 0.95, tone: 0.42, side: 0.16, sway: 0.16 },
    { width: 0.26, alpha: 0.95, tone: -0.08, side: 0.48, sway: 0.2 },
  ],
}

/** Dash lengths of each line kind. */
const DASHES = { solid: [], dash: [5, 4], dot: [0.01, 2.6] }

/** A chosen line kind wins over the material's own broken strokes. */
export const passesOf = (s: Style): Pass[] => PASSES[s.material]
export const dashOf = (s: Style, p: Pass): number[] =>
  (s.line === 'solid' ? (p.dash ?? []) : DASHES[s.line]).map((n) => n * s.width)
/** Broken strokes keep square ends, or round caps would close their gaps. */
export const capOf = (s: Style, p: Pass): 'butt' | 'round' =>
  s.line === 'solid' && p.dash ? 'butt' : 'round'

/** How far ink reaches to either side of the true line. */
export const spreadOf = (s: Style) =>
  s.width *
  Math.max(
    ...passesOf(s).map((p) => p.width / 2 + Math.abs(p.side ?? 0) + (p.sway ?? 0) + (p.light ?? 0)),
  )

// --- Colour ---

const bytes = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  return [n >> 16, (n >> 8) & 255, n & 255] as const
}
export function mix(a: string, b: string, t: number): string {
  const x = bytes(a)
  const y = bytes(b)
  return `#${x
    .map((v, i) =>
      Math.round(v + (y[i]! - v) * t)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`
}
export const toned = (hex: string, tone = 0) =>
  tone ? mix(hex, tone > 0 ? '#ffffff' : '#000000', Math.abs(tone)) : hex

/** Pieces of one colour that `flow` and `cycle` split the line into, or 0 when one paint does it all. */
export function piecesOf(s: Style, c: Curve): number {
  if (s.colors.length < 2) return 0
  if (s.fill === 'cycle') return copiesOf(c) > 1 ? copiesOf(c) : petalsOf(c)
  return s.fill === 'flow' ? Math.min(480, Math.max(120, s.cycles * s.colors.length * 14)) : 0
}

export function pieceColor(s: Style, piece: number, pieces: number): string {
  const { colors } = s
  if (s.fill === 'cycle') return colors[piece % colors.length]!
  const at = (((piece + 0.5) / pieces) * s.cycles * colors.length) % colors.length
  const i = Math.floor(at)
  // The last colour runs back into the first, so a closed curve has no seam.
  return mix(colors[i]!, colors[(i + 1) % colors.length]!, at - i)
}

/** Colour under the pen tip. */
export function tipColor(s: Style, c: Curve, progress: number): string {
  const pieces = piecesOf(s, c)
  if (!pieces) return s.fill === 'solid' ? s.colors[0]! : s.colors.at(-1)!
  return pieceColor(s, Math.min(pieces - 1, Math.floor(progress * pieces)), pieces)
}

// --- Line ---

/** Calls back with every point of one pass between two progress values. */
export function walk(
  curve: Curve,
  pass: Pass,
  width: number,
  from: number,
  to: number,
  point: (x: number, y: number, start: boolean) => void,
) {
  const { steps, copies, lengths } = trace(curve)
  const count = copies.length
  const side = (pass.side ?? 0) * width
  const sway = (pass.sway ?? 0) * width
  const shift = (pass.light ?? 0) * width * -0.707
  const bent = side !== 0 || sway !== 0
  for (let copy = copyAt(curve, from).copy; copy < count; copy++) {
    const a = Math.max(0, from * count - copy) * steps
    const b = Math.min(1, to * count - copy) * steps
    if (b <= 0) return
    if (a >= b) continue
    const pts = copies[copy]!
    const length = lengths[copy]!
    const at = (t: number, start: boolean) => {
      const i = Math.min(steps - 1, Math.floor(t))
      const f = t - i
      const ax = pts[i * 2]!
      const ay = pts[i * 2 + 1]!
      let x = ax + (pts[i * 2 + 2]! - ax) * f
      let y = ay + (pts[i * 2 + 3]! - ay) * f
      if (bent) {
        const p = f ? i : Math.max(0, i - 1)
        const tx = pts[i * 2 + 2]! - pts[p * 2]!
        const ty = pts[i * 2 + 3]! - pts[p * 2 + 1]!
        const s = (length[i]! + (length[i + 1]! - length[i]!) * f) / width
        const drift = Math.sin(s * 0.31 + copy) * 0.6 + Math.sin(s * 0.83 + side) * 0.4
        const off = (side + sway * drift) / (Math.hypot(tx, ty) || 1)
        x -= ty * off
        y += tx * off
      }
      point(x + shift, y + shift, start)
    }
    at(a, true)
    for (let i = Math.floor(a) + 1; i < b; i++) at(i, false)
    at(b, false)
  }
}

/** Line length behind this point on its copy: where its dashes resume. */
export function lengthAt(curve: Curve, progress: number): number {
  const { steps, lengths } = trace(curve)
  const { copy, frac } = copyAt(curve, progress)
  const i = Math.min(steps - 1, Math.floor(frac * steps))
  const row = lengths[copy]!
  return row[i]! + (row[i + 1]! - row[i]!) * (frac * steps - i)
}

/** One stroke per colour piece and, when dashes have to resume mid-line, per copy. */
export function runs(style: Style, curve: Curve, pass: Pass, from: number, to: number) {
  const out: { from: number; to: number; color: string | null; offset: number }[] = []
  const pieces = piecesOf(style, curve)
  const dashed = dashOf(style, pass).length > 0
  const cuts = [from, to]
  for (let k = Math.floor(from * pieces) + 1; k < to * pieces; k++) cuts.push(k / pieces)
  // Every copy starts its dashes afresh; a stroke that starts at 0 gets that for free.
  if (dashed && (from > 0 || pieces)) {
    for (let k = Math.floor(from * copiesOf(curve)) + 1; k < to * copiesOf(curve); k++)
      cuts.push(k / copiesOf(curve))
  }
  cuts.sort((a, b) => a - b)
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1]!
    const b = cuts[i]!
    if (b - a < 1e-9) continue
    const piece = Math.min(pieces - 1, Math.floor(((a + b) / 2) * pieces))
    out.push({
      from: a,
      to: b,
      color: pieces ? toned(pieceColor(style, piece, pieces), pass.tone) : null,
      offset: dashed && a > 0 ? lengthAt(curve, a) : 0,
    })
  }
  return out
}
