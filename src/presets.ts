import { PLAIN, teethFor, type Curve } from './curve'
import { isDark, type Style } from './model'
import { PALETTES } from './palettes'
import { pick, type Random } from './random'

export interface Preset {
  id: string
  name: { en: string; ja: string }
  curve: Curve
  style: Style
}

const PEN: Style = {
  fill: 'solid',
  colors: ['#1F7DB0'],
  cycles: 1,
  alpha: 1,
  material: 'ink',
  width: 1.6,
  line: 'solid',
}

function preset(
  id: string,
  en: string,
  ja: string,
  curve: Partial<Curve> & Pick<Curve, 'ring' | 'wheel' | 'pen'>,
  ink: string,
  edge: string,
  width = 1.6,
): Preset {
  return {
    id,
    name: { en, ja },
    curve: { ...PLAIN, ...curve },
    style: { ...PEN, fill: 'blend', colors: [ink, edge], width },
  }
}

export const PRESETS: Preset[] = [
  preset(
    'dahlia',
    'Dahlia',
    'ダリア',
    { ring: 96, wheel: 40, pen: 0.86, repeat: 6, twist: 2.5, shrink: 0.55 },
    '#D9A520',
    '#D8432B',
    2,
  ),
  preset(
    'tidepool',
    'Tidepool',
    '潮だまり',
    { ring: 105, wheel: 45, pen: 0.92, repeat: 8, twist: 3, shrink: 0.35 },
    '#2A8C7E',
    '#4453C4',
    1.3,
  ),
  preset('lace', 'Lace', 'レース', { ring: 96, wheel: 58, pen: 0.72 }, '#E0718C', '#8A3A68', 1.4),
  preset(
    'clover',
    'Clover',
    'クローバー',
    { ring: 96, wheel: 72, pen: 0.92, repeat: 9, twist: 3.5, shrink: 0.6 },
    '#2A8C7E',
    '#6E8B3D',
  ),
  preset(
    'sundial',
    'Sundial',
    '日時計',
    { ring: 120, wheel: 50, pen: 1, repeat: 3, twist: 10, shrink: 0.3 },
    '#E5813A',
    '#D9A520',
  ),
  preset(
    'urchin',
    'Sea urchin',
    'うに',
    { ring: 100, wheel: 47, pen: 0.96 },
    '#4453C4',
    '#8A3A68',
    1.1,
  ),
  preset(
    'lantern',
    'Paper lantern',
    'ちょうちん',
    { ring: 96, wheel: 48, pen: 0.5, repeat: 18, twist: 10, shrink: 0 },
    '#D8432B',
    '#E5813A',
    1.4,
  ),
  preset(
    'snow',
    'Snow crystal',
    '雪の結晶',
    { ring: 96, wheel: 80, pen: 0.96, repeat: 7, twist: 0, shrink: 0.75 },
    '#1F7DB0',
    '#4453C4',
    1.4,
  ),
  preset(
    'origami',
    'Folded star',
    '折り星',
    { ring: 100, wheel: 40, pen: 0.66, repeat: 12, twist: 6, shrink: 0 },
    '#1F7DB0',
    '#2A8C7E',
    1.2,
  ),
  preset(
    'moth',
    'Moth',
    '蛾',
    { ring: 96, wheel: 32, pen: 0.95, repeat: 14, twist: 4, shrink: 0.6 },
    '#8A3A68',
    '#E5813A',
    1.2,
  ),
  preset(
    'halo',
    'Halo',
    '光の輪',
    { mode: 'outside', ring: 96, wheel: 28, pen: 0.8, repeat: 3, twist: 5, shrink: 0.4 },
    '#D9A520',
    '#E0718C',
  ),
  preset(
    'compass',
    'Compass',
    '羅針盤',
    { mode: 'outside', ring: 80, wheel: 50, pen: 1, repeat: 4, twist: 4, shrink: 0.45 },
    '#D8432B',
    '#1F7DB0',
    1.3,
  ),
]

export interface Shape {
  id: string
  name: { en: string; ja: string }
  curve: Curve
}

const shape = (
  id: string,
  en: string,
  ja: string,
  curve: Partial<Curve> & Pick<Curve, 'ring' | 'wheel' | 'pen'>,
): Shape => ({ id, name: { en, ja }, curve: { ...PLAIN, ...curve } })

/** Starting points for the shape picker. They only set the curve, so the ink stays the user's. */
export const SHAPES: Shape[] = [
  shape('flower', 'Flower', '花', {
    mode: 'outside',
    ring: 96,
    wheel: 12,
    pen: 1,
    repeat: 6,
    twist: 22.5,
    taper: 0.75,
  }),
  shape('star', 'Star', '星', { ring: 100, wheel: 40, pen: 0.66, repeat: 6, taper: 0.55 }),
  shape('mandala', 'Mandala', '曼荼羅', {
    ring: 96,
    wheel: 40,
    pen: 0.8,
    repeat: 5,
    twist: 7.5,
    taper: 0.7,
    wave: 0.35,
    waves: 2,
  }),
  shape('spiral', 'Spiral', 'らせん', {
    mode: 'outside',
    ring: 96,
    wheel: 96,
    pen: 0.8,
    repeat: 24,
    twist: 15,
    taper: 0.9,
  }),
  shape('heart', 'Heart', 'ハート', {
    mode: 'outside',
    ring: 96,
    wheel: 96,
    pen: 0.9,
    gears: [{ size: 0.5184, ratio: 6, laps: -4, pen: 0, phase: 0 }],
    wave: 0.8,
    repeat: 5,
    taper: 0.7,
  }),
  shape('orbit', 'Orbit', '軌道', { ring: 96, wheel: 48, pen: 0.55, repeat: 3, twist: 60 }),
  shape('snow', 'Snowflake', '雪の結晶', {
    ring: 96,
    wheel: 80,
    pen: 1,
    gears: [{ size: 0.216, ratio: 6, laps: 4, pen: 0, phase: 0 }],
    repeat: 3,
    taper: 0.5,
  }),
  shape('geometric', 'Geometric', '幾何学模様', {
    ring: 96,
    wheel: 24,
    pen: 0.3,
    repeat: 14,
    twist: 6,
    taper: 0.8,
    points: 1,
  }),
]

/** A random curve kept inside ranges that look good: no near-circles, no solid blocks of ink. */
export function surprise(paperIsDark: boolean, rnd: Random): { curve: Curve; style: Style } {
  const between = (lo: number, hi: number) => lo + rnd() * (hi - lo)
  const repeat = pick([1, 3, 5, 8, 12], rnd)
  const petals =
    repeat === 1 ? pick([16, 19, 24, 31, 36, 45], rnd) : pick([3, 4, 5, 6, 7, 8, 9, 12], rnd)
  // Only palettes made for paper this light or dark, so the ink always reads.
  const { colors } = pick(
    PALETTES.filter((p) => isDark(p.paper) === paperIsDark),
    rnd,
  )
  return {
    curve: {
      ...PLAIN,
      mode: rnd() < 0.75 ? 'inside' : 'outside',
      ...teethFor(petals, between(0.22, 0.72)),
      pen: Math.round(between(0.6, 1) * 100) / 100,
      repeat,
      twist: repeat === 1 ? 0 : Math.round(between(1.5, 180 / petals / Math.sqrt(repeat)) * 2) / 2,
      shrink: repeat === 1 ? 0 : pick([0, 0.3, 0.5, 0.7], rnd),
    },
    style: {
      ...PEN,
      fill: pick(['blend', 'blend', 'flow', 'cycle'] as const, rnd),
      colors,
      width: repeat * petals > 60 ? 1.1 : 1.6,
    },
  }
}
