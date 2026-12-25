import { expect, it } from 'vitest'
import { apply, instances, inWedge, KINDS, STARTS, undoMatrix } from './pattern'

it('places the right number of copies, and finds its way back', () => {
  const counts = KINDS.map((k) => instances(STARTS[k]).length)
  expect(counts).toEqual([6, 8, 2, 9, 12])
  for (const k of KINDS) {
    for (const { m } of instances({ ...STARTS[k], count: k === 'mirror' ? 2 : 4 })) {
      const p = apply(m, 30, -70)
      const q = undoMatrix(m, p.x, p.y)
      expect(q.x).toBeCloseTo(30)
      expect(q.y).toBeCloseTo(-70)
    }
  }
})

it('mirrors left to right and top to bottom', () => {
  const at = instances({ ...STARTS.mirror, count: 2 }).map(({ m }) => apply(m, 10, 20))
  for (const [i, sx, sy] of [
    [1, -1, 1],
    [2, 1, -1],
    [3, -1, -1],
  ] as const) {
    expect(at[i]!.x).toBeCloseTo(at[0]!.x * sx)
    expect(at[i]!.y).toBeCloseTo(at[0]!.y * sy)
  }
})

it('covers the paper once with kaleidoscope wedges', () => {
  const all = instances(STARTS.kaleido)
  for (let i = 0; i < 100; i++) {
    const a = i * 0.0628 + 0.01
    expect(all.filter((p) => inWedge(p.wedge, Math.cos(a), Math.sin(a)))).toHaveLength(1)
  }
})
