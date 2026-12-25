import { readArt, type Art } from './model'

/** Earlier states of the artwork, kept as a tree so that going back never throws anything away. */
export interface Node {
  id: string
  parent: string | null
  art: Art
  pending: boolean
  /** A small picture, as a data URL. */
  thumb: string
}

const MOST = 60
/** Characters of storage history may use. Browsers give a site about five million for everything. */
const BUDGET = 1_500_000

/** Drops the oldest states until the rest fits. Children of a dropped state move to its parent. */
export function prune(nodes: Node[], keep: string | null, most = MOST, budget = BUDGET): Node[] {
  let list = nodes
  const sizes = new Map(nodes.map((n) => [n.id, JSON.stringify(n).length]))
  let total = [...sizes.values()].reduce((a, b) => a + b, 0)
  while (list.length > 1 && (list.length > most || total > budget)) {
    const old = list.find((n) => n.id !== keep)!
    total -= sizes.get(old.id)!
    list = list
      .filter((n) => n !== old)
      .map((n) => (n.parent === old.id ? { ...n, parent: old.parent } : n))
  }
  return list
}

/**
 * Column of each state: a first child stays in line with its parent, later ones branch off. Columns
 * are used again once the line in them has ended.
 */
export function lanes(nodes: Node[]): Map<string, number> {
  const place = new Map(nodes.map((n, i) => [n.id, i]))
  const heir = new Map<string, string>()
  for (const n of nodes) if (n.parent && !heir.has(n.parent)) heir.set(n.parent, n.id)
  const out = new Map<string, number>()
  /** Row up to which each column is taken. */
  const taken: number[] = []
  for (const n of nodes) {
    if (out.has(n.id)) continue
    const line = [n.id]
    for (let next = heir.get(n.id); next; next = heir.get(next)) line.push(next)
    const from = place.get(n.parent ?? n.id)!
    const free = taken.findIndex((until) => until < from)
    const lane = free < 0 ? taken.length : free
    taken[lane] = place.get(line.at(-1)!)!
    for (const id of line) out.set(id, lane)
  }
  return out
}

/** Reads saved history, one state at a time, and drops anything damaged. */
export function parseHistory(json: string | null): Node[] {
  try {
    const v: unknown = JSON.parse(json ?? '[]')
    if (!Array.isArray(v)) return []
    const out: Node[] = []
    for (const n of v as Partial<Node>[]) {
      const art = readArt(n?.art)?.art
      if (!art || typeof n.id !== 'string' || out.some((o) => o.id === n.id)) continue
      const parent = out.some((o) => o.id === n.parent) ? n.parent! : null
      const thumb = typeof n.thumb === 'string' && n.thumb.startsWith('data:image/') ? n.thumb : ''
      out.push({ id: n.id, parent, art, pending: n.pending === true, thumb })
    }
    return out
  } catch {
    return []
  }
}
