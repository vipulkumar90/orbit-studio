import type { Curve } from './curve'

export interface Style {
  /** Ink at the centre. */
  ink: string
  /** Ink at the edge, or null for one ink. */
  ink2: string | null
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
}

/** Everything undo covers and autosave stores. */
export interface Art {
  /** null follows the theme until the first curve is finished. */
  paper: string | null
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
} as const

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

function isCurve(v: unknown): v is Curve {
  return (
    isRaw(v) &&
    (v.mode === 'inside' || v.mode === 'outside') &&
    (v.dir === 1 || v.dir === -1) &&
    [v.ring, v.wheel, v.repeat].every(Number.isInteger) &&
    within(v.ring, LIMITS.ring) &&
    within(v.wheel, LIMITS.wheel) &&
    (v.mode === 'outside' || (v.wheel as number) < (v.ring as number)) &&
    within(v.pen, LIMITS.pen) &&
    within(v.start, LIMITS.start) &&
    within(v.repeat, LIMITS.repeat) &&
    within(v.twist, LIMITS.twist) &&
    within(v.shrink, LIMITS.shrink) &&
    within(v.size, LIMITS.size)
  )
}

const isHex = (v: unknown) => typeof v === 'string' && HEX.test(v)

function isStyle(v: unknown): v is Style {
  return (
    isRaw(v) &&
    isHex(v.ink) &&
    (v.ink2 === null || isHex(v.ink2)) &&
    within(v.width, LIMITS.width) &&
    (v.line === 'solid' || v.line === 'dash' || v.line === 'dot')
  )
}

function isLayer(v: unknown): v is Layer {
  return (
    isRaw(v) &&
    typeof v.id === 'string' &&
    typeof v.visible === 'boolean' &&
    [v.x, v.y, v.rot].every(Number.isFinite) &&
    within(v.scale, LIMITS.scale) &&
    within(v.extent, [0, 1]) &&
    isCurve(v.curve) &&
    isStyle(v.style)
  )
}

/** Reads saved work. Anything damaged gives null, so the app opens fresh instead of crashing. */
export function parseArt(json: string | null): { art: Art; progress: number } | null {
  if (!json) return null
  try {
    const v: unknown = JSON.parse(json)
    if (!isRaw(v) || !Array.isArray(v.layers) || v.layers.length > MAX_LAYERS) return null
    if (!(v.paper === null || isHex(v.paper)) || !isCurve(v.curve) || !isStyle(v.style)) return null
    if (!v.layers.every(isLayer)) return null
    const { paper, layers, curve, style } = v as unknown as Art
    return {
      art: { paper, layers, curve, style },
      progress: within(v.progress, [0, 1]) ? v.progress : 0,
    }
  } catch {
    return null
  }
}
