import { describe, expect, it } from 'vitest'
import { evolve, PARTS, STRENGTHS, type Design } from './evolve'
import { HOME, parseArt } from './model'
import { PRESETS, SHAPES } from './presets'
import { blankArt } from './store'

const { style } = PRESETS[0]!
const parents: Design[] = [...PRESETS, ...SHAPES.map((s) => ({ curve: s.curve, style }))]

describe('evolve', () => {
  it('repeats itself for the same seed, and only then', () => {
    const six = (seed: number) => JSON.stringify(evolve(parents[0]!, seed, 'creative', [], false))
    expect(six(7)).toBe(six(7))
    expect(six(7)).not.toBe(six(8))
  })

  it('makes six different designs that can be saved, from every parent', () => {
    for (const parent of parents) {
      for (const strength of STRENGTHS) {
        const six = evolve(parent, 3, strength, [], false)
        expect(new Set(six.map((d) => JSON.stringify(d.curve))).size).toBe(6)
        for (const { curve, style } of six) {
          expect(parseArt(JSON.stringify(blankArt(curve, style)))).not.toBeNull()
          const layer = { ...HOME, id: 'a', curve, style, extent: 1, visible: true, pattern: null }
          expect(layer.curve.morph).toBeNull()
        }
      }
    }
  })

  it('leaves held parts alone', () => {
    const parent = parents[3]!
    for (const part of PARTS) {
      const keys = {
        shape: ['mode', 'ring', 'wheel', 'track'],
        loops: ['pen', 'wave', 'gears'],
        complexity: ['repeat', 'twist', 'shrink', 'taper'],
        colors: ['fill', 'colors'],
        stroke: ['material', 'width', 'line'],
      }[part]
      const seen = (d: Design) => keys.map((k) => ({ ...d.curve, ...d.style })[k as 'pen'])
      for (const d of evolve(parent, 5, 'wild', [part], false))
        expect(seen(d)).toEqual(seen(parent))
    }
  })

  it('still makes six different ones when only the look may change', () => {
    for (const strength of STRENGTHS) {
      for (const look of ['colors', 'stroke'] as const) {
        const held = PARTS.filter((p) => p !== look)
        const six = evolve(parents[0]!, 1, strength, held, false)
        expect(new Set(six.map((d) => JSON.stringify(d.style))).size).toBeGreaterThan(2)
        for (const d of six) expect(d.curve.ring).toBe(parents[0]!.curve.ring)
      }
    }
  })

  it('keeps a blend a blend', () => {
    const curve = { ...parents[0]!.curve, morph: { to: parents[5]!.curve, t: 0.7 } }
    for (const d of evolve({ curve, style }, 2, 'gentle', [], false)) {
      expect(d.curve.morph!.to).toBe(parents[5]!.curve)
      expect(Math.abs(d.curve.morph!.t - 0.7)).toBeLessThan(0.2)
    }
  })
})
