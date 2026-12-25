import { isColors, MAX_COLORS } from './model'
import { pick } from './random'

export interface Palette {
  id: string
  name: { en: string; ja: string }
  colors: string[]
  /** Background these colours were chosen on. */
  paper: string
}

const palette = (id: string, en: string, ja: string, paper: string, ...colors: string[]) => ({
  id,
  name: { en, ja },
  colors,
  paper,
})

export const PALETTES: Palette[] = [
  palette('aurora', 'Aurora', 'オーロラ', '#14232B', '#5BE0A5', '#37B5B0', '#5C86E0', '#A66FD0'),
  palette('sakura', 'Sakura', '桜', '#FBF4F3', '#E58FA6', '#D4587C', '#A8506E', '#7A8F5A'),
  palette('ocean', 'Deep Ocean', '深海', '#0F2233', '#2F7FC2', '#38B2C4', '#8FE0D8', '#E9C37B'),
  palette('vintage', 'Vintage Ink', '古いインク', '#EDE6D6', '#2B3A55', '#7A2F2B', '#8C6A2F'),
  palette('sunset', 'Sunset', '夕焼け', '#2A1F33', '#F7B24A', '#EF7547', '#D6456A', '#8A4AA0'),
  palette(
    'cosmic',
    'Cosmic Dust',
    '宇宙のちり',
    '#17171F',
    '#E8D9B8',
    '#C98FA8',
    '#7D7FC9',
    '#4FA3B8',
  ),
  palette(
    'garden',
    'Japanese Garden',
    '日本庭園',
    '#EDEFE6',
    '#3F6B45',
    '#8A9A3B',
    '#B5452F',
    '#4A5A60',
  ),
  palette('mono', 'Monochrome', 'モノクロ', '#FBFAF7', '#1E1F21', '#5A5D61', '#94979B'),
  palette(
    'pastel',
    'Pastel Dreams',
    'パステルの夢',
    '#3A3D4E',
    '#F6B8C6',
    '#F8DCA6',
    '#B4E3CB',
    '#B5C7F2',
  ),
]

/** Evenly bright all the way round, so no stretch of the line drops out. */
export const RAINBOW = ['#E2474B', '#EC9A2E', '#C9C234', '#3FAE6B', '#3A8FD6', '#9A5BC8']

/** New colours for every slot that is not locked. They all come from one palette, so they get along. */
export function shuffle(colors: string[], locked: boolean[]): string[] {
  const kept = colors.filter((_, i) => locked[i])
  // The palette already in use would change nothing.
  const source = pick(PALETTES.filter((p) => p.colors.some((c) => !colors.includes(c)))).colors
  // Colours already in use go to the back of the queue.
  const fresh = source.filter((c) => !colors.includes(c)).sort(() => Math.random() - 0.5)
  const queue = [...fresh, ...source.filter((c) => colors.includes(c) && !kept.includes(c))]
  return colors.map((c, i) => (locked[i] ? c : (queue.shift() ?? pick(pick(PALETTES).colors))))
}

/** Fits new colours around the locked ones. */
export const adopt = (colors: string[], locked: boolean[], next: string[]): string[] =>
  // A lock can outlive its colour when a preset with fewer colours is loaded, so only real ones count.
  Array.from(
    { length: Math.max(next.length, colors.findLastIndex((_, i) => locked[i]) + 1) },
    (_, i) => (locked[i] && colors[i]) || next[i % next.length]!,
  ).slice(0, MAX_COLORS)

export const MAX_OWN = 24

/** Reads saved palettes and drops anything damaged. */
export function parseOwn(json: string | null): string[][] {
  try {
    const v: unknown = JSON.parse(json ?? '[]')
    return Array.isArray(v) ? v.filter(isColors).slice(0, MAX_OWN) : []
  } catch {
    return []
  }
}
