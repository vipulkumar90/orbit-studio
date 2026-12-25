import { beforeEach, describe, expect, it } from 'vitest'
import { parseArt } from './model'
import { adopt, PALETTES, parseOwn, shuffle } from './palettes'
import { STARTS } from './pattern'
import { PRESETS, SHAPES, surprise } from './presets'
import {
  blankArt,
  duplicateLayer,
  edit,
  loadCurve,
  editCurve,
  get,
  keepInk,
  live,
  moveLayer,
  newArt,
  redo,
  removeLayer,
  seal,
  set,
  setProgress,
  undo,
  cancelEdit,
  editTeeth,
  finish,
  inkShown,
  setMode,
  applyPalette,
  editStyle,
  finishedLayer,
  accident,
  compare,
  restart,
  togglePlay,
  applyDraft,
  choose,
  revisit,
  tryPattern,
  vary,
} from './store'

const { curve, style } = PRESETS[0]!

beforeEach(() => {
  newArt() // clears the undo mark along with the ink
  seal()
  set({
    art: blankArt(curve, style),
    past: [],
    future: [],
    selected: null,
    notice: null,
    mode: 'hand',
    history: [],
    at: null,
    generations: [],
    held: [],
  })
})

const drawOne = (extent = 1) => {
  setProgress(extent)
  keepInk()
}

describe('studio', () => {
  it('turns finished ink into a layer and fixes the paper', () => {
    drawOne()
    expect(get().art.layers).toHaveLength(1)
    expect(get().art.paper).toBe('#ECEAE4')
    expect(live.progress).toBe(0)
    expect(get().pending).toBe(false)
  })

  it('makes one undo step from one slider drag', () => {
    for (const pen of [0.5, 0.6, 0.7]) editCurve({ pen }, 'pen')
    seal()
    editCurve({ pen: 0.9 }, 'pen')
    undo()
    expect(get().art.curve.pen).toBe(0.7)
    undo()
    expect(get().art.curve.pen).toBe(curve.pen)
    redo()
    redo()
    expect(get().art.curve.pen).toBe(0.9)
  })

  it('undo lifts half-drawn ink before it touches the artwork', () => {
    drawOne()
    setProgress(0.4)
    undo()
    expect(live.progress).toBe(0)
    expect(get().art.layers).toHaveLength(1)
    undo()
    expect(get().art.layers).toHaveLength(0)
  })

  it('takes back an edit a second finger interrupts', () => {
    editCurve({ pen: 0.5 })
    undo()
    setProgress(0.35)
    editTeeth({ wheel: 48 }, 'wheel')
    editTeeth({ wheel: 50 }, 'wheel')
    cancelEdit('wheel')
    expect(get().art.curve).toBe(curve)
    expect(get().past).toHaveLength(0)
    expect(get().future).toHaveLength(1)
    expect(live.progress).toBe(0.35)
  })

  it('undoes gesture edits even with hand-drawn ink waiting', () => {
    setProgress(0.4)
    setMode('gesture')
    editCurve({ pen: 0.3 }, 'shape')
    undo()
    expect(get().art.curve.pen).toBe(curve.pen)
  })

  it('never treats the gesture preview as ink', () => {
    setProgress(0.5)
    setMode('gesture')
    expect(inkShown()).toBe(0)
    keepInk()
    expect(get().art.layers).toHaveLength(0)
    finish()
    expect(get().art.layers[0]!.extent).toBe(1)
  })

  it('keeps ink when a wheel drag passes a size that closes sooner', () => {
    editCurve({ repeat: 1 })
    seal()
    setProgress(0.84)
    editTeeth({ wheel: 48 }, 'wheel')
    expect(live.progress).toBeCloseTo(0.2)
    editTeeth({ wheel: 40 }, 'wheel')
    expect(live.progress).toBeCloseTo(0.84)
  })

  it('gives unfinished ink back after a preset or a new artwork', () => {
    const p = PRESETS[3]!
    for (const wipe of [() => loadCurve(p.curve, p.style), newArt]) {
      setProgress(0.6)
      wipe()
      set({ playing: false })
      expect(live.progress).toBe(0)
      undo()
      expect(live.progress).toBe(0.6)
      expect(get().art.curve).toBe(curve)
    }
  })

  it('undoes a colour change without touching the ink, and redoes lifted ink', () => {
    setProgress(0.4)
    edit({ style: { ...style, colors: ['#26282B'] } })
    setProgress(0.7)
    undo()
    expect(live.progress).toBe(0.4)
    expect(get().art.style.colors).toEqual(['#26282B'])
    undo()
    expect(live.progress).toBe(0.4)
    expect(get().art.style).toBe(style)
    undo()
    expect(live.progress).toBe(0)
    redo()
    redo()
    redo()
    expect(live.progress).toBe(0.7)
    expect(get().art.style.colors).toEqual(['#26282B'])
  })

  it('undoes a closed curve to an empty ring', () => {
    drawOne()
    undo()
    expect(live.progress).toBe(0)
    redo()
    expect(get().art.layers).toHaveLength(1)
  })

  it('can undo a new artwork', () => {
    drawOne()
    newArt()
    expect(get().art.layers).toHaveLength(0)
    undo()
    expect(get().art.layers).toHaveLength(1)
  })

  it('reorders, copies and deletes layers', () => {
    drawOne()
    drawOne(0.5)
    const [a, b] = get().art.layers.map((l) => l.id)
    moveLayer(a!, 1)
    expect(get().art.layers.map((l) => l.id)).toEqual([b, a])
    moveLayer(a!, 1)
    expect(get().art.layers.map((l) => l.id)).toEqual([b, a])
    duplicateLayer(b!)
    expect(get().art.layers).toHaveLength(3)
    expect(get().art.layers[1]!.extent).toBe(0.5)
    removeLayer(b!)
    expect(get().art.layers.map((l) => l.id)).not.toContain(b)
  })
})

describe('after a curve is finished', () => {
  it('changes that curve until a new one begins', () => {
    drawOne()
    drawOne()
    editCurve({ pen: 0.3 }, 'pen')
    editStyle({ width: 5 })
    expect(get().pending).toBe(false)
    expect(get().art.layers.map((l) => l.curve.pen)).toEqual([curve.pen, 0.3])
    expect(get().art.layers[1]!.style.width).toBe(5)
    undo()
    undo()
    expect(get().art.layers[1]!.curve.pen).toBe(curve.pen)
    editCurve({ pen: 0.4 })
    expect(get().art.layers[1]!.curve.pen).toBe(0.4)
    set({ pending: true })
    editCurve({ pen: 0.9 })
    expect(get().art.layers[1]!.curve.pen).toBe(0.4)
    expect(finishedLayer(get())).toBeUndefined()
  })

  it('leaves half a curve that was kept alone', () => {
    drawOne(0.5)
    editCurve({ pen: 0.3 })
    expect(get().art.layers[0]!.curve.pen).toBe(curve.pen)
  })

  it('brings a palette background only while the paper holds nothing else', () => {
    drawOne()
    applyPalette(['#111111', '#222222'], 'blend', '#333333')
    expect(get().art.paper).toBe('#333333')
    undo()
    expect(get().art.paper).toBe('#ECEAE4')
    drawOne()
    applyPalette(['#111111', '#222222'], 'blend', '#333333')
    expect(get().art.paper).toBe('#ECEAE4')
  })
})

describe('palettes', () => {
  it('never touches locked colours', () => {
    const mine = ['#010101', '#020202', '#030303', '#040404']
    for (let i = 0; i < 50; i++) {
      const next = shuffle(mine, [false, true])
      expect(next).toHaveLength(4)
      expect(next[1]).toBe('#020202')
      expect(next.filter((c) => mine.includes(c))).toHaveLength(1)
    }
    expect(adopt(mine, [false, false, false, true], ['#aaaaaa', '#bbbbbb'])).toEqual([
      '#aaaaaa',
      '#bbbbbb',
      '#aaaaaa',
      '#040404',
    ])
  })

  it('ignores locks on colours that are gone', () => {
    const locked = [false, false, false, false, false, true]
    expect(adopt(['#010101', '#020202'], locked, ['#aaaaaa', '#bbbbbb', '#cccccc'])).toEqual([
      '#aaaaaa',
      '#bbbbbb',
      '#cccccc',
    ])
  })

  it('drops damaged saved palettes', () => {
    expect(parseOwn('[["#112233"],["red"],5]')).toEqual([['#112233']])
    expect(parseOwn('nope')).toEqual([])
  })
})

describe('saved work', () => {
  it('opens drawings saved before materials and nested gears', () => {
    const old = {
      mode: 'inside',
      ring: 96,
      wheel: 36,
      pen: 0.8,
      start: 0,
      repeat: 1,
      twist: 0,
      shrink: 0,
      size: 1,
      dir: 1,
    }
    const ink = { ink: '#D9A520', ink2: '#D8432B', width: 2, line: 'dash' }
    const place = { id: 'a', x: 1, y: 2, rot: 3, scale: 1, extent: 1, visible: true }
    const layers = [{ ...place, curve: old, style: { ...ink, ink2: null } }]
    const got = parseArt(JSON.stringify({ paper: null, layers, curve: old, style: ink }))!.art
    expect(got.style).toMatchObject({ fill: 'blend', colors: ['#D9A520', '#D8432B'], line: 'dash' })
    expect(got.layers[0]).toMatchObject({ x: 1, style: { fill: 'solid', colors: ['#D9A520'] } })
    expect(got.curve).toMatchObject({ wheel: 36, gears: [], points: 0 })
  })

  it('survives a round trip', () => {
    drawOne()
    const json = JSON.stringify({ ...get().art, progress: 0.4 })
    expect(parseArt(json)).toEqual({ art: get().art, progress: 0.4, pending: null })
  })

  it('rejects damaged files', () => {
    drawOne()
    const art = get().art
    const bad = [
      null,
      '',
      '{',
      '[]',
      '{}',
      JSON.stringify({ ...art, paper: 'red' }),
      JSON.stringify({ ...art, curve: { ...art.curve, wheel: 200 } }),
      JSON.stringify({ ...art, curve: { ...art.curve, repeat: 1e9 } }),
      JSON.stringify({ ...art, layers: [{ ...art.layers[0], scale: 0 }] }),
    ]
    for (const json of bad) expect(parseArt(json)).toBeNull()
  })

  it('accepts every preset and surprise', () => {
    for (const p of PRESETS) {
      expect(parseArt(JSON.stringify(blankArt(p.curve, p.style)))).not.toBeNull()
    }
    for (const s of SHAPES)
      expect(parseArt(JSON.stringify(blankArt(s.curve, style)))).not.toBeNull()
    for (const p of PALETTES) {
      expect(
        parseArt(JSON.stringify(blankArt(curve, { ...style, colors: p.colors }))),
      ).not.toBeNull()
    }
    for (let i = 0; i < 300; i++) {
      const s = surprise(i % 2 === 0, Math.random)
      expect(parseArt(JSON.stringify(blankArt(s.curve, s.style)))).not.toBeNull()
    }
  })
})

describe('variations', () => {
  it('replaces the finished curve instead of piling up, one undo step each', () => {
    drawOne()
    const before = get().art
    vary(1)
    choose(get().generations[0]!.items[0]!)
    choose(get().generations[0]!.items[1]!)
    expect(get().art.layers).toHaveLength(1)
    expect(get().art.layers[0]!.curve).toBe(get().generations[0]!.items[1]!.curve)
    expect(finishedLayer(get())).toBeDefined()
    undo()
    undo()
    expect(get().art).toBe(before)
  })

  it('changes only the selected layer', () => {
    drawOne()
    drawOne()
    const [low, top] = get().art.layers
    set({ selected: low!.id, tool: 'presets' })
    accident()
    expect(get().art.layers[0]!.curve).not.toBe(low!.curve)
    expect(get().art.layers[1]).toBe(top)
  })
})

describe('arranging', () => {
  it('only counts once applied', () => {
    drawOne()
    const { art } = get()
    tryPattern(STARTS.ring)
    expect(get().art).toBe(art)
    undo()
    redo()
    expect(get().draft).toBeNull()
    tryPattern(STARTS.ring)
    applyDraft()
    expect(get().art.layers[0]!.pattern).toEqual(STARTS.ring)
    expect(get().draft).toBeNull()
  })
})

describe('history', () => {
  it('branches after going back and loses nothing', () => {
    drawOne()
    const first = get().at!
    drawOne()
    const second = get().at!
    revisit(first)
    expect(get().art.layers).toHaveLength(1)
    drawOne()
    expect(get().history.map((n) => [n.parent, n.art.layers.length])).toEqual([
      [null, 1],
      [first, 2],
      [first, 2],
    ])
    revisit(second)
    expect(get().at).toBe(second)
    undo()
    expect(get().at).toBe(get().history[2]!.id)
  })

  it('starts a new line for a new artwork', () => {
    drawOne()
    newArt()
    drawOne()
    expect(get().history.map((n) => n.parent)).toEqual([null, null])
  })

  it('keeps edits made after going back apart from the state gone back to', () => {
    drawOne()
    const first = get().at!
    const before = get().art.layers
    revisit(first)
    editStyle({ width: 5 })
    drawOne()
    expect(get().history[0]!.art.layers).toBe(before)
    expect(get().history).toHaveLength(3)
  })

  it('remembers a transparent background', () => {
    drawOne()
    edit({ clear: true })
    revisit(get().at!)
    expect(get().art.clear).toBe(true)
  })

  it('keeps the state from before a layer was deleted', () => {
    drawOne()
    drawOne()
    removeLayer(get().art.layers[0]!.id)
    expect(get().history.map((n) => n.art.layers.length)).toEqual([1, 2, 1])
  })
})

describe('trying things out', () => {
  it('steps aside as soon as drawing starts', () => {
    drawOne()
    const { curve, style } = get().art
    for (const start of [togglePlay, restart, () => setProgress(0.2), () => setMode('auto')]) {
      compare({ curve, style }, { curve, style })
      expect(get().draft).toHaveLength(2)
      start()
      expect(get().draft).toBeNull()
    }
  })
})

it('always changes something when shuffling', () => {
  const { colors } = PALETTES[3]!
  for (let i = 0; i < 300; i++) {
    const next = shuffle(colors, [false, true])
    expect(next[0]).not.toBe(colors[0])
    expect(next[1]).toBe(colors[1])
  }
})
