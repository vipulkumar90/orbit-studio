import { describe, expect, it } from 'vitest'
import {
  carryProgress,
  PLAIN,
  petalsOf,
  pose,
  REACH,
  teethFor,
  trace,
  turnOptions,
  turnsOf,
  wheelStops,
  type Curve,
} from './curve'

const base: Curve = {
  ...PLAIN,
  ring: 96,
  wheel: 36,
  pen: 0.8,
}
const cases: Curve[] = [
  base,
  { ...base, mode: 'outside' },
  { ...base, ring: 105, wheel: 40, dir: -1 },
  { ...base, ring: 80, wheel: 33, mode: 'outside', start: 25 },
]

describe('gear curve', () => {
  it('derives petals and turns from teeth', () => {
    expect(petalsOf(base)).toBe(8)
    expect(turnsOf(base)).toBe(3)
  })

  it.each(cases)('closes exactly once: $mode $ring/$wheel', (c) => {
    const a = pose(c, 0)
    const b = pose(c, 1)
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1e-6)
    // The wheel is back at the start angle after each full turn, but the pen must not be.
    for (let turn = 1; turn < turnsOf(c); turn++) {
      const p = pose(c, turn / turnsOf(c))
      expect(Math.hypot(a.x - p.x, a.y - p.y)).toBeGreaterThan(1)
    }
  })

  it.each(cases)('rolls without slipping: $mode $ring/$wheel', (c) => {
    // The point of the wheel that touches the ring must be momentarily still.
    const e = 1e-7
    const p = pose(c, 0.2)
    const q = pose(c, 0.2 + e)
    const a = Math.atan2(p.cy, p.cx) + (c.mode === 'inside' ? 0 : Math.PI)
    const r = p.d / c.pen
    const da = q.spin - p.spin
    const vx = q.cx - p.cx - r * Math.sin(a) * da
    const vy = q.cy - p.cy + r * Math.cos(a) * da
    expect(Math.hypot(vx, vy)).toBeLessThan(Math.hypot(q.cx - p.cx, q.cy - p.cy) * 1e-3)
  })

  it('has as many outer tips as petals', () => {
    for (const c of cases) {
      const t = trace(c)
      const pts = t.copies[0]!
      const rad = Array.from({ length: t.steps }, (_, i) =>
        Math.hypot(pts[i * 2]!, pts[i * 2 + 1]!),
      )
      const tips = rad.filter(
        (v, i) => v >= rad[(i + 1) % t.steps]! && v > rad[(i + t.steps - 1) % t.steps]!,
      )
      expect(tips.length).toBe(petalsOf(c))
    }
  })

  it('stays inside the artwork circle for every petal count', () => {
    for (let petals = 2; petals <= 72; petals++) {
      expect(turnOptions(petals).length).toBeGreaterThan(0)
      const teeth = teethFor(petals, 0.4)
      for (const mode of ['inside', 'outside'] as const) {
        const c = { ...base, ...teeth, mode, pen: 1 }
        expect(petalsOf(c)).toBe(petals)
        expect(trace(c).outer).toBeLessThanOrEqual(REACH + 1e-6)
      }
    }
  })

  it('closes, keeps its symmetry and stays inside with every extra switched on', () => {
    const extras: Partial<Curve>[] = [
      { nest: 1, nestSpeed: 3, phase: 40 },
      { nest: 0.6, nestSpeed: -4 },
      { wave: 0.8, waves: 3, phase: 100 },
      { nest: 1, nestSpeed: 5, wave: 0.5, waves: 2, points: 3 },
    ]
    for (const c of cases) {
      for (const extra of extras) {
        const x = { ...c, pen: 1, ...extra }
        const { copies, steps, outer } = trace(x)
        const pts = copies[0]!
        expect(Math.hypot(pts[0]! - pts[steps * 2]!, pts[1]! - pts[steps * 2 + 1]!)).toBeLessThan(
          0.01,
        )
        expect(outer).toBeLessThanOrEqual(REACH + 0.01)
        // One petal's worth of the drawing, turned about the centre, lands on the drawing again.
        const n = petalsOf(x)
        const a = pose(x, 0.013)
        const b = pose(x, 0.013 + 1 / n)
        const turn = (x.dir * turnsOf(x) * Math.PI * 2) / n
        expect(a.x * Math.cos(turn) - a.y * Math.sin(turn)).toBeCloseTo(b.x, 4)
        expect(a.x * Math.sin(turn) + a.y * Math.cos(turn)).toBeCloseTo(b.y, 4)
      }
    }
  })

  it('shrinks the whole toy from copy to copy', () => {
    const c = { ...base, repeat: 3, taper: 0.5 }
    expect(pose(c, 0.99).R).toBeCloseTo(pose(c, 0).R / 2)
  })

  it('keeps the wheel in place when its size changes', () => {
    const at = (c: Curve, p: number) => {
      const { cx, cy } = pose(c, p)
      return Math.atan2(cy, cx)
    }
    for (const wheel of wheelStops(base)) {
      const b = { ...base, wheel, repeat: 3 }
      const a = { ...base, repeat: 3 }
      expect(Math.cos(at(a, 0.45) - at(b, carryProgress(a, b, 0.45)))).toBeCloseTo(1, 6)
    }
  })

  it('twists and shrinks each copy', () => {
    const t = trace({ ...base, repeat: 3, twist: 10, shrink: 0.5 })
    const first = (i: number) => [t.copies[i]![0]!, t.copies[i]![1]!] as const
    const angle = ([x, y]: readonly [number, number]) => (Math.atan2(y, x) * 180) / Math.PI
    expect(angle(first(2)) - angle(first(0))).toBeCloseTo(20, 3)
    expect(Math.hypot(...first(2))).toBeLessThan(Math.hypot(...first(0)))
  })
})
