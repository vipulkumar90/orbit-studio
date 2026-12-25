import { PLAIN, type Curve, type Gear } from './curve'
import { KINDS, type Pattern } from './pattern'
import { KNOTS, TRACKS, type TrackKind } from './track'

/** solid: first colour only. blend: centre to edge. flow: along the line. cycle: one per copy or petal. */
export const FILLS = ['solid', 'blend', 'flow', 'cycle'] as const
export const MATERIALS = ['ink', 'graphite', 'chalk', 'neon', 'metal', 'water', 'silk'] as const
export type Material = (typeof MATERIALS)[number]

export interface Style {
  fill: (typeof FILLS)[number]
  colors: string[]
  /** How many times `flow` runs through the colours. */
  cycles: number
  /** 1 is opaque. */
  alpha: number
  material: Material
  width: number
  line: 'solid' | 'dash' | 'dot'
}

/** Position, rotation and scale of a layer on the paper. */
export interface Place {
  x: number
  y: number
  rot: number
  scale: number
}

export interface Layer extends Place {
  id: string
  curve: Curve
  style: Style
  /** How much of the curve was drawn, 0 to 1. */
  extent: number
  visible: boolean
  /** How the layer is repeated around the paper, or null for once. */
  pattern: Pattern | null
}

/** Everything undo covers and autosave stores. */
export interface Art {
  /** null follows the theme until the first curve is finished. */
  paper: string | null
  /** Exports leave the paper out. */
  clear: boolean
  layers: Layer[]
  curve: Curve
  style: Style
}

export const PAPER = { light: '#ECEAE4', dark: '#1D1E1F' }
export const PAPERS = [
  '#ECEAE4',
  '#FBFAF7',
  '#E6D3CF',
  '#CFD9CC',
  '#C6D5DD',
  '#26364B',
  '#20342D',
  '#1D1E1F',
]
export const INKS = [
  '#26282B',
  '#6B7580',
  '#F2EFE8',
  '#D9A520',
  '#E5813A',
  '#D8432B',
  '#E0718C',
  '#8A3A68',
  '#4453C4',
  '#1F7DB0',
  '#2A8C7E',
  '#6E8B3D',
]
export const LIMITS = {
  ring: [24, 160],
  wheel: [6, 160],
  pen: [0.05, 1],
  start: [-180, 180],
  repeat: [1, 24],
  twist: [0, 60],
  shrink: [0, 0.9],
  size: [0.3, 1.3],
  width: [0.4, 12],
  scale: [0.1, 4],
  taper: [0, 0.9],
  holeSize: [0.05, 1.5],
  holeRatio: [2, 6],
  laps: [-6, 6],
  gearPen: [0, 1],
  sides: [3, 8],
  bend: [0, 1],
  knot: [0.4, 1],
  count: [1, 12],
  spread: [0, 1],
  fit: [0.1, 1],
  wave: [0, 0.8],
  waves: [1, 5],
  phase: [0, 360],
  points: [0, 24],
  cycles: [1, 24],
  alpha: [0.1, 1],
} as const

/** Most colours one curve can hold. */
export const MAX_COLORS = 6

/** Most gears inside the wheel. */
export const MAX_GEARS = 3

/** Longest piece a saved file may hold. Past this, redraws get slow on phones. */
export const MAX_LAYERS = 100

export const HOME: Place = { x: 0, y: 0, rot: 0, scale: 1 }

/** True when light marks read better than dark ones on this colour. */
export function isDark(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16)
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 128
}

const HEX = /^#[0-9a-f]{6}$/i
type Raw = Record<string, unknown>
const isRaw = (v: unknown): v is Raw => typeof v === 'object' && v !== null
const within = (v: unknown, [lo, hi]: readonly [number, number]): v is number =>
  typeof v === 'number' && v >= lo && v <= hi

const isGear = (v: unknown): v is Gear =>
  isRaw(v) &&
  Number.isInteger(v.ratio) &&
  Number.isInteger(v.laps) &&
  within(v.size, LIMITS.holeSize) &&
  within(v.ratio, LIMITS.holeRatio) &&
  within(v.laps, LIMITS.laps) &&
  within(v.pen, LIMITS.gearPen) &&
  within(v.phase, LIMITS.phase)

const isPattern = (v: unknown): v is Pattern =>
  isRaw(v) &&
  KINDS.includes(v.kind as Pattern['kind']) &&
  Number.isInteger(v.count) &&
  within(v.count, LIMITS.count) &&
  within(v.spread, LIMITS.spread) &&
  within(v.fit, LIMITS.fit)

function isCurve(v: unknown): v is Curve {
  return (
    isRaw(v) &&
    (v.mode === 'inside' || v.mode === 'outside') &&
    (v.dir === 1 || v.dir === -1) &&
    [v.ring, v.wheel, v.repeat, v.waves, v.points, v.sides].every(Number.isInteger) &&
    within(v.ring, LIMITS.ring) &&
    within(v.wheel, LIMITS.wheel) &&
    (v.mode === 'outside' || (v.wheel as number) < (v.ring as number)) &&
    within(v.pen, LIMITS.pen) &&
    within(v.start, LIMITS.start) &&
    within(v.repeat, LIMITS.repeat) &&
    within(v.twist, LIMITS.twist) &&
    within(v.shrink, LIMITS.shrink) &&
    within(v.size, LIMITS.size) &&
    within(v.taper, LIMITS.taper) &&
    Array.isArray(v.gears) &&
    v.gears.length <= MAX_GEARS &&
    v.gears.every(isGear) &&
    TRACKS.includes(v.track as TrackKind) &&
    within(v.sides, LIMITS.sides) &&
    within(v.bend, LIMITS.bend) &&
    Array.isArray(v.knots) &&
    v.knots.length === KNOTS &&
    v.knots.every((k) => within(k, LIMITS.knot)) &&
    (v.morph === null ||
      (isRaw(v.morph) &&
        within(v.morph.t, [0, 1]) &&
        isCurve(v.morph.to) &&
        v.morph.to.morph === null)) &&
    within(v.wave, LIMITS.wave) &&
    within(v.waves, LIMITS.waves) &&
    within(v.phase, LIMITS.phase) &&
    within(v.points, LIMITS.points)
  )
}

const isHex = (v: unknown): v is string => typeof v === 'string' && HEX.test(v)

export const isColors = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length > 0 && v.length <= MAX_COLORS && v.every(isHex)

/** An early version had one extra wheel that spun without rolling. This gear draws the same line. */
function updateCurve(v: Raw): Raw {
  const { nest, nestSpeed, ...rest } = v
  const curve: Raw = { ...PLAIN, ...rest }
  if (typeof nest === 'number' && nest > 0 && typeof nestSpeed === 'number') {
    const inside = v.mode === 'inside'
    const phase = typeof v.phase === 'number' ? v.phase : 0
    curve.gears = [
      {
        size: Math.min(LIMITS.holeSize[1], Math.max(LIMITS.holeSize[0], nest * 1.44)),
        ratio: 6,
        laps: nestSpeed + (inside ? 1 : -1),
        pen: 0,
        phase: (phase + (inside ? 180 : 0)) % 360,
      },
    ]
  }
  return curve
}

/** Brings a curve and style saved by an older version up to date. */
function update(v: unknown): unknown {
  if (!isRaw(v) || !isRaw(v.curve) || !isRaw(v.style)) return v
  const { ink, ink2, ...style } = v.style
  const old = ink !== undefined && {
    fill: ink2 ? 'blend' : 'solid',
    colors: ink2 ? [ink, ink2] : [ink],
  }
  return {
    ...v,
    curve: updateCurve(v.curve),
    ...(v.pattern === undefined && 'id' in v && { pattern: null }),
    style: { cycles: 1, alpha: 1, material: 'ink', ...style, ...old },
  }
}

function isStyle(v: unknown): v is Style {
  return (
    isRaw(v) &&
    FILLS.includes(v.fill as Style['fill']) &&
    isColors(v.colors) &&
    Number.isInteger(v.cycles) &&
    within(v.cycles, LIMITS.cycles) &&
    within(v.alpha, LIMITS.alpha) &&
    MATERIALS.includes(v.material as Material) &&
    within(v.width, LIMITS.width) &&
    (v.line === 'solid' || v.line === 'dash' || v.line === 'dot')
  )
}

function isLayer(v: unknown): v is Layer {
  return (
    isRaw(v) &&
    typeof v.id === 'string' &&
    typeof v.visible === 'boolean' &&
    // Far beyond anything a hand can drag to, but safe to calculate with.
    [v.x, v.y, v.rot].every((n) => within(n, [-1e6, 1e6])) &&
    within(v.scale, LIMITS.scale) &&
    within(v.extent, [0, 1]) &&
    (v.pattern === null || isPattern(v.pattern)) &&
    isCurve(v.curve) &&
    isStyle(v.style)
  )
}

/** Reads saved work. Anything damaged gives null, so the app opens fresh instead of crashing. */
export function parseArt(
  json: string | null,
): { art: Art; progress: number; pending: boolean | null } | null {
  if (!json) return null
  try {
    return readArt(JSON.parse(json))
  } catch {
    return null
  }
}

/** The same for work that is already parsed. */
export function readArt(raw: unknown): ReturnType<typeof parseArt> {
  try {
    const v = update(raw)
    if (!isRaw(v) || !Array.isArray(v.layers) || v.layers.length > MAX_LAYERS) return null
    if (!(v.paper === null || isHex(v.paper)) || !isCurve(v.curve) || !isStyle(v.style)) return null
    const layers = v.layers.map(update)
    if (!layers.every(isLayer)) return null
    const { paper, curve, style } = v as unknown as Art
    return {
      art: { paper, clear: v.clear === true, layers, curve, style },
      progress: within(v.progress, [0, 1]) ? v.progress : 0,
      // null for drawings saved before this was stored
      pending: typeof v.pending === 'boolean' ? v.pending : null,
    }
  } catch {
    return null
  }
}
