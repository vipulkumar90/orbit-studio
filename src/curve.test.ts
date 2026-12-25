import { describe, expect, it } from 'vitest'
import old from './fixtures.json'
import { parseArt } from './model'
import { PRESETS } from './presets'
import { TRACKS, trackOf } from './track'
import {
  carryProgress,
  lapsBetween,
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
const gear = { size: 0.4, ratio: 2, laps: 1, pen: 0.6, phase: 0 }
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
      { gears: [{ size: 0.5, ratio: 3, laps: 2, pen: 0.8, phase: 40 }] },
      { gears: [gear, { ...gear, laps: -3, ratio: 4 }, { ...gear, laps: 0 }] },
      { wave: 0.8, waves: 3, phase: 100 },
      { gears: [gear], wave: 0.5, waves: 2, points: 3 },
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

  it('draws old nested gears exactly as before', () => {
    const { style } = PRESETS[0]!
    for (const { c, at } of old) {
      const json = JSON.stringify({ paper: null, layers: [], curve: c, style })
      const curve = parseArt(json)!.art.curve
      for (const [p, x, y] of at) {
        expect(pose(curve, p!).x).toBeCloseTo(x!, 4)
        expect(pose(curve, p!).y).toBeCloseTo(y!, 4)
      }
    }
  })

  it('rolls gears inside gears without slipping', () => {
    const c: Curve = {
      ...base,
      gears: [
        { ...gear, ratio: 3 },
        { ...gear, laps: -2 },
      ],
    }
    const e = 1e-6
    const p = pose(c, 0.2)
    const q = pose(c, 0.2 + e)
    let [px, py, turn] = [p.hx, p.hy, p.spin]
    let turnNext = q.spin
    p.inner.forEach((g, i) => {
      const h = q.inner[i]!
      // Speeds seen from the hole: at the touching point the wheel must stand still in it.
      const at = Math.atan2(g.cy - py, g.cx - px)
      const spot = (centre: { cx: number; cy: number; spin: number }) => {
        const local = at - g.spin + centre.spin
        return [centre.cx + g.r * Math.cos(local), centre.cy + g.r * Math.sin(local)] as const
      }
      const wheel = spot(h)
      const swing = at + turnNext - turn
      const hole = [h.hx + g.hole * Math.cos(swing), h.hy + g.hole * Math.sin(swing)] as const
      const moved = Math.hypot(h.cx - g.cx, h.cy - g.cy)
      expect(Math.hypot(wheel[0] - hole[0], wheel[1] - hole[1])).toBeLessThan(moved * 1e-2)
      const next = p.inner[i + 1]
      if (next) [px, py] = [next.hx, next.hy]
      turn = g.spin
      turnNext = h.spin
    })
  })
})

describe('tracks that are not round', () => {
  const all: Curve[] = TRACKS.slice(1).flatMap((track) =>
    (['inside', 'outside'] as const).flatMap((mode) =>
      [12, 40, 72].map((wheel) => ({ ...base, track, mode, wheel, pen: 1, sides: 5 })),
    ),
  )

  it.each(all)('$track, $mode, $wheel teeth: closes, fits, never slips', (c) => {
    const a = pose(c, 0)
    const b = pose(c, 1)
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1e-6)
    expect(trace(c).outer).toBeLessThanOrEqual(REACH * 1.01)
    const track = trackOf(c)!
    const e = 1e-5
    const slips: number[] = []
    let slowest = Infinity
    let fastest = 0
    for (let i = 0; i < 60; i++) {
      const t = i / 60 + 0.003
      const p = pose(c, t)
      const q = pose(c, t + e)
      // Rigid motion of the wheel at the touching point: this is the slip.
      const da = q.spin - p.spin
      const mx = (p.cx + q.cx) / 2
      const my = (p.cy + q.cy) / 2
      const kx = (p.kx + q.kx) / 2
      const ky = (p.ky + q.ky) / 2
      const slip = Math.hypot(q.cx - p.cx - (ky - my) * da, q.cy - p.cy + (kx - mx) * da)
      const pace = Math.hypot(q.kx - p.kx, q.ky - p.ky)
      slips.push(slip / pace)
      slowest = Math.min(slowest, pace)
      fastest = Math.max(fastest, pace)
      for (let j = 0; j < 720; j += 5) {
        const [x, y] = [track.x[j]! * p.R, track.y[j]! * p.R]
        const wx = x * Math.cos(p.base) - y * Math.sin(p.base)
        const wy = x * Math.sin(p.base) + y * Math.cos(p.base)
        expect(Math.hypot(wx - p.cx, wy - p.cy)).toBeGreaterThan(p.r * 0.97)
      }
    }
    // The track is 720 short steps, so the sharpest corners show a trace of slip.
    expect(slips.reduce((x, y) => x + y) / slips.length).toBeLessThan(0.01)
    expect(Math.max(...slips)).toBeLessThan(0.05)
    expect(fastest / slowest).toBeLessThan(1.05)
  })

  it('stays recognisable with a small wheel and turns round for one that cannot fit', () => {
    const nearest = (wheel: number) =>
      Math.min(
        ...trackOf({ ...base, track: 'star', wheel })!.x.map((x, i) =>
          Math.hypot(x, trackOf({ ...base, track: 'star', wheel })!.y[i]!),
        ),
      )
    expect(nearest(8)).toBeLessThan(0.6)
    expect(nearest(80)).toBeGreaterThan(nearest(8))
  })

  it('follows a pointer all the way round', () => {
    const c: Curve = { ...base, track: 'star' }
    const b = pose(c, 0).base
    let laps = 0
    for (let i = 0; i < 90; i++) laps += lapsBetween(c, b, b + i * 0.07, b + (i + 1) * 0.07)
    expect(laps).toBeCloseTo(0.0 + (90 * 0.07) / (Math.PI * 2), 1)
  })
})

describe('blends', () => {
  const to: Curve = { ...base, ring: 100, wheel: 40, repeat: 4, taper: 0.5 }
  const blend = (t: number): Curve => ({ ...base, repeat: 2, twist: 9, morph: { to, t } })

  it('is exactly one curve at each end and halfway between in the middle', () => {
    const half = pose(blend(0.5), 0.4)
    const a = pose(blend(0), 0.4)
    const b = pose(blend(1), 0.4)
    expect(half.x).toBeCloseTo((a.x + b.x) / 2)
    expect(half.y).toBeCloseTo((a.y + b.y) / 2)
    const last = pose(blend(1), 0.999999)
    const real = pose(to, 0.999999)
    expect(last.x).toBeCloseTo(real.x, 2)
    expect(last.y).toBeCloseTo(real.y, 2)
    for (const t of [0, 0.3, 1]) {
      const { copies, steps } = trace(blend(t))
      expect(copies).toHaveLength(4)
      for (const c of copies) {
        expect(c[0]!).toBeCloseTo(c[steps * 2]!, 2)
        expect(c[1]!).toBeCloseTo(c[steps * 2 + 1]!, 2)
      }
    }
  })
})
