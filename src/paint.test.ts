import { expect, it } from 'vitest'
import { PLAIN, pose, trace } from './curve'
import { HOME } from './model'
import { inkDistance, inkOf, toSvg as svgOf } from './paint'
import type { Art } from './model'
import { apply, instances, STARTS } from './pattern'
import { MATERIALS, type Style } from './model'
import { runs, walk } from './ink'
import { PRESETS } from './presets'

const { curve, style } = PRESETS[2]!
const toSvg = (art: Art, progress: number, paper: string | null) =>
  svgOf({ layers: inkOf(art, progress), paper, width: 1200, height: 900 })
const layer = {
  ...HOME,
  id: 'a',
  curve,
  style,
  extent: 1,
  visible: true,
  pattern: null,
  x: 50,
  rot: 30,
  scale: 2,
}

it('finds ink between samples on a moved, turned and scaled layer', () => {
  const pts = trace(curve).copies[0]!
  const mx = (pts[20]! + pts[22]!) / 2
  const my = (pts[21]! + pts[23]!) / 2
  const c = Math.cos(Math.PI / 6)
  const s = Math.sin(Math.PI / 6)
  expect(inkDistance(layer, 50 + 2 * (mx * c - my * s), 2 * (mx * s + my * c))).toBe(0)
  expect(inkDistance(layer, 5000, 0)).toBeGreaterThan(1000)
})

it('exports only visible layers and drawn ink', () => {
  const art = {
    paper: null,
    clear: false,
    layers: [layer, { ...layer, visible: false }],
    curve,
    style,
  }
  const count = (svg: string) => svg.split('<path').length - 1
  expect(count(toSvg(art, 0, null))).toBe(1)
  expect(count(toSvg(art, 0.5, null))).toBe(2)
  expect(toSvg(art, 0, null)).not.toContain('<rect')
  expect(toSvg(art, 0, '#ffffff')).toContain('fill="#ffffff"')
})

it('keeps the pen, the ink and the selectable line together on a curve with few points', () => {
  const c = { ...PLAIN, ring: 96, wheel: 24, pen: 0.8, points: 1 }
  const tip = pose(c, 0.125)
  let end = [0, 0]
  walk(c, { width: 1, alpha: 1 }, 2, 0, 0.125, (x, y) => (end = [x, y]))
  expect(end[0]).toBeCloseTo(tip.x, 2)
  expect(end[1]).toBeCloseTo(tip.y, 2)
  const half = { ...HOME, id: 'b', curve: c, style, extent: 0.125, visible: true, pattern: null }
  expect(inkDistance(half, tip.x, tip.y)).toBeLessThan(0.1)
  const beyond = pose(c, 0.25)
  expect(inkDistance(half, beyond.x, beyond.y)).toBeGreaterThan(50)
})

it('draws a line in stages exactly as in one go', () => {
  const pen = { width: 1, alpha: 1 }
  const c = { ...curve, repeat: 2, twist: 5 }
  const ends: number[][] = []
  for (const cuts of [
    [0, 1],
    [0, 0.13, 0.5, 0.61, 1],
  ]) {
    let length = 0
    let [px, py] = [0, 0]
    for (let i = 1; i < cuts.length; i++) {
      walk(c, pen, 2, cuts[i - 1]!, cuts[i]!, (x, y, start) => {
        if (!start) length += Math.hypot(x - px, y - py)
        ;[px, py] = [x, y]
      })
    }
    ends.push([length, px, py])
  }
  ends[0]!.forEach((v, i) => expect(ends[1]![i]).toBeCloseTo(v, 1))
})

it('changes colour at fixed places, however far the pen has got', () => {
  const s: Style = { ...style, fill: 'flow', colors: ['#ff0000', '#00ff00', '#0000ff'], cycles: 2 }
  const pass = { width: 1, alpha: 1 }
  const whole = runs(s, curve, pass, 0, 1)
  const early = runs(s, curve, pass, 0, whole[10]!.to)
  expect(early).toEqual(whole.slice(0, 11))
  // Late in the line it is on its way back to the first colour, so the seam does not show.
  expect(whole.at(-1)!.color!.slice(1, 3) > 'e0').toBe(true)
})

it('writes finite numbers for every material and fill', () => {
  for (const material of MATERIALS) {
    for (const fill of ['solid', 'blend', 'flow', 'cycle'] as const) {
      const art = {
        paper: null,
        clear: true,
        layers: [{ ...layer, style: { ...style, material, fill, alpha: 0.5 } }],
        curve,
        style,
      }
      expect(toSvg(art, 0, null)).not.toMatch(/NaN|undefined|Infinity/)
    }
  }
})

it('finds and exports every copy of an arranged layer', () => {
  const plain = { ...layer, x: 0, rot: 0, scale: 1, pattern: STARTS.radial }
  const tip = pose(curve, 0.3)
  for (const { m } of instances(plain.pattern)) {
    const at = apply(m, tip.x, tip.y)
    expect(inkDistance(plain, at.x, at.y)).toBeLessThan(0.5)
  }
  const art = { paper: null, clear: false, layers: [plain], curve, style }
  const svg = toSvg(art, 0, null)
  expect(svg.split('<use').length - 1).toBe(8)
  expect(toSvg({ ...art, layers: [{ ...plain, pattern: STARTS.kaleido }] }, 0, null)).toContain(
    'clip-path="url(#cut',
  )
})

it('gives every layer a group of its own and keeps the shape asked for', () => {
  const art = { paper: null, clear: false, layers: [layer, { ...layer, id: 'c' }], curve, style }
  const svg = toSvg(art, 0, null)
  expect(svg.match(/<g id="layer-\d"/g)).toEqual(['<g id="layer-1"', '<g id="layer-2"'])
  const [, , w, h] = /viewBox="([^"]+)"/.exec(svg)![1]!.split(' ').map(Number)
  expect(w! / h!).toBeCloseTo(4 / 3, 2)
})
