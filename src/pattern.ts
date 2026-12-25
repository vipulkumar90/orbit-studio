import { REACH } from './curve'

/** Ways to repeat a layer around the middle of the paper. */
export const KINDS = ['ring', 'radial', 'mirror', 'grid', 'kaleido'] as const

export interface Pattern {
  kind: (typeof KINDS)[number]
  /** Copies round the middle, rows of a grid, or mirrors. */
  count: number
  /** How far the copies stand from the middle, in paper radii. */
  spread: number
  /** Size of each copy. */
  fit: number
}

/** Good places to start from. */
export const STARTS: Record<Pattern['kind'], Pattern> = {
  ring: { kind: 'ring', count: 6, spread: 0.6, fit: 0.42 },
  radial: { kind: 'radial', count: 8, spread: 0.35, fit: 0.6 },
  mirror: { kind: 'mirror', count: 1, spread: 0.35, fit: 0.65 },
  grid: { kind: 'grid', count: 3, spread: 0.65, fit: 0.32 },
  kaleido: { kind: 'kaleido', count: 6, spread: 0.35, fit: 0.65 },
}
export const COUNTS: Record<Pattern['kind'], readonly [number, number]> = {
  ring: [2, 12],
  radial: [2, 12],
  mirror: [1, 2],
  grid: [2, 5],
  kaleido: [2, 12],
}

/** Canvas order: x' = a x + c y + e, y' = b x + d y + f. */
export type Matrix = readonly [number, number, number, number, number, number]
export interface Instance {
  m: Matrix
  /** The wedge a kaleidoscope piece may show, as two angles. */
  wedge: readonly [number, number] | null
}

const ONCE: Instance[] = [{ m: [1, 0, 0, 1, 0, 0], wedge: null }]
/** Neighbouring kaleidoscope pieces overlap by this angle, or a hairline would show between them. */
const SEAM = 0.002

/** Turned by `a`, optionally flipped left to right first, after moving to (x, y) and scaling. */
function put(a: number, flip: boolean, x: number, y: number, k: number): Matrix {
  const c = Math.cos(a)
  const s = Math.sin(a)
  const h = flip ? -1 : 1
  return [c * h * k, s * h * k, -s * k, c * k, c * h * x - s * y, s * h * x + c * y]
}

/** Where every copy goes. The first is the one the handles belong to. */
export function instances(p: Pattern | null): Instance[] {
  if (!p) return ONCE
  const { count, fit } = p
  const out = p.spread * REACH
  const all: Instance[] = []
  const add = (m: Matrix, wedge: Instance['wedge'] = null) => all.push({ m, wedge })
  const turn = (Math.PI * 2) / count
  if (p.kind === 'ring') {
    for (let i = 0; i < count; i++)
      add([fit, 0, 0, fit, out * Math.sin(i * turn), -out * Math.cos(i * turn)])
  } else if (p.kind === 'radial') {
    for (let i = 0; i < count; i++) add(put(i * turn, false, 0, -out, fit))
  } else if (p.kind === 'mirror') {
    const y = count > 1 ? -out : 0
    add(put(0, false, out, y, fit))
    add(put(0, true, out, y, fit))
    if (count > 1) {
      // Upside down is half a turn plus a flip.
      add(put(Math.PI, true, out, y, fit))
      add(put(Math.PI, false, out, y, fit))
    }
  } else if (p.kind === 'grid') {
    for (let i = 0; i < count * count; i++) {
      const x = ((i % count) - (count - 1) / 2) * out
      const y = (Math.floor(i / count) - (count - 1) / 2) * out
      add([fit, 0, 0, fit, x, y])
    }
  } else {
    const half = turn / 2
    for (let i = 0; i < count; i++) {
      const up = i * turn - Math.PI / 2
      add(put(i * turn, false, 0, -out, fit), [up - SEAM, up + half + SEAM])
      add(put(i * turn, true, 0, -out, fit), [up - half - SEAM, up + SEAM])
    }
  }
  return all
}

export const apply = (m: Matrix, x: number, y: number) => ({
  x: m[0] * x + m[2] * y + m[4],
  y: m[1] * x + m[3] * y + m[5],
})
export function undoMatrix(m: Matrix, x: number, y: number) {
  const det = m[0] * m[3] - m[1] * m[2]
  const dx = x - m[4]
  const dy = y - m[5]
  return { x: (m[3] * dx - m[2] * dy) / det, y: (m[0] * dy - m[1] * dx) / det }
}
export const inWedge = (w: Instance['wedge'], x: number, y: number) => {
  if (!w) return true
  const a = Math.atan2(y, x) - w[0]
  return a - Math.PI * 2 * Math.floor(a / (Math.PI * 2)) <= w[1] - w[0]
}
