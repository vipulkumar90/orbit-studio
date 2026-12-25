import { useSyncExternalStore } from 'react'
import { carryProgress, type Curve } from './curve'
import { HOME, MAX_LAYERS, PAPER, parseArt, type Art, type Layer, type Style } from './model'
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
}

export interface State {
  art: Art
  past: Moment[]
  future: Moment[]
  tool: Tool
  /** Phone sheet or desktop panel. */
  panel: boolean
  selected: string | null
  /** How the current curve gets drawn. */
  mode: Mode
  playing: boolean
  reverse: boolean
  loop: boolean
  /** Pull pen and wheel to neat positions. */
  snap: boolean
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
  notice: 'cleared' | 'full' | null
}

const KEY = 'orbit-studio-art'
const OWN_KEY = 'orbit-studio-palettes'
const UNDO_STEPS = 100

const store = {
  read(key: string): string | null {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  },
  write(key: string, value: string) {
    try {
      localStorage.setItem(key, value)
    } catch {
      // Storage is full or blocked. The studio still works, it just cannot remember.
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
/** Reopening a finished piece picks up where it was: its last curve is still the one being adjusted. */
const resting = (() => {
  const top = saved?.art.layers.at(-1)
  if (!saved || !top || saved.pending || saved.progress > 0 || top.extent < 1) return false
  const { curve, style } = saved.art
  if (JSON.stringify([top.curve, top.style]) !== JSON.stringify([curve, style])) return false
  Object.assign(saved.art, { curve: top.curve, style: top.style })
  return true
})()
const root = typeof document === 'undefined' ? null : document.documentElement
const calm =
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
const first = PRESETS[0]!

let state: State = {
  art: saved?.art ?? blankArt(first.curve, first.style),
  past: [],
  future: [],
  tool: 'draw',
  panel: typeof innerWidth !== 'undefined' && innerWidth >= 900,
  selected: null,
  mode: !saved && !calm ? 'auto' : 'hand',
  playing: !saved && !calm,
  reverse: false,
  loop: false,
  snap: true,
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

const progressListeners = new Set<(p: number) => void>()
export const onProgress = (fn: (p: number) => void) => {
  progressListeners.add(fn)
  return () => void progressListeners.delete(fn)
}
export function setProgress(p: number) {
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
      mark,
    }
  mark = live.progress
  set({
    art: { ...state.art, ...patch },
    past: merge ? state.past : [...state.past, now()].slice(-UNDO_STEPS),
    future: [],
    notice: null,
    ...extra,
  })
}

/** Takes back the run of edits still open under `key`, as if it never happened. */
export function cancelEdit(key: string) {
  if (openKey !== key || !before) return
  openKey = null
  const { art, past, future, progress, pending } = before
  set({ art, past, future, pending })
  setProgress(progress)
  mark = before.mark
}

function stopMotion() {
  live.spin = 0
  live.hold = 0
  live.replay = null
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
    step = { art: state.art, progress: inked ? mark : 0, pending: true }
    rest = state.past
  }
  if (!step) return
  const { art, progress, pending } = step
  set({
    art,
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

export const newId = () => Math.random().toString(36).slice(2, 10)

const canAdd = () => {
  if (state.art.layers.length < MAX_LAYERS) return true
  set({ notice: 'full', playing: false })
  return false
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
  }
  seal()
  // Undoing a closed curve should give an empty ring, not a finished curve waiting to be kept.
  if (layer.extent === 1) live.progress = 0
  // The paper now belongs to the artwork, so a theme switch cannot hide its ink.
  edit({ layers: [...art.layers, layer], paper: art.paper ?? PAPER[theme] })
  if (layer.extent === 1) live.closed = { layer, at: performance.now() }
  setProgress(0)
  mark = 0
  set({ playing: false, pending: false })
}

/** Draws the rest of the curve at once. */
export function finish() {
  if (state.mode === 'gesture') set({ mode: 'hand' })
  setProgress(1)
  keepInk()
}

export function newArt() {
  seal()
  stopMotion()
  edit({ layers: [], paper: null })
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
  set({ focus, ...(focus && { selected: null }) })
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
  seal()
  edit({ layers: state.art.layers.filter((l) => l.id !== id) })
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

export function setMode(mode: Mode) {
  stopMotion()
  const drawing = state.tool === 'draw' || state.tool === 'presets'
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
  const drawing = tool === 'draw' || tool === 'presets'
  set({ tool, panel: true, playing: state.playing && drawing, hint: state.hint && drawing })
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

if (typeof window !== 'undefined') {
  const opening = state.art
  let last = ''
  let timer = 0
  const save = () => {
    // Someone who only watched the opening has made nothing yet, so they should see it again.
    if (state.art === opening && state.hint) return
    const json = JSON.stringify({
      ...state.art,
      progress: live.progress,
      pending: state.pending,
    })
    if (json !== last) store.write(KEY, (last = json))
  }
  let savedArt = state.art
  subscribe(() => {
    if (state.art === savedArt) return
    savedArt = state.art
    clearTimeout(timer)
    timer = window.setTimeout(save, 400)
  })
  // Phones often drop a hidden tab without a pagehide.
  document.addEventListener('visibilitychange', () => document.hidden && save())
  addEventListener('pagehide', save)
  addEventListener('pointerup', seal)
  addEventListener('keyup', seal)
}
