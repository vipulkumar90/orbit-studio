import { beforeEach, describe, expect, it } from 'vitest'
import { parseArt } from './model'
import { PRESETS, surprise } from './presets'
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
    edit({ style: { ...style, ink: '#26282B' } })
    setProgress(0.7)
    undo()
    expect(live.progress).toBe(0.4)
    expect(get().art.style.ink).toBe('#26282B')
    undo()
    expect(live.progress).toBe(0.4)
    expect(get().art.style).toBe(style)
    undo()
    expect(live.progress).toBe(0)
    redo()
    redo()
    redo()
    expect(live.progress).toBe(0.7)
    expect(get().art.style.ink).toBe('#26282B')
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

describe('saved work', () => {
  it('survives a round trip', () => {
    drawOne()
    const json = JSON.stringify({ ...get().art, progress: 0.4 })
    expect(parseArt(json)).toEqual({ art: get().art, progress: 0.4 })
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
    for (let i = 0; i < 300; i++) {
      const s = surprise()
      expect(parseArt(JSON.stringify(blankArt(s.curve, s.style)))).not.toBeNull()
    }
  })
})
