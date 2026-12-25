import {
  copiesOf,
  copyAt,
  lapsBetween,
  penShare,
  pose,
  rolling,
  spanOf,
  turnsOf,
  wheelStops,
  type Curve,
} from './curve'
import { instances, undoMatrix, type Matrix } from './pattern'
import { trackOf } from './track'
import { passesOf, tipColor } from './ink'
import { PAPER, isDark, LIMITS, type Layer, type Place } from './model'
import {
  drawGears,
  drawGrid,
  drawLayer,
  drawTip,
  nearestInk,
  layerReach,
  sizeHandle,
  strokeCurve,
  strokePass,
  type Grip,
} from './paint'
import { nudgeParam } from './params'
import {
  cancelEdit,
  editCurve,
  editLayer,
  editTeeth,
  buzz,
  get,
  isDrawing,
  inkShown,
  keepInk,
  live,
  onProgress,
  seal,
  set,
  setDirection,
  setProgress,
  subscribe,
  type State,
} from './store'

const TAU = Math.PI * 2
/** Paper units that must fit on screen from the centre out, ring included. */
const FRAME = 445
const ZOOM = [0.3, 12] as const
const INTRO_STOP = 0.35
/** Pixels of dragging that cover a setting's whole range in gesture mode. */
const GESTURE_SPAN = 700
const PULSE_MS = 700
const SETTLE_MS = 140
/** A full redraw slower than this is too slow to follow a slider. */
const ROUGH_MS = 60
/** Colors, paper and modes blend over this long. */
const BLEND_MS = 240
/** Frames in a row under 30 a second before the picture gets fewer pixels. */
const SLOW_FRAMES = 45
/** How long the preview stays strong after a change. */
const SHOW_MS = 1300

export interface Insets {
  top: number
  right: number
  bottom: number
  left: number
}

export interface Stage {
  setInsets(i: Insets): void
  zoomBy(factor: number): void
  fit(): void
  /** Turns the wheel by some degrees, for the keyboard. */
  turn(degrees: number): void
  dispose(): void
}

type Drag =
  | { kind: 'wheel'; angle: number; time: number; before: number }
  /** Pressed on the pen: the first move decides between sliding it and turning the wheel. */
  | { kind: 'pen?'; x: number; y: number; angle: number; dx: number; dy: number }
  /** dx, dy: from the finger to the handle's centre, so grabbing its edge never makes it jump. */
  | { kind: 'pen'; dx: number; dy: number }
  | { kind: 'size'; dx: number; dy: number }
  | { kind: 'shape'; x: number; y: number; from: Curve }
  | { kind: 'pan' }
  | { kind: 'move'; id: string; copy: Matrix; dx: number; dy: number }
  | { kind: 'rotate'; id: string; offset: number }
  | { kind: 'scale'; id: string; ratio: number }

const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v))
const wrap = (a: number) => a - TAU * Math.round(a / TAU)

export const paperOf = (s: State) => s.art.paper ?? PAPER[s.theme]
export const layerOf = (s: State): Layer | undefined =>
  s.art.layers.find((l) => l.id === s.selected)

/** Seconds a full drawing takes at normal speed: long curves speed up so none of them drags on. */
function duration(s: State) {
  const { curve } = s.art
  return clamp(turnsOf(curve) * copiesOf(curve) * 1.3, [5, 16])
}

export function createStage(canvas: HTMLCanvasElement): Stage {
  const ctx = canvas.getContext('2d')!
  const base = document.createElement('canvas')
  const baseCtx = base.getContext('2d')!
  /** One canvas per pass of the material. Each holds opaque ink, so new ink joins it without a seam. */
  const wet: CanvasRenderingContext2D[] = []
  const ghost = document.createElement('canvas')
  const ghostCtx = ghost.getContext('2d')!
  const calm = matchMedia('(prefers-reduced-motion: reduce)')

  let width = 0
  let height = 0
  let dpr = 1
  let insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 }
  // The camera eases to where the insets want it. pan and zoom are the user's own offsets.
  let cam: { x: number; y: number; fit: number } | null = null
  let pan = { x: 0, y: 0 }
  let zoom = 1

  const target = () => {
    const w = Math.max(80, width - insets.left - insets.right)
    const h = Math.max(80, height - insets.top - insets.bottom)
    return { x: insets.left + w / 2, y: insets.top + h / 2, fit: Math.min(w, h) / (FRAME * 2) }
  }
  const scale = () => cam!.fit * zoom
  const toPaper = (x: number, y: number) => ({
    x: (x - cam!.x - pan.x) / scale(),
    y: (y - cam!.y - pan.y) / scale(),
  })
  const aim = (c: CanvasRenderingContext2D) =>
    c.setTransform(
      scale() * dpr,
      0,
      0,
      scale() * dpr,
      (cam!.x + pan.x) * dpr,
      (cam!.y + pan.y) * dpr,
    )

  // --- Drawing ---

  let baseKey: unknown[] = []
  let baseView: number[] = []
  /** Milliseconds the last full redraw of the layers took. */
  let baseCost = 0
  /** The last full redraw used plain ink to keep up with a moving control. */
  let rough = false
  let changed = -Infinity
  let lastView: number[] = []
  let moved = -Infinity
  /** The layers on screen are a moved picture and still need a sharp redraw. */
  let settling = false
  let ghostKey: unknown[] = []
  let wetKey: unknown[] = []
  let wetTo = 0
  const same = (a: unknown[], b: unknown[]) =>
    a.length === b.length && a.every((v, i) => v === b[i])
  const wipe = (c: CanvasRenderingContext2D) => {
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, canvas.width, canvas.height)
  }

  /**
   * Paper, grid and finished layers. Redrawn only when one of them changes. When that is slow and
   * only the view moves, the last picture is moved instead and redrawn once the view rests.
   */
  function paintBase(s: State, view: number[]) {
    const layers = live.replay === null ? (s.draft ?? s.art.layers) : null
    const paper = paperOf(s)
    const key = [paper, s.art.clear, layers, s.grid, canvas.width, canvas.height]
    const now = performance.now()
    if (!same(view, lastView)) moved = now
    lastView = view
    settling = false
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    const keep = same(key, baseKey)
    if (!keep) changed = now
    const resting = now - changed >= SETTLE_MS
    if (keep && !(rough && resting)) {
      settling = rough
      if (same(view, baseView)) return void ctx.drawImage(base, 0, 0)
      if (baseCost > 8 && now - moved < SETTLE_MS) {
        const [x, y, k] = view as [number, number, number]
        const [x0, y0, k0] = baseView as [number, number, number]
        const f = k / k0
        ctx.fillStyle = paper
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.setTransform(f, 0, 0, f, (x - x0 * f) * dpr, (y - y0 * f) * dpr)
        ctx.drawImage(base, 0, 0)
        settling = true
        return
      }
    }
    // Slow artworks are redrawn in plain ink while they change, and properly once they rest.
    rough = !keep && baseCost > ROUGH_MS
    settling = rough
    baseKey = key
    baseView = view
    baseCtx.setTransform(1, 0, 0, 1, 0, 0)
    baseCtx.fillStyle = paper
    baseCtx.fillRect(0, 0, base.width, base.height)
    if (s.art.clear) {
      // The usual squares for "nothing here". Exports leave them out along with the paper.
      const side = 12 * dpr
      baseCtx.fillStyle = isDark(paper) ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.045)'
      for (let y = 0, row = 0; y < base.height; y += side, row++)
        for (let x = (row % 2) * side; x < base.width; x += side * 2)
          baseCtx.fillRect(x, y, side, side)
    }
    aim(baseCtx)
    if (s.grid) drawGrid(baseCtx, paper, 1 / scale())
    layers?.forEach((l) => {
      if (!l.visible) return
      const { style } = l
      drawLayer(
        baseCtx,
        rough ? { ...l, style: { ...style, material: 'ink', line: 'solid', alpha: 1 } } : l,
      )
    })
    ctx.drawImage(base, 0, 0)
    // The cost of a rough picture says nothing about a proper one.
    if (!rough) baseCost = performance.now() - now
  }

  /** The finished curve, faint. It has its own canvas so shape changes never restroke the layers. */
  function paintGhost(s: State, view: number[]) {
    const key = [s.art.curve, s.art.style, ...view]
    if (!same(key, ghostKey)) {
      ghostKey = key
      wipe(ghostCtx)
      aim(ghostCtx)
      strokeCurve(ghostCtx, s.art.curve, s.art.style)
    }
    const faint = isDark(paperOf(s)) ? 0.26 : 0.2
    // A changed setting shows clearly for a moment, then steps back behind the gears.
    const age = performance.now() - live.touched
    const near = 1 - Math.min(1, Math.max(0, (age - SHOW_MS) / 400))
    ctx.globalAlpha = Math.max(s.mode === 'gesture' ? 0.6 : faint, 0.8 * near)
    ctx.drawImage(ghost, 0, 0)
    ctx.globalAlpha = 1
  }

  /** A closed curve swells once and fades, like ink settling. */
  function paintPulse() {
    const { layer, at } = live.closed!
    const t = (performance.now() - at) / PULSE_MS
    if (t >= 1 || calm.matches) {
      live.closed = null
      return
    }
    const ease = 1 - (1 - t) ** 3
    ctx.save()
    aim(ctx)
    ctx.globalAlpha = 0.55 * (1 - t)
    const width = layer.style.width * (1 + ease * 3)
    drawLayer(ctx, {
      ...layer,
      scale: layer.scale * (1 + ease * 0.045),
      style: { ...layer.style, width, line: 'solid', material: 'ink' },
    })
    ctx.restore()
  }

  /** Ink of the current curve. Only the newest stretch is added, so long curves stay smooth. */
  function paintWet(s: State, view: number[]) {
    const { curve, style } = s.art
    const passes = passesOf(style)
    while (wet.length < passes.length) {
      const c = document.createElement('canvas')
      c.width = canvas.width
      c.height = canvas.height
      wet.push(c.getContext('2d')!)
    }
    const key = [curve, style, ...view]
    if (!same(key, wetKey) || live.progress < wetTo) {
      wet.forEach(wipe)
      wetTo = 0
      wetKey = key
    }
    passes.forEach((pass, i) => {
      const c = wet[i]!
      if (live.progress > wetTo) {
        aim(c)
        strokePass(c, curve, style, pass, wetTo, live.progress)
      }
      ctx.globalAlpha = pass.alpha * style.alpha
      ctx.drawImage(c.canvas, 0, 0)
    })
    ctx.globalAlpha = 1
    wetTo = live.progress
  }

  function paintReplay(s: State) {
    const layers = s.art.layers.filter((l) => l.visible)
    aim(ctx)
    const t = live.replay! * layers.length
    layers.forEach((l, i) => t > i && drawLayer(ctx, l, l.extent * Math.min(1, t - i)))
  }

  /** The layer's own space: a pattern moves and shrinks it, and its first copy has the handles. */
  const frameOf = (l: Layer) => instances(l.pattern)[0]!.m
  const local = (l: Layer, p: { x: number; y: number }) => undoMatrix(frameOf(l), p.x, p.y)
  const localScale = (l: Layer) => scale() * Math.hypot(frameOf(l)[0], frameOf(l)[1])

  function paintSelection(l: Layer, handles: boolean, paper: string) {
    ctx.save()
    ctx.transform(...frameOf(l))
    paintCircle(l, handles, paper)
    ctx.restore()
  }

  function paintCircle(l: Layer, handles: boolean, paper: string) {
    const px = 1 / localScale(l)
    const { rim, spin, size } = handlesOf(l)
    ctx.lineWidth = px * 1.5
    ctx.strokeStyle = isDark(paper) ? '#7CC4B8' : '#1F6F66'
    ctx.fillStyle = paper
    ctx.setLineDash([])
    ctx.beginPath()
    ctx.arc(l.x, l.y, rim, 0, TAU)
    ctx.stroke()
    if (!handles) return
    for (const h of [spin, size]) {
      ctx.beginPath()
      ctx.arc(h.x, h.y, px * 9, 0, TAU)
      ctx.fill()
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.arc(spin.x, spin.y, px * 4, -2.4, 1.8)
    ctx.moveTo(size.x - px * 3.5, size.y + px * 3.5)
    ctx.lineTo(size.x + px * 3.5, size.y - px * 3.5)
    ctx.stroke()
  }

  /** The turn handle follows the layer's rotation; the size handle stays at the lower right. */
  function handlesOf(l: Layer) {
    const rim = layerReach(l) + 8 / localScale(l)
    const a = ((l.rot - 90) * Math.PI) / 180
    // Slide the size handle away when the turn handle would cover it.
    const b = Math.abs(wrap(a - Math.PI / 4)) < 0.4 ? Math.PI / 4 + 0.8 : Math.PI / 4
    const at = (angle: number) => ({
      x: l.x + rim * Math.cos(angle),
      y: l.y + rim * Math.sin(angle),
    })
    return { rim, spin: at(a), size: at(b) }
  }

  /** The picture before a change of colors, paper or mode. It fades out over the new one. */
  const old = document.createElement('canvas')
  let oldAt = -Infinity
  let lookKey: unknown[] = []
  function keepOld(s: State) {
    const { art, mode, theme, gears, ghost } = s
    const key = [art.style.colors, art.paper, art.clear, mode, theme, gears, ghost]
    const first = !lookKey.length
    if (same(key, lookKey)) return
    lookKey = key
    if (first || calm.matches) return
    old.width = canvas.width
    old.height = canvas.height
    old.getContext('2d')!.drawImage(canvas, 0, 0)
    oldAt = performance.now()
  }
  function paintOld() {
    const left = 1 - (performance.now() - oldAt) / BLEND_MS
    if (left <= 0) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha = left
    ctx.drawImage(old, 0, 0)
    ctx.globalAlpha = 1
  }

  function paint() {
    const s = get()
    const view = [cam!.x + pan.x, cam!.y + pan.y, scale(), canvas.width, canvas.height]
    paintBase(s, view)
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    if (live.replay !== null) return paintReplay(s)
    // A draft is a look at what could be, so nothing else is on the paper.
    if (s.draft) return
    const drawing = isDrawing(s)
    // Focus mode clears the toy away once nothing is being drawn.
    const resting = s.focus && !s.playing && live.progress === 0 && !drag && s.mode !== 'gesture'
    if (drawing && !resting && s.pending && (s.ghost || s.mode === 'gesture')) paintGhost(s, view)
    if (inkShown() > 0) {
      paintWet(s, view)
    }
    if (live.closed) paintPulse()
    aim(ctx)
    if (s.gears && drawing && !resting && s.mode !== 'gesture' && !(s.bare && s.playing)) {
      const { style } = s.art
      const tip = pose(s.art.curve, live.progress)
      const ink = tipColor(style, s.art.curve, live.progress)
      const curve = rolling(s.art.curve)
      const px = 1 / scale()
      const grip =
        drag?.kind === 'wheel' || drag?.kind === 'pen' || drag?.kind === 'size' ? drag.kind : hover
      const handles =
        s.mode === 'hand' && !s.art.curve.morph && drag?.kind !== 'wheel' && !live.spin
      if (curve) drawGears(ctx, curve, tip, paperOf(s), ink, px, grip, handles)
      // Between two curves no gears could draw this, so only the pen shows.
      else drawTip(ctx, tip, paperOf(s), ink, px * 7, px)
    }
    const picked = layerOf(s)
    if (picked && !drawing) {
      paintSelection(picked, s.tool === 'transform', paperOf(s))
    }
  }

  // --- Clock ---

  let frame = 0
  let last = 0
  let slow = 0
  const wake = () => {
    if (!frame && width) frame = requestAnimationFrame(tick)
  }

  function advance(dt: number, s: State) {
    if (live.replay !== null) {
      const count = s.art.layers.filter((l) => l.visible).length
      live.replay += (dt * s.speed) / Math.max(1, count * 4)
      if (live.replay >= 1 || !count) live.replay = null
      return true
    }
    if (s.playing) {
      if (live.hold > 0) {
        live.hold -= dt
        if (live.hold > 0) return true
        if (s.loop) setProgress(s.reverse ? 1 : 0)
        else if (live.progress >= 1) keepInk()
        else set({ playing: false })
        return true
      }
      setProgress(live.progress + ((s.reverse ? -1 : 1) * dt * s.speed) / duration(s))
      if (s.hint && live.progress >= INTRO_STOP) {
        setProgress(INTRO_STOP)
        set({ playing: false, mode: 'hand' })
      }
      if (live.progress === (s.reverse ? 0 : 1)) {
        if (s.loop) live.hold = 0.7
        else if (s.reverse) set({ playing: false })
        else keepInk()
      }
      return true
    } else if (live.spin && drag?.kind !== 'wheel') {
      setProgress(live.progress + live.spin * dt)
      live.spin *= Math.exp(-dt * 1.6)
      if (Math.abs(live.spin) * duration(s) < 0.02 || live.progress === 0) live.spin = 0
    } else return false
    if (live.progress >= 1) keepInk()
    return true
  }

  function tick(now: number) {
    // A resize paints directly, so drop any frame already queued or two loops would run.
    cancelAnimationFrame(frame)
    frame = 0
    // Long gaps (a hidden tab) count as one short step.
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016)
    const to = target()
    let busy = false
    if (!cam || calm.matches) cam = to
    else {
      const k = 1 - Math.exp(-dt * 14)
      const far = Math.abs(to.x - cam.x) + Math.abs(to.y - cam.y) + Math.abs(to.fit - cam.fit) * 900
      if (far > 0.4) {
        cam = {
          x: cam.x + (to.x - cam.x) * k,
          y: cam.y + (to.y - cam.y) * k,
          fit: cam.fit + (to.fit - cam.fit) * k,
        }
        busy = true
      } else cam = to
    }
    busy = advance(dt, get()) || live.closed !== null || busy
    if (now - live.touched < SHOW_MS + 400) busy = true
    keepOld(get())
    paint()
    paintOld()
    busy ||= settling || performance.now() - oldAt < BLEND_MS
    // A device that cannot keep up gets fewer pixels, until the window changes. Exports are not affected.
    slow = last && now - last > 34 ? slow + 1 : 0
    if (slow > SLOW_FRAMES && dpr > 1) {
      slow = 0
      dpr = Math.max(1, dpr * 0.75)
      size()
      paint()
    }
    last = busy ? now : 0
    if (busy) wake()
  }

  // --- Pointers ---

  let drag: Drag | null = null
  /** Part of the toy under an idle mouse. */
  let hover: Grip | null = null
  const pointers = new Map<number, { x: number; y: number }>()

  const point = (e: PointerEvent | WheelEvent) => {
    const box = canvas.getBoundingClientRect()
    return { x: e.clientX - box.left, y: e.clientY - box.top }
  }

  function zoomAt(x: number, y: number, factor: number) {
    const next = clamp(zoom * factor, ZOOM)
    const f = next / zoom
    pan = { x: x - cam!.x - (x - cam!.x - pan.x) * f, y: y - cam!.y - (y - cam!.y - pan.y) * f }
    zoom = next
    wake()
  }

  /** The topmost layer with ink here, and the copy of its pattern that was touched. */
  function hit(x: number, y: number, tolerance: number) {
    const p = toPaper(x, y)
    for (const layer of get().art.layers.toReversed()) {
      const ink = layer.visible && nearestInk(layer, p.x, p.y, tolerance / scale())
      if (ink) return { layer, copy: ink.copy }
    }
    return null
  }

  /** The pen or size handle within reach of a paper point, whichever is nearer. */
  function gripAt(s: State, p: { x: number; y: number }, near: number): 'pen' | 'size' | null {
    if (s.mode !== 'hand' || !s.gears || s.art.curve.morph) return null
    const at = pose(s.art.curve, live.progress)
    const handle = sizeHandle(s.art.curve, at)
    const pen = Math.hypot(p.x - at.x, p.y - at.y) * scale()
    const size = Math.hypot(p.x - handle.x, p.y - handle.y) * scale()
    if (Math.min(pen, size) > near) return null
    return pen <= size ? 'pen' : 'size'
  }

  function slidePen(p: { x: number; y: number }) {
    const { art, snap } = get()
    const { curve } = art
    const at = pose(curve, live.progress)
    const along = (p.x - at.cx) * Math.cos(at.spin) + (p.y - at.cy) * Math.sin(at.spin)
    const share = penShare(curve, copyAt(curve, live.progress))
    const step = snap ? 0.05 : 0.01
    const pen = clamp(Math.round(along / at.r / share / step) * step, LIMITS.pen)
    if (Math.abs(pen - curve.pen) > 1e-6) editCurve({ pen: Number(pen.toFixed(2)) }, 'pen')
  }

  function sizeWheel(p: { x: number; y: number }) {
    const { art, snap } = get()
    const { curve } = art
    const at = pose(curve, live.progress)
    let ratio: number
    if (curve.mode === 'inside') {
      const across = (at.kx - p.x) * Math.cos(at.face) + (at.ky - p.y) * Math.sin(at.face)
      ratio = across / 2 / at.R / (trackOf(curve)?.length ?? 1)
    } else {
      // Outside, a bigger wheel makes the whole ring smaller, so follow the touching point inward.
      const far = Math.hypot(at.kx, at.ky)
      const along = (p.x * at.kx + p.y * at.ky) / far
      ratio = ((far * spanOf(curve)) / Math.max(1, along) - spanOf(curve, 0)) / 2
    }
    const wanted = clamp(ratio * curve.ring, [LIMITS.wheel[0], curve.ring - 1])
    const stops = snap ? wheelStops(curve) : []
    const wheel =
      stops.length > 4
        ? stops.reduce((a, b) => (Math.abs(b - wanted) < Math.abs(a - wanted) ? b : a))
        : Math.round(wanted)
    if (wheel === curve.wheel) return
    editTeeth({ wheel }, 'wheel')
    if (stops.length > 4) buzz(6)
  }

  function bendShape(at: { x: number; y: number }, d: { x: number; y: number; from: Curve }) {
    const { dragX, dragY } = get()
    const patch = {
      ...(dragX && nudgeParam(d.from, dragX, (at.x - d.x) / GESTURE_SPAN)),
      ...(dragY && nudgeParam(d.from, dragY, (d.y - at.y) / GESTURE_SPAN)),
    }
    editCurve({ ...d.from, ...patch }, 'shape')
  }

  function begin(e: PointerEvent, at: { x: number; y: number }): Drag {
    const s = get()
    const p = toPaper(at.x, at.y)
    if (e.button === 1 || e.shiftKey) return { kind: 'pan' }
    const near = e.pointerType === 'mouse' ? 8 : 18
    // While something is being tried out, dragging only looks around it.
    if (s.draft) return { kind: 'pan' }
    if (isDrawing(s)) {
      live.spin = 0
      live.hold = 0
      live.replay = null
      if (s.mode === 'gesture') {
        set({ hint: false, pending: true })
        return { kind: 'shape', ...at, from: s.art.curve }
      }
      const grip = gripAt(s, p, near + 8)
      // Grabbing the toy while it plays takes over by hand.
      set({ mode: 'hand', playing: false, hint: false, pending: true })
      const angle = Math.atan2(p.y, p.x)
      if (grip) {
        const { curve } = s.art
        const tip = pose(curve, live.progress)
        const held = grip === 'pen' ? { x: tip.hx, y: tip.hy } : sizeHandle(curve, tip)
        const off = { dx: held.x - p.x, dy: held.y - p.y }
        return grip === 'pen' ? { kind: 'pen?', ...at, angle, ...off } : { kind: 'size', ...off }
      }
      return { kind: 'wheel', angle, time: e.timeStamp, before: live.progress }
    }
    const picked = layerOf(s)
    const own = picked ? local(picked, p) : p
    if (picked && s.tool === 'transform') {
      const { spin, size } = handlesOf(picked)
      const reach = (near + 8) / localScale(picked)
      if (Math.hypot(own.x - spin.x, own.y - spin.y) < reach) {
        const a = (Math.atan2(own.y - picked.y, own.x - picked.x) * 180) / Math.PI
        return { kind: 'rotate', id: picked.id, offset: picked.rot - a }
      }
      if (Math.hypot(own.x - size.x, own.y - size.y) < reach) {
        return {
          kind: 'scale',
          id: picked.id,
          ratio: picked.scale / Math.hypot(own.x - picked.x, own.y - picked.y),
        }
      }
    }
    // Ink under the pointer wins. Otherwise a drag inside the selected circle still moves it.
    const found = hit(at.x, at.y, near)
    const inside = picked && Math.hypot(own.x - picked.x, own.y - picked.y) < layerReach(picked)
    const l = found?.layer ?? (inside ? picked : undefined)
    set({ selected: l?.id ?? null, draft: null })
    if (!l) return { kind: 'pan' }
    // A mirrored copy moves the other way round, so the one under the pointer sets the direction.
    const copy = found?.copy ?? frameOf(l)
    const from = undoMatrix(copy, p.x, p.y)
    return { kind: 'move', id: l.id, copy, dx: l.x - from.x, dy: l.y - from.y }
  }

  function turnWheel(laps: number) {
    if (live.progress === 0 && laps) setDirection(laps > 0 ? 1 : -1)
    const { curve } = get().art
    const step = (laps * curve.dir) / (turnsOf(curve) * copiesOf(curve))
    setProgress(live.progress + step)
    return step
  }

  function down(e: PointerEvent) {
    if (!cam || e.button === 2) return
    canvas.setPointerCapture(e.pointerId)
    const at = point(e)
    pointers.set(e.pointerId, at)
    if (pointers.size === 1) drag = begin(e, at)
    else if (pointers.size === 2) {
      // A second finger means pan or zoom, so take back what the first one just did.
      if (drag?.kind === 'wheel') setProgress(drag.before)
      else if (drag) cancelEdit(drag.kind === 'size' ? 'wheel' : drag.kind)
      drag = null
      live.spin = 0
    }
    wake()
  }

  function move(e: PointerEvent) {
    const was = pointers.get(e.pointerId)
    const at = point(e)
    if (!was) {
      const s = get()
      const over = cam && isDrawing(s) ? gripAt(s, toPaper(at.x, at.y), 16) : null
      if (over !== hover) {
        hover = over
        canvas.style.cursor = over ? 'pointer' : ''
        wake()
      }
      return
    }
    pointers.set(e.pointerId, at)
    if (pointers.size === 2) {
      const other = [...pointers].find(([id]) => id !== e.pointerId)![1]
      if (isDrawing(get()) && get().mode === 'gesture') {
        // Two fingers hold the artwork itself here; the canvas stays put.
        const { curve } = get().art
        const grow =
          Math.hypot(at.x - other.x, at.y - other.y) /
          Math.max(10, Math.hypot(was.x - other.x, was.y - other.y))
        const turn = wrap(
          Math.atan2(at.y - other.y, at.x - other.x) - Math.atan2(was.y - other.y, was.x - other.x),
        )
        const start = curve.start + (turn * 180) / Math.PI
        editCurve(
          {
            size: clamp(curve.size * grow, LIMITS.size),
            start: start - 360 * Math.round(start / 360),
          },
          'hold',
        )
        return
      }
      const mid = { x: (at.x + other.x) / 2, y: (at.y + other.y) / 2 }
      pan = { x: pan.x + (at.x - was.x) / 2, y: pan.y + (at.y - was.y) / 2 }
      const before = Math.hypot(was.x - other.x, was.y - other.y)
      const now = Math.hypot(at.x - other.x, at.y - other.y)
      if (before > 10 && now > 10) zoomAt(mid.x, mid.y, now / before)
      wake()
      return
    }
    if (!drag) return
    const p = toPaper(at.x, at.y)
    if (drag.kind === 'pan') {
      pan = { x: pan.x + at.x - was.x, y: pan.y + at.y - was.y }
    } else if (drag.kind === 'pen?') {
      const mx = at.x - drag.x
      const my = at.y - drag.y
      const far = Math.hypot(mx, my)
      if (far < 6) return
      const { spin } = pose(get().art.curve, live.progress)
      const slides = Math.abs(mx * Math.cos(spin) + my * Math.sin(spin)) > far * 0.75
      drag = slides
        ? { kind: 'pen', dx: drag.dx, dy: drag.dy }
        : { kind: 'wheel', angle: drag.angle, time: e.timeStamp, before: live.progress }
    } else if (drag.kind === 'pen') {
      slidePen({ x: p.x + drag.dx, y: p.y + drag.dy })
    } else if (drag.kind === 'size') {
      sizeWheel({ x: p.x + drag.dx, y: p.y + drag.dy })
    } else if (drag.kind === 'shape') {
      bendShape(at, drag)
    } else if (drag.kind === 'wheel') {
      // Fast swipes arrive bundled. Unpacking them keeps a quick half turn from reading as backwards.
      let laps = 0
      const { curve } = get().art
      const { base: tilt } = pose(curve, live.progress)
      for (const step of e.getCoalescedEvents?.() ?? []) {
        const s = point(step)
        const q = toPaper(s.x, s.y)
        const a = Math.atan2(q.y, q.x)
        laps += lapsBetween(curve, tilt, drag.angle, a)
        drag.angle = a
      }
      const angle = Math.atan2(p.y, p.x)
      laps += lapsBetween(curve, tilt, drag.angle, angle)
      drag.angle = angle
      // Close to the centre a tiny move is a huge turn, so ignore it.
      if (Math.hypot(p.x, p.y) * scale() > 14) {
        const step = turnWheel(laps)
        const dt = Math.max(0.004, (e.timeStamp - drag.time) / 1000)
        live.spin = live.spin * 0.6 + (step / dt) * 0.4
      }
      drag.time = e.timeStamp
      if (live.progress >= 1) {
        keepInk()
        drag = null
      }
    } else {
      const l = get().art.layers.find((x) => x.id === (drag as { id: string }).id)
      if (!l) return
      const own = drag.kind === 'move' ? undoMatrix(drag.copy, p.x, p.y) : local(l, p)
      let to: Partial<Place>
      if (drag.kind === 'move') to = { x: own.x + drag.dx, y: own.y + drag.dy }
      else if (drag.kind === 'scale') {
        to = { scale: clamp(drag.ratio * Math.hypot(own.x - l.x, own.y - l.y), LIMITS.scale) }
      } else {
        const deg = drag.offset + (Math.atan2(own.y - l.y, own.x - l.x) * 180) / Math.PI
        to = { rot: Math.round(deg - 360 * Math.round(deg / 360)) }
      }
      editLayer(l.id, to, drag.kind)
    }
    wake()
  }

  function up(e: PointerEvent) {
    if (!pointers.delete(e.pointerId)) return
    if (drag?.kind === 'wheel') {
      // A pause before letting go means stop, not flick.
      if (calm.matches || e.type !== 'pointerup' || e.timeStamp - drag.time > 60) live.spin = 0
      const s = get()
      const { curve } = s.art
      // With snapping on, a curve that is all but closed clicks shut.
      if (s.snap && (1 - live.progress) * turnsOf(curve) * copiesOf(curve) < 8 / 360) {
        setProgress(1)
        keepInk()
      }
      const limit = 3 / duration(s)
      live.spin = clamp(live.spin, [-limit, limit])
    }
    drag = null
    seal()
    wake()
  }

  function wheel(e: WheelEvent) {
    e.preventDefault()
    if (!cam) return
    const at = point(e)
    // Mouse wheels jump in big vertical steps and zoom. Trackpads scroll finely and pan.
    const mouse = e.deltaMode !== 0 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 80)
    if (e.ctrlKey || e.metaKey) zoomAt(at.x, at.y, Math.exp(clamp(-e.deltaY, [-60, 60]) * 0.01))
    else if (mouse) zoomAt(at.x, at.y, e.deltaY < 0 ? 1.15 : 1 / 1.15)
    else {
      pan = { x: pan.x - e.deltaX, y: pan.y - e.deltaY }
      wake()
    }
  }

  function size() {
    for (const c of [canvas, base, ghost, ...wet.map((w) => w.canvas)]) {
      c.width = Math.round(width * dpr)
      c.height = Math.round(height * dpr)
    }
    baseKey = ghostKey = wetKey = []
    oldAt = -Infinity
  }

  const resize = new ResizeObserver(() => {
    const box = canvas.getBoundingClientRect()
    dpr = Math.min(2, devicePixelRatio || 1)
    width = box.width
    height = box.height
    size()
    cam = null
    // Paint now: resizing blanks the canvas and waiting a frame would flash.
    if (width) tick(performance.now())
  })
  resize.observe(canvas)
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)
  canvas.addEventListener('lostpointercapture', up)
  canvas.addEventListener('wheel', wheel, { passive: false })
  const unsubscribe = [subscribe(wake), onProgress(wake)]

  return {
    setInsets(i) {
      insets = i
      wake()
    },
    zoomBy(factor) {
      if (cam) zoomAt(cam.x, cam.y, factor)
    },
    fit() {
      pan = { x: 0, y: 0 }
      zoom = 1
      wake()
    },
    turn(degrees) {
      live.spin = 0
      live.replay = null
      set({ mode: 'hand', playing: false, hint: false, pending: true })
      turnWheel(degrees / 360)
      if (live.progress >= 1) keepInk()
      wake()
    },
    dispose() {
      cancelAnimationFrame(frame)
      resize.disconnect()
      unsubscribe.forEach((off) => off())
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      canvas.removeEventListener('lostpointercapture', up)
      canvas.removeEventListener('wheel', wheel)
    },
  }
}
