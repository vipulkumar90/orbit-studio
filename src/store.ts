import { useSyncExternalStore } from 'react'
import { carryProgress, type Curve } from './curve'
import { evolve, newSeed, type Design, type Part, type Strength } from './evolve'
import { parseHistory, prune, type Node } from './history'
import {
  HOME,
  isDark,
  MAX_LAYERS,
  PAPER,
  parseArt,
  readArt,
  type Art,
  type Layer,
  type Style,
} from './model'
import { drawPiece, inkOf, thicken } from './paint'
import { patchProject, type Project } from './projects'
import { render } from './render'
import type { Pattern } from './pattern'
import type { Param } from './params'
import { parseOwn, type Palette } from './palettes'
import { PRESETS } from './presets'

export type Tool = 'select' | 'draw' | 'transform' | 'layers' | 'presets'
export type Lang = 'en' | 'ja'
export type Mode = 'hand' | 'auto' | 'gesture'
export type Theme = 'light' | 'dark'

/** One undo step: the artwork and how much of the current curve was inked. */
export interface Moment {
  art: Art
  progress: number
  pending: boolean
  /** Its place in the history. */
  at: string | null
  /** The artwork in the collection it belongs to. */
  project: string
}

/** Six relatives of one design, and what they were made from. */
export interface Generation {
  base: Design
  items: Design[]
  seed: number
  strength: Strength
}

export interface State {
  art: Art
  past: Moment[]
  future: Moment[]
  tool: Tool
  /** Phone sheet or desktop panel. */
  panel: boolean
  selected: string | null
  /** Layers shown in place of the real ones, to try something out. Never saved. */
  draft: Layer[] | null
  /** Generations of variations, oldest first, and the one on show. */
  generations: Generation[]
  generation: number
  strength: Strength
  /** Parts of the design that variations leave alone. */
  held: Part[]
  /** Earlier states of the artwork, and the one being worked on. */
  history: Node[]
  at: string | null
  /** This artwork's entry in the collection. Every new artwork gets its own. */
  project: string
  /** The collection could not be written to. */
  unsaved: boolean
  /** How the current curve gets drawn. */
  mode: Mode
  playing: boolean
  reverse: boolean
  loop: boolean
  /** Pull pen and wheel to neat positions. */
  snap: boolean
  /** Short vibrations on phones that have them. */
  haptics: boolean
  /** Settings that sideways and up-down drags change in gesture mode. */
  dragX: Param | null
  dragY: Param | null
  /** Some ink of the current curve is on the paper. */
  inking: boolean
  /**
   * The current curve still has to be drawn, so its ghost shows. When false, the settings belong to
   * the curve that was just finished and changing them changes it.
   */
  pending: boolean
  /** The advanced settings are open. */
  advanced: boolean
  /** Colour slots that shuffling and palettes leave alone. */
  locks: boolean[]
  /** Palettes the user saved. */
  own: string[][]
  hint: boolean
  speed: number
  gears: boolean
  /** Hide the gears while the drawing plays. */
  bare: boolean
  /** Only the artwork and playback controls. */
  focus: boolean
  ghost: boolean
  grid: boolean
  lang: Lang
  theme: Theme
  notice: 'cleared' | 'full' | 'storageFailed' | null
}

export const newId = () => Math.random().toString(36).slice(2, 10)

const KEY = 'orbit-studio-art'
const OWN_KEY = 'orbit-studio-palettes'
const HISTORY_KEY = 'orbit-studio-history'
/** Most generations kept to go back to. */
const MOST_GENERATIONS = 12
const UNDO_STEPS = 100

const store = {
  read(key: string): string | null {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  },
  /** False when storage is full or blocked. The studio still works, it just cannot remember. */
  write(key: string, value: string): boolean {
    try {
      localStorage.setItem(key, value)
      return true
    } catch {
      return false
    }
  },
  drop(key: string) {
    try {
      localStorage.removeItem(key)
    } catch {
      // Blocked, so there is nothing to drop.
    }
  },
}

export const blankArt = (curve: Curve, style: Style): Art => ({
  paper: null,
  clear: false,
  layers: [],
  curve,
  style,
})

const saved = parseArt(store.read(KEY))
/**
 * A finished piece picks up where it was: its last curve is still the one being adjusted. Saving
 * splits the two apart, so this joins them again.
 */
function relink(art: Art): Art | null {
  const top = art.layers.at(-1)
  if (!top || top.extent < 1) return null
  const { curve, style } = art
  if (JSON.stringify([top.curve, top.style]) !== JSON.stringify([curve, style])) return null
  return { ...art, curve: top.curve, style: top.style }
}
const resting = saved && !saved.pending && !saved.progress ? relink(saved.art) : null
const art = resting ?? saved?.art ?? null
const { at, project } = (() => {
  try {
    return (JSON.parse(store.read(KEY) ?? 'null') ?? {}) as { at?: unknown; project?: unknown }
  } catch {
    return {}
  }
})()
const content = (a: Art) => JSON.stringify([a.layers, a.paper, a.clear])
/** The state being worked on shares its layers with the artwork, which is how `note` sees no change. */
const history = parseHistory(store.read(HISTORY_KEY)).map((n) =>
  art && n.id === at && content(n.art) === content(art) ? { ...n, art } : n,
)
const root = typeof document === 'undefined' ? null : document.documentElement
const calm =
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
const first = PRESETS[0]!

let state: State = {
  art: art ?? blankArt(first.curve, first.style),
  past: [],
  future: [],
  tool: 'draw',
  panel: typeof innerWidth !== 'undefined' && innerWidth >= 900,
  selected: null,
  draft: null,
  generations: [],
  generation: 0,
  strength: 'creative',
  held: [],
  history,
  at: history.find((n) => n.id === at)?.id ?? null,
  project: typeof project === 'string' ? project : newId(),
  unsaved: false,
  mode: !saved && !calm ? 'auto' : 'hand',
  playing: !saved && !calm,
  reverse: false,
  loop: false,
  snap: true,
  haptics: store.read('orbit-studio-haptics') !== 'off',
  dragX: 'twist',
  dragY: 'pen',
  inking: false,
  pending: !resting,
  advanced: false,
  locks: [],
  own: parseOwn(store.read(OWN_KEY)),
  hint: !saved,
  speed: 1,
  gears: true,
  bare: false,
  focus: false,
  ghost: true,
  grid: false,
  lang: root?.lang === 'ja' ? 'ja' : 'en',
  theme: root?.dataset.theme === 'dark' ? 'dark' : 'light',
  notice: null,
}

/** Values that change every frame. They live outside React so drawing never waits for a render. */
export const live = {
  progress: 0,
  /** Progress per second left over from a flick. */
  spin: 0,
  /** 0 to 1 while the whole artwork replays. */
  replay: null as number | null,
  /** Seconds left of the pause between loops. */
  hold: 0,
  /** When a setting of the coming curve last changed. */
  touched: -Infinity,
  /** The curve that just closed, and when, for its closing pulse. */
  closed: null as { layer: Layer; at: number } | null,
}

/** Progress of the ink that is really on the paper. Gesture mode shows a preview, not ink. */
export const inkShown = () => (state.mode === 'gesture' ? 0 : live.progress)

const listeners = new Set<() => void>()
export const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}
export const get = () => state
export function set(patch: Partial<State>) {
  state = { ...state, ...patch }
  listeners.forEach((fn) => fn())
}
export const useStore = <T>(select: (s: State) => T): T =>
  useSyncExternalStore(subscribe, () => select(state))

/** The canvas draws with the wheel. Otherwise it picks and moves finished curves. */
export const isDrawing = (s: Pick<State, 'tool' | 'selected'>) =>
  s.tool === 'draw' || (s.tool === 'presets' && !s.selected)

const progressListeners = new Set<(p: number) => void>()
export const onProgress = (fn: (p: number) => void) => {
  progressListeners.add(fn)
  return () => void progressListeners.delete(fn)
}
export function setProgress(p: number) {
  // Anything being tried out would hide the ink.
  if (state.draft) set({ draft: null })
  live.progress = Math.min(1, Math.max(0, p))
  const inking = live.progress > 0
  if (inking !== state.inking || (inking && !state.pending)) {
    set({ inking, pending: state.pending || inking })
  }
  progressListeners.forEach((fn) => fn(live.progress))
}
setProgress(saved?.progress ?? (calm ? 0.35 : 0))

// --- Edits and undo ---

let openKey: string | null = null
/** How things stood before the open run of edits, for `cancelEdit`. */
let before: (Moment & { past: Moment[]; future: Moment[]; mark: number }) | null = null
/** Progress when the undo list last changed. Ink drawn since then is its own undo step. */
let mark = 0
/** Ends the current run of small edits, so the next one gets its own undo step. */
export const seal = () => {
  openKey = null
}

const now = (): Moment => ({
  art: state.art,
  progress: live.progress,
  pending: state.pending,
  at: state.at,
  project: state.project,
})

/** Changes the artwork. Calls that share a `key` before the next `seal` become one undo step. */
export function edit(patch: Partial<Art>, key: string | null = null, extra: Partial<State> = {}) {
  const merge = key !== null && key === openKey
  openKey = key
  if (!merge)
    before = {
      art: state.art,
      past: state.past,
      future: state.future,
      progress: live.progress,
      pending: state.pending,
      at: state.at,
      project: state.project,
      mark,
    }
  mark = live.progress
  set({
    art: { ...state.art, ...patch },
    past: merge ? state.past : [...state.past, now()].slice(-UNDO_STEPS),
    future: [],
    notice: null,
    draft: null,
    ...extra,
  })
  clearTimeout(noting)
  noting = setTimeout(note, 500)
}

/** Takes back the run of edits still open under `key`, as if it never happened. */
export function cancelEdit(key: string) {
  if (openKey !== key || !before) return
  openKey = null
  const { art, past, future, progress, pending, at } = before
  clearTimeout(noting)
  set({ art, at, past, future, pending })
  setProgress(progress)
  mark = before.mark
}

// --- History ---

/** The state that was gone back to. Going on from it starts a branch, even if nothing followed it. */
let revisited: string | null = state.at
let noting: ReturnType<typeof setTimeout> | undefined

function picture(art: Art): string {
  if (typeof document === 'undefined') return ''
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  drawPiece(
    canvas,
    art.layers.filter((l) => l.visible),
    art.paper ?? PAPER[state.theme],
  )
  return canvas.toDataURL('image/webp', 0.7)
}

/**
 * Writes the artwork into the history. Small edits update the newest state. A milestone, or any
 * change after going back, adds a state of its own.
 */
function note(milestone = false) {
  clearTimeout(noting)
  const { art, at, pending } = state
  const old = state.history.find((n) => n.id === at)
  if (!art.layers.length && !old) return
  const was = old?.art
  if (was?.layers === art.layers && was.paper === art.paper && was.clear === art.clear) return
  const open = old && old.id !== revisited && !state.history.some((n) => n.parent === old.id)
  const next = { art, pending, thumb: picture(art) }
  if (open && !milestone) {
    return set({ history: state.history.map((n) => (n === old ? { ...n, ...next } : n)) })
  }
  const id = newId()
  const parent = old ? old.id : null
  set({ history: prune([...state.history, { id, parent, ...next }], id), at: id })
}

/** Goes back to an earlier state. What came after it stays in the history. */
export function revisit(id: string) {
  // First, as it may update the very state being gone back to.
  note()
  const node = state.history.find((n) => n.id === id)
  if (!node) return
  seal()
  stopMotion()
  const linked = node.pending ? null : relink(node.art)
  edit(linked ?? node.art, null, {
    at: id,
    pending: !linked,
    playing: false,
    selected: null,
  })
  revisited = id
  setProgress(0)
  mark = 0
}

/** Opens an artwork from the collection. The one on the table stays there, and undo returns to it. */
export function openProject(p: Pick<Project, 'id' | 'art' | 'progress' | 'pending'>): boolean {
  const read = readArt({ ...p.art, progress: p.progress, pending: p.pending })
  if (!read) return false
  note()
  seal()
  stopMotion()
  const linked = read.pending || read.progress ? null : relink(read.art)
  const art = linked ?? read.art
  const known = state.history.find((n) => content(n.art) === content(art))
  edit(art, null, {
    project: p.id,
    at: known?.id ?? null,
    history: state.history.map((n) => (n === known ? { ...n, art } : n)),
    pending: !linked,
    playing: false,
    selected: null,
    hint: false,
    tool: 'draw',
    mode: 'hand',
  })
  revisited = known?.id ?? null
  setProgress(read.progress)
  mark = live.progress
  note()
  return true
}

function stopMotion() {
  live.spin = 0
  live.hold = 0
  live.replay = null
  if (state.draft) set({ draft: null })
}

function travel(from: 'past' | 'future') {
  seal()
  stopMotion()
  const to = from === 'past' ? 'future' : 'past'
  const inked = state.mode !== 'gesture' && live.progress !== mark
  let step = state[from].at(-1)
  let rest = state[from].slice(0, -1)
  if (from === 'past' && (inked || (!step && inkShown() > 0))) {
    // Take back only the ink drawn since the last step, and leave the list alone.
    step = {
      art: state.art,
      progress: inked ? mark : 0,
      pending: true,
      at: state.at,
      project: state.project,
    }
    rest = state.past
  }
  if (!step) return
  const { art, progress, pending, at, project } = step
  clearTimeout(noting)
  set({
    art,
    at,
    project,
    draft: null,
    [from]: rest,
    [to]: [...state[to], now()],
    playing: false,
    pending,
    notice: null,
    selected: art.layers.some((l) => l.id === state.selected) ? state.selected : null,
  })
  setProgress(progress)
  mark = progress
}
export const undo = () => travel('past')
export const redo = () => travel('future')

const canAdd = () => {
  if (state.art.layers.length < MAX_LAYERS) return true
  set({ notice: 'full', playing: false })
  return false
}

/** Phones only: a touch pointer and a motor. */
export const canBuzz = 'vibrate' in navigator && matchMedia('(pointer: coarse)').matches
export function buzz(pattern: number | number[]) {
  // Browsers refuse, with a warning, until the page has been touched.
  if (canBuzz && state.haptics && navigator.userActivation?.hasBeenActive)
    navigator.vibrate(pattern)
}
export function setHaptics(haptics: boolean) {
  set({ haptics })
  store.write('orbit-studio-haptics', haptics ? 'on' : 'off')
}

/** Turns the ink drawn so far into a layer. */
export function keepInk() {
  const { art, theme } = state
  if (inkShown() <= 0) return
  stopMotion()
  if (!canAdd()) return
  const layer: Layer = {
    ...HOME,
    id: newId(),
    curve: art.curve,
    style: art.style,
    extent: live.progress,
    visible: true,
    pattern: null,
  }
  note()
  seal()
  // Undoing a closed curve should give an empty ring, not a finished curve waiting to be kept.
  if (layer.extent === 1) live.progress = 0
  // The paper now belongs to the artwork, so a theme switch cannot hide its ink.
  edit({ layers: [...art.layers, layer], paper: art.paper ?? PAPER[theme] })
  if (layer.extent === 1) buzz([10, 50, 18])
  if (layer.extent === 1) live.closed = { layer, at: performance.now() }
  setProgress(0)
  mark = 0
  set({ playing: false, pending: false })
  note(true)
}

/** Draws the rest of the curve at once. */
export function finish() {
  if (state.mode === 'gesture') set({ mode: 'hand' })
  setProgress(1)
  keepInk()
}

export function newArt() {
  note()
  seal()
  stopMotion()
  edit({ layers: [], paper: null, clear: false }, null, { at: null, project: newId() })
  setProgress(0)
  mark = 0
  set({ playing: false, pending: true, selected: null, notice: 'cleared', tool: 'draw' })
}

/** The finished curve that the current settings still belong to. */
export const finishedLayer = (s: State): Layer | undefined => {
  const top = s.art.layers.at(-1)
  const same = top?.curve === s.art.curve && top.style === s.art.style
  return !s.pending && same && top.extent === 1 ? top : undefined
}

/** Changes the current settings and, right after a curve is finished, that curve with them. */
function editDesign(patch: Partial<Pick<Art, 'curve' | 'style' | 'paper'>>, key: string | null) {
  const { art } = state
  const top = finishedLayer(state)
  const { curve, style } = { ...art, ...patch }
  if (top) {
    const layers = art.layers.map((l) => (l === top ? { ...l, curve, style } : l))
    edit({ ...patch, layers }, key)
  } else {
    live.touched = performance.now()
    edit(patch, key, { pending: true })
  }
}

export const editCurve = (patch: Partial<Curve>, key: string | null = null) =>
  editDesign({ curve: { ...state.art.curve, ...patch } }, key)

export const editStyle = (patch: Partial<Style>, key: string | null = null) =>
  editDesign({ style: { ...state.art.style, ...patch } }, key)

/** Recolours the current curve. The first curve on the paper brings the palette's background along. */
export function applyPalette(colors: string[], fill: Style['fill'], paper?: Palette['paper']) {
  seal()
  const { layers, style } = state.art
  const alone = layers.length === (finishedLayer(state) ? 1 : 0)
  editDesign({ style: { ...style, colors, fill }, ...(paper && alone && { paper }) }, null)
}

export function setOwn(own: string[][]) {
  store.write(OWN_KEY, JSON.stringify(own))
  set({ own })
}

/** Changes teeth without making the wheel jump to another part of the ring. */
export function editTeeth(patch: Partial<Curve>, key: string) {
  const last = { curve: state.art.curve, progress: live.progress }
  editCurve(patch, key)
  // Measure from where the drag began: a wheel that closes sooner holds less ink, and stepping
  // through one on the way to another size must not throw the rest away.
  const from = state.playing ? last : { curve: before!.art.curve, progress: before!.progress }
  if (from.progress) setProgress(carryProgress(from.curve, state.art.curve, from.progress))
  mark = live.progress
}

/** Focus mode only draws and plays, so other tools step aside. */
export function setFocus(focus: boolean) {
  if (focus && state.tool !== 'presets') setTool('draw')
  set({ focus, ...(focus && { selected: null, draft: null }) })
}

/** Travel direction follows the first drag. It mirrors nothing visible, so it is not an undo step. */
export function setDirection(dir: 1 | -1) {
  const { art } = state
  if (art.curve.dir !== dir) set({ art: { ...art, curve: { ...art.curve, dir } } })
}

export function editLayer(id: string, patch: Partial<Layer>, key: string | null = null) {
  edit({ layers: state.art.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)) }, key)
}

export function removeLayer(id: string) {
  note()
  seal()
  edit({ layers: state.art.layers.filter((l) => l.id !== id) })
  note(true)
  if (state.selected === id) set({ selected: null })
}

export function duplicateLayer(id: string) {
  if (!canAdd()) return
  const { layers } = state.art
  const at = layers.findIndex((l) => l.id === id)
  const source = layers[at]
  if (!source) return
  const copy = { ...source, id: newId(), x: source.x + 40, y: source.y + 40 }
  seal()
  edit({ layers: layers.toSpliced(at + 1, 0, copy) })
  set({ selected: copy.id })
}

export function moveLayer(id: string, by: 1 | -1) {
  const { layers } = state.art
  const at = layers.findIndex((l) => l.id === id)
  const to = at + by
  if (at < 0 || to < 0 || to >= layers.length) return
  seal()
  edit({ layers: layers.toSpliced(at, 1).toSpliced(to, 0, layers[at]!) })
}

/** Starts a new curve with these settings, and draws it unless it is only being looked at. */
export function loadCurve(curve: Curve, style: Style, draw = true) {
  seal()
  stopMotion()
  edit({ curve, style }, null, { pending: true, hint: false })
  setProgress(0)
  mark = 0
  // In gesture mode the new shape is there to be pulled about, not played.
  if (!draw) {
    live.touched = performance.now()
    set({ playing: false })
  } else if (state.mode !== 'gesture') set({ mode: 'auto', playing: true, reverse: false })
}

// --- Variations ---

/** What variations are made from and applied to. */
export function subject(s: State): Design & { is: 'selected' | 'finished' | 'next' } {
  const layer = s.art.layers.find((l) => l.id === s.selected)
  if (layer) return { curve: layer.curve, style: layer.style, is: 'selected' }
  const { curve, style } = s.art
  return { curve, style, is: finishedLayer(s) ? 'finished' : 'next' }
}

/** Puts a design in the subject's place, as one undo step. */
export function choose({ curve, style }: Design) {
  const { is } = subject(state)
  if (is === 'next') return loadCurve(curve, style)
  note()
  seal()
  if (is === 'selected') editLayer(state.selected!, { curve, style })
  else editDesign({ curve, style }, null)
  note(true)
}

/** Makes six relatives of the subject. */
export function vary(seed = newSeed()) {
  const { strength, held } = state
  const { curve, style } = subject(state)
  const base = { curve, style }
  const dark = isDark(state.art.paper ?? PAPER[state.theme])
  const items = evolve(base, seed, strength, held, dark)
  const generations = [...state.generations, { base, items, seed, strength }].slice(
    -MOST_GENERATIONS,
  )
  set({ generations, generation: generations.length - 1, draft: null })
}

/** Makes relatives and puts one on the paper straight away. */
export function accident() {
  vary()
  choose(state.generations.at(-1)!.items[0]!)
}

// --- Arrangements ---

/** Shows the selected layer, or all of them, repeated around the paper. Nothing is changed yet. */
export function tryPattern(pattern: Pattern | null) {
  live.spin = 0
  const { selected, art } = state
  set({
    draft: art.layers.map((l) => (!selected || l.id === selected ? { ...l, pattern } : l)),
  })
}

/** Shows two designs next to each other. */
export function compare(left: Design, right: Design) {
  const side = (d: Design, x: number): Layer => ({
    ...HOME,
    ...d,
    id: `side${x}`,
    x,
    scale: 0.5 / d.curve.size,
    extent: 1,
    visible: true,
    pattern: null,
  })
  stopMotion()
  set({ draft: [side(left, -212), side(right, 212)], playing: false })
}

export function applyDraft() {
  if (!state.draft) return
  note()
  seal()
  edit({ layers: state.draft })
  note(true)
}

export function setMode(mode: Mode) {
  stopMotion()
  const drawing = isDrawing(state)
  set({
    mode,
    playing: false,
    pending: true,
    hint: mode === 'gesture',
    tool: drawing ? state.tool : 'draw',
  })
}

const play = () => {
  stopMotion()
  // Playing backwards from an empty start means lifting off the finished curve.
  if (state.reverse && live.progress === 0) setProgress(1)
  set({ mode: 'auto', playing: true, hint: false, pending: true })
}
export const togglePlay = () => (state.playing ? set({ playing: false, hint: false }) : play())

export function restart() {
  setProgress(0)
  if (state.mode === 'auto') play()
  else stopMotion()
}

export function replay() {
  stopMotion()
  live.replay = 0
  set({ playing: false, hint: false })
}

export function setTool(tool: Tool) {
  seal()
  const selected = tool === 'draw' ? null : state.selected
  const drawing = isDrawing({ tool, selected })
  set({
    tool,
    selected,
    draft: null,
    panel: true,
    playing: state.playing && drawing,
    hint: state.hint && drawing,
  })
  if (!drawing) live.spin = 0
}

export function setTheme(theme: Theme) {
  if (root) root.dataset.theme = theme
  store.write('orbit-studio-theme', theme)
  set({ theme })
}

export function setLang(lang: Lang) {
  if (root) root.lang = lang
  store.write('orbit-studio-lang', lang)
  set({ lang })
}

// --- Autosave ---

/** Side of the pictures in the collection. */
const THUMB = 480

/** Puts the current artwork into the collection without waiting for the timer. */
export let shelveNow = () => Promise.resolve()

type Shelved = Pick<Project, 'id' | 'art' | 'progress' | 'pending'>
/** Artworks that are not in the collection yet. A failed one stays here and is tried again. */
const waiting = new Map<string, Shelved>()
/** The newest version of each, as pictures can be finished out of order. */
const newest = new Map<string, Shelved>()

async function putAway() {
  for (const [id, p] of waiting) {
    newest.set(id, p)
    const { art, progress, pending } = p
    // Nothing is worth a place until something is drawn. One that has a place can become empty.
    const make = art.layers.length > 0 || progress > 0
    try {
      await patchProject(id, { art, progress, pending, updated: Date.now() }, make)
      if (waiting.get(id) === p) waiting.delete(id)
      if (state.unsaved) set({ unsaved: false })
      const thumb = await thumbOf(art, progress)
      if (newest.get(id) === p) await patchProject(id, { thumb })
    } catch {
      if (!state.unsaved) set({ unsaved: true, notice: 'storageFailed' })
      return
    }
  }
}

export const thumbOf = (art: Art, progress: number) =>
  render({
    layers: thicken(inkOf(art, progress), THUMB, THUMB),
    paper: art.clear ? null : (art.paper ?? PAPER[state.theme]),
    ...{ width: THUMB, height: THUMB, type: 'image/png' },
  })

if (typeof window !== 'undefined') {
  const opening = state.art
  let last = ''
  let timer = 0
  let historyTimer = 0
  const saveHistory = () => {
    clearTimeout(historyTimer)
    historyTimer = 0
    store.write(HISTORY_KEY, JSON.stringify(state.history))
  }
  // The collection is written a little later than the artwork itself, as it also needs a picture.
  let projectTimer = 0
  let shelved = ''
  const jsonOf = (p: Shelved) => JSON.stringify([p.id, p.art, p.progress, p.pending])
  const shelve = (s: State = state) => {
    clearTimeout(projectTimer)
    projectTimer = 0
    // The opening demo is not the user's work.
    if (!s.art.layers.length && s.hint) return Promise.resolve()
    const p: Shelved = {
      ...{ id: s.project, art: s.art, pending: s.pending },
      progress: s.mode === 'gesture' ? 0 : live.progress,
    }
    const json = jsonOf(p)
    if (json !== shelved) waiting.set(p.id, p)
    shelved = json
    return putAway()
  }
  shelveNow = () => shelve()
  const saveAll = () => {
    note()
    save()
    void shelve()
    if (historyTimer) saveHistory()
  }
  const save = () => {
    // Someone who only watched the opening has made nothing yet, so they should see it again.
    if (state.art === opening && state.hint) return
    const json = JSON.stringify({
      ...state.art,
      progress: live.progress,
      pending: state.pending,
      at: state.at,
      project: state.project,
    })
    if (json === last) return
    last = json
    // The artwork matters more than its history, so that goes first when space runs out.
    if (!store.write(KEY, json)) {
      store.drop(HISTORY_KEY)
      store.write(KEY, json)
    }
  }
  // Work from before there was a history becomes its first state.
  if (!state.at) note()
  let savedArt = state.art
  let savedAt = state.at
  let shown = state
  if (state.art.layers.length) projectTimer = window.setTimeout(() => void shelve(), 1000)
  let savedHistory = history
  subscribe(() => {
    if (state.history !== savedHistory) {
      savedHistory = state.history
      clearTimeout(historyTimer)
      historyTimer = window.setTimeout(saveHistory, 600)
    }
    const before = shown
    shown = state
    // Another artwork is taking the table, so this one is put away first.
    if (state.project !== before.project) void shelve(before)
    if (state.art === savedArt && state.at === savedAt) return
    savedArt = state.art
    savedAt = state.at
    clearTimeout(timer)
    timer = window.setTimeout(save, 400)
    clearTimeout(projectTimer)
    projectTimer = window.setTimeout(() => void shelve(), 1500)
  })
  // The same artwork open in two tabs would overwrite itself, so this tab goes on with a copy.
  addEventListener('storage', (e) => {
    const old = state.project
    if (e.key !== KEY || !e.newValue?.includes(`"project":"${old}"`)) return
    const project = newId()
    const swap = (list: Moment[]) => list.map((m) => (m.project === old ? { ...m, project } : m))
    shown = { ...shown, project }
    set({ project, past: swap(state.past), future: swap(state.future) })
    // Changes that are on their way to the collection still get there, now as part of the copy.
    if (projectTimer) return
    // An unchanged copy only gets its own place once something changes in it.
    const progress = state.mode === 'gesture' ? 0 : live.progress
    shelved = jsonOf({ id: project, art: state.art, progress, pending: state.pending })
  })
  // Phones often drop a hidden tab without a pagehide.
  document.addEventListener('visibilitychange', () => document.hidden && saveAll())
  addEventListener('pagehide', saveAll)
  addEventListener('pointerup', seal)
  addEventListener('keyup', seal)
}
