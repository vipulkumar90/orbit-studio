import { expect, it } from 'vitest'
import { lanes, parseHistory, prune, type Node } from './history'
import { PRESETS } from './presets'
import { blankArt } from './store'

const art = blankArt(PRESETS[0]!.curve, PRESETS[0]!.style)
const node = (id: string, parent: string | null): Node => ({
  id,
  parent,
  art,
  pending: false,
  thumb: '',
})
const tree = [node('a', null), node('b', 'a'), node('c', 'b'), node('d', 'a'), node('e', 'd')]

it('keeps the first line straight and gives branches a column of their own', () => {
  expect([...lanes(tree).values()].sort()).toEqual([0, 0, 0, 1, 1])
  expect(lanes(tree).get('e')).toBe(1)
  // Separate artworks one after another share a column.
  expect(Math.max(...lanes([node('a', null), node('b', null), node('c', null)]).values())).toBe(0)
})

it('drops the oldest first, never the current one, and keeps the rest joined', () => {
  const left = prune(tree, 'a', 3)
  expect(left.map((n) => n.id)).toEqual(['a', 'd', 'e'])
  expect(prune(tree, 'e', 4)[0]).toMatchObject({ id: 'b', parent: null })
  expect(prune(tree, 'e', 99, 10)).toHaveLength(1)
})

it('reads back what it saved and skips damaged states', () => {
  const saved: unknown[] = JSON.parse(JSON.stringify(tree)) as unknown[]
  saved[1] = { id: 'b', parent: 'a', art: { layers: 'no' } }
  const back = parseHistory(JSON.stringify(saved))
  expect(back.map((n) => [n.id, n.parent])).toEqual([
    ['a', null],
    ['c', null],
    ['d', 'a'],
    ['e', 'd'],
  ])
  expect(parseHistory('{')).toEqual([])
})
