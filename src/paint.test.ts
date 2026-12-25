import { expect, it } from 'vitest'
import { trace } from './curve'
import { HOME } from './model'
import { inkDistance, toSvg } from './paint'
import { PRESETS } from './presets'

const { curve, style } = PRESETS[2]!
const layer = { ...HOME, id: 'a', curve, style, extent: 1, visible: true, x: 50, rot: 30, scale: 2 }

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
  const art = { paper: null, layers: [layer, { ...layer, visible: false }], curve, style }
  const count = (svg: string) => svg.split('<path').length - 1
  expect(count(toSvg(art, 0, null))).toBe(1)
  expect(count(toSvg(art, 0.5, null))).toBe(2)
  expect(toSvg(art, 0, null)).not.toContain('<rect')
  expect(toSvg(art, 0, '#ffffff')).toContain('fill="#ffffff"')
})
