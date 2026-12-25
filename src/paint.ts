import { PLAIN, REACH, trace, type Curve, type Pose } from './curve'
import { apply, instances, inWedge, undoMatrix, type Instance, type Matrix } from './pattern'
import { spotAt, trackOf } from './track'
import { capOf, dashOf, passesOf, piecesOf, runs, spreadOf, toned, walk, type Pass } from './ink'
import { isDark, type Art, type Layer, type Place, type Style } from './model'

type Ctx = CanvasRenderingContext2D
const TAU = Math.PI * 2
const DEG = Math.PI / 180

function gradientOf(ctx: Ctx, style: Style, curve: Curve, tone?: number): string | CanvasGradient {
  const { colors, fill } = style
  if (fill !== 'blend' || colors.length < 2) return toned(colors[0]!, tone)
  const { inner, outer } = trace(curve)
  const g = ctx.createRadialGradient(0, 0, inner, 0, 0, Math.max(outer, inner + 1))
  colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), toned(c, tone)))
  return g
}

/** Strokes one pass, fully opaque, between two progress values. */
export function strokePass(
  ctx: Ctx,
  curve: Curve,
  style: Style,
  pass: Pass,
  from: number,
  to: number,
) {
  ctx.lineWidth = pass.width * style.width
  ctx.lineCap = capOf(style, pass)
  ctx.lineJoin = 'round'
  ctx.setLineDash(dashOf(style, pass))
  for (const run of runs(style, curve, pass, from, to)) {
    ctx.strokeStyle = run.color ?? gradientOf(ctx, style, curve, pass.tone)
    ctx.lineDashOffset = run.offset
    ctx.beginPath()
    walk(curve, pass, style.width, run.from, run.to, (x, y, start) =>
      start ? ctx.moveTo(x, y) : ctx.lineTo(x, y),
    )
    ctx.stroke()
  }
}

/** Far outside any artwork: the outer edge of a kaleidoscope wedge. */
const FAR = 20_000

let spare: HTMLCanvasElement | null = null

/** Strokes a curve with all its passes, once or in every place `at` lists. */
export function strokeCurve(
  ctx: Ctx,
  curve: Curve,
  style: Style,
  extent = 1,
  at: Instance[] = instances(null),
  spot: Place | null = null,
) {
  const full = ctx.globalAlpha
  const once = at.length === 1 && !at[0]!.wedge
  const strokeAll = (c: Ctx, pass: Pass) => {
    for (const { m, wedge } of at) {
      c.save()
      if (wedge) {
        c.beginPath()
        c.moveTo(0, 0)
        for (const a of wedge) c.lineTo(FAR * Math.cos(a), FAR * Math.sin(a))
        c.clip()
      }
      c.transform(...m)
      if (spot) place(c, spot)
      strokePass(c, curve, style, pass, 0, extent)
      c.restore()
    }
  }
  for (const pass of passesOf(style)) {
    const alpha = pass.alpha * style.alpha
    // Colour pieces and copies overlap. See-through ones would show it, so they are stroked opaque
    // on a spare canvas and laid down in one go.
    if (alpha === 1 || (once && !piecesOf(style, curve))) {
      ctx.globalAlpha = full * alpha
      strokeAll(ctx, pass)
      continue
    }
    const { width, height } = ctx.canvas
    spare ??= document.createElement('canvas')
    if (spare.width !== width || spare.height !== height) {
      spare.width = width
      spare.height = height
    }
    const side = spare.getContext('2d')!
    side.setTransform(1, 0, 0, 1, 0, 0)
    side.clearRect(0, 0, width, height)
    side.setTransform(ctx.getTransform())
    strokeAll(side, pass)
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha = full * alpha
    ctx.drawImage(spare, 0, 0)
    ctx.restore()
  }
  ctx.globalAlpha = full
}

export function place(ctx: Ctx, p: Place) {
  ctx.translate(p.x, p.y)
  ctx.rotate(p.rot * DEG)
  ctx.scale(p.scale, p.scale)
}

export function drawLayer(ctx: Ctx, l: Layer, extent = l.extent) {
  strokeCurve(ctx, l.curve, l.style, extent, instances(l.pattern), l)
}

/** Radius of the circle one copy of a layer covers, before its pattern scales it. */
export const layerReach = (l: Layer) => (trace(l.curve).outer + spreadOf(l.style)) * l.scale

/** The ink of a layer nearest to a paper point: how far it is, in paper units, and in which copy. */
export function nearestInk(l: Layer, x: number, y: number, within = Infinity) {
  let best = within
  let copy: Matrix | null = null
  for (const { m, wedge } of instances(l.pattern)) {
    if (!inWedge(wedge, x, y)) continue
    const p = undoMatrix(m, x, y)
    const k = Math.hypot(m[0], m[1])
    // No need to walk the line of a copy that is too far off to matter.
    if (Math.hypot(p.x - l.x, p.y - l.y) * k - layerReach(l) * k > best) continue
    const away = copyDistance(l, p.x, p.y) * k
    if (away < best) {
      best = away
      copy = m
    }
  }
  return copy && { away: best, copy }
}

export const inkDistance = (l: Layer, x: number, y: number) => nearestInk(l, x, y)?.away ?? Infinity

function copyDistance(l: Layer, x: number, y: number): number {
  const c = Math.cos(-l.rot * DEG)
  const s = Math.sin(-l.rot * DEG)
  const dx = (x - l.x) / l.scale
  const dy = (y - l.y) / l.scale
  const px = dx * c - dy * s
  const py = dx * s + dy * c
  const { steps, copies } = trace(l.curve)
  let best = Infinity
  copies.forEach((pts, copy) => {
    const last = Math.min(1, l.extent * copies.length - copy) * steps
    for (let i = 0; i < last; i++) {
      const ax = pts[i * 2]!
      const ay = pts[i * 2 + 1]!
      const bx = pts[i * 2 + 2]! - ax
      const by = pts[i * 2 + 3]! - ay
      const t = ((px - ax) * bx + (py - ay) * by) / (bx * bx + by * by || 1)
      const near = Math.min(1, last - i, Math.max(0, t))
      best = Math.min(best, Math.hypot(ax + bx * near - px, ay + by * near - py))
    }
  })
  return Math.max(0, best * l.scale - spreadOf(l.style) * l.scale)
}

// --- Gears ---

/** Traces a toothed circle. `lift` is +1 where a tooth sits at angle 0 and -1 where a gap does. */
function teeth(ctx: Ctx, radius: number, count: number, height: number, lift: 1 | -1) {
  const steps = count * 6
  for (let n = 0; n <= steps; n++) {
    const a = (n / steps) * TAU
    const wave = Math.max(-1, Math.min(1, Math.cos(a * count) * 1.8))
    const rad = radius + lift * wave * height
    if (n === 0) ctx.moveTo(rad * Math.cos(a), rad * Math.sin(a))
    else ctx.lineTo(rad * Math.cos(a), rad * Math.sin(a))
  }
  ctx.closePath()
}

const BAND = 30

/**
 * The spot on the wheel rim that resizes it: opposite the touching point inside a ring, and the
 * touching point itself outside one. `angle` is the way it can be pulled.
 */
export function sizeHandle(curve: Curve, p: Pose) {
  const deep = curve.mode === 'inside' ? 2 * p.r : 0
  const [x, y] = [p.kx - deep * Math.cos(p.face), p.ky - deep * Math.sin(p.face)]
  return { x, y, angle: p.face }
}

export type Grip = 'wheel' | 'pen' | 'size'

/**
 * Draws the ring and wheel. `px` is one screen pixel in paper units, so outlines stay crisp.
 * `held` is the part under the pointer; `handles` shows what can be pulled.
 */
export function drawGears(
  ctx: Ctx,
  curve: Curve,
  p: Pose,
  paper: string,
  ink: string,
  px: number,
  held: Grip | null,
  handles: boolean,
) {
  const { R, r } = p
  const dark = isDark(paper)
  const line = dark ? '236,234,228' : '38,40,43'
  const brass = dark ? '214,176,92' : '150,112,30'
  const tooth = (r / curve.wheel) * 1.1

  ctx.save()
  ctx.lineWidth = px
  ctx.lineJoin = 'round'

  ctx.save()
  ctx.rotate(p.base)
  const track = trackOf(curve)
  const inside = curve.mode === 'inside'
  /** A point `out` units outside the track, a share of the way round it. */
  const rim = (share: number, out: number) => {
    const a = share * TAU
    if (!track) return [(R + out) * Math.cos(a), (R + out) * Math.sin(a)] as const
    const { x, y, face } = spotAt(track, share)
    return [R * x + out * Math.cos(face), R * y + out * Math.sin(face)] as const
  }
  const outline = (steps: number, out: (share: number) => number, back = false) => {
    for (let n = 0; n <= steps; n++) {
      const share = (back ? steps - n : n) / steps
      const [x, y] = rim(share, out(share))
      if (n) ctx.lineTo(x, y)
      else ctx.moveTo(x, y)
    }
    ctx.closePath()
  }
  ctx.beginPath()
  const cog = (share: number) =>
    (inside ? 1 : -1) * Math.max(-1, Math.min(1, Math.cos(share * TAU * curve.ring) * 1.8)) * tooth
  const edge = track ? 360 : 180
  if (inside) {
    outline(edge, () => BAND)
    outline(curve.ring * 6, cog, true)
  } else {
    outline(curve.ring * 6, cog)
    if (R > BAND * 2) outline(edge, () => -BAND, true)
  }
  ctx.fillStyle = `rgba(${line},0.055)`
  ctx.fill()
  ctx.strokeStyle = `rgba(${line},0.3)`
  ctx.stroke()
  // Every tenth tooth is marked, like the printed scale on a real ring.
  const mark = inside ? BAND - 5 : 5 - BAND
  const inward = inside ? -7 : 7
  ctx.beginPath()
  for (let i = 0; i < curve.ring; i += 5) {
    ctx.moveTo(...rim(i / curve.ring, mark))
    ctx.lineTo(...rim(i / curve.ring, mark + (i % 10 ? inward * 0.5 : inward)))
  }
  ctx.stroke()
  ctx.restore()

  ctx.save()
  ctx.translate(p.cx, p.cy)
  ctx.rotate(p.spin)
  ctx.beginPath()
  teeth(ctx, r, curve.wheel, tooth, 1)
  ctx.fillStyle = `rgba(${brass},${held === 'wheel' ? 0.3 : 0.2})`
  ctx.fill()
  ctx.strokeStyle = `rgba(${brass},0.95)`
  ctx.lineWidth = px * 1.25
  ctx.stroke()
  // Pen holes wind outward. The spiral turns so it always passes through the hole in use.
  const hole = Math.min(6, r * 0.05)
  if (hole > px * 1.2) {
    ctx.beginPath()
    for (let f = 0.14; f < 0.93; f += 0.055) {
      if (Math.abs(f * r - p.d) < hole * 2.6) continue
      const a = (f - p.d / r) * 7
      ctx.moveTo(f * r * Math.cos(a) + hole, f * r * Math.sin(a))
      ctx.arc(f * r * Math.cos(a), f * r * Math.sin(a), hole, 0, TAU)
    }
    ctx.fillStyle = paper
    ctx.globalAlpha = 0.7
    ctx.fill()
    ctx.globalAlpha = 1
    ctx.lineWidth = px
    ctx.strokeStyle = `rgba(${brass},0.7)`
    ctx.stroke()
  }
  ctx.restore()

  // Each hole with the wheel that rolls in it. The last one carries the pen.
  for (const g of p.inner) {
    ctx.beginPath()
    ctx.arc(g.hx, g.hy, g.hole + tooth, 0, TAU)
    ctx.fillStyle = `rgba(${brass},0.08)`
    ctx.fill()
    ctx.strokeStyle = `rgba(${brass},0.7)`
    ctx.lineWidth = px
    ctx.stroke()
    ctx.save()
    ctx.translate(g.cx, g.cy)
    ctx.rotate(g.spin)
    ctx.beginPath()
    teeth(ctx, g.r, Math.max(8, Math.round(g.r / (r / curve.wheel))), Math.min(tooth, g.r / 8), 1)
    ctx.moveTo(0, 0)
    ctx.lineTo(g.r * 0.9, 0)
    ctx.fillStyle = `rgba(${brass},0.22)`
    ctx.fill()
    ctx.strokeStyle = `rgba(${brass},0.95)`
    ctx.lineWidth = px * 1.25
    ctx.stroke()
    ctx.restore()
  }

  if (handles) {
    // The slot the pen slides along, and a grip on the rim.
    ctx.beginPath()
    ctx.moveTo(p.cx, p.cy)
    ctx.lineTo(p.cx + r * 0.97 * Math.cos(p.spin), p.cy + r * 0.97 * Math.sin(p.spin))
    ctx.lineWidth = px * (held === 'pen' ? 2.5 : 1.25)
    ctx.strokeStyle = `rgba(${brass},${held === 'pen' ? 1 : 0.55})`
    ctx.stroke()
    const h = sizeHandle(curve, p)
    ctx.save()
    ctx.translate(h.x, h.y)
    ctx.rotate(h.angle)
    ctx.beginPath()
    ctx.arc(0, 0, px * (held === 'size' ? 12 : 10), 0, TAU)
    ctx.fillStyle = paper
    ctx.fill()
    ctx.lineWidth = px * 1.5
    ctx.strokeStyle = `rgb(${brass})`
    ctx.moveTo(-px * 2, -px * 3)
    ctx.lineTo(-px * 5, 0)
    ctx.lineTo(-px * 2, px * 3)
    ctx.moveTo(px * 2, -px * 3)
    ctx.lineTo(px * 5, 0)
    ctx.lineTo(px * 2, px * 3)
    ctx.stroke()
    ctx.restore()
  }

  ctx.restore()
  drawTip(ctx, p, paper, ink, px * (held === 'pen' ? 10 : held ? 8 : 7), px)
}

export function drawTip(
  ctx: Ctx,
  p: { x: number; y: number },
  paper: string,
  ink: string,
  size: number,
  px: number,
) {
  ctx.beginPath()
  ctx.arc(p.x, p.y, size, 0, TAU)
  ctx.fillStyle = ink
  ctx.fill()
  ctx.lineWidth = px * 2
  ctx.strokeStyle = paper
  ctx.stroke()
}

/** Rings and spokes, because the artwork is round. */
export function drawGrid(ctx: Ctx, paper: string, px: number) {
  ctx.lineWidth = px
  ctx.strokeStyle = `rgba(${isDark(paper) ? '236,234,228' : '38,40,43'},0.13)`
  ctx.beginPath()
  for (let r = 50; r <= REACH; r += 50) {
    ctx.moveTo(r, 0)
    ctx.arc(0, 0, r, 0, TAU)
  }
  for (let a = 0; a < 360; a += 15) {
    ctx.moveTo(50 * Math.cos(a * DEG), 50 * Math.sin(a * DEG))
    ctx.lineTo(REACH * Math.cos(a * DEG), REACH * Math.sin(a * DEG))
  }
  ctx.stroke()
}

// --- Export ---

/** Visible layers plus the ink drawn so far, and the square that frames them. */
function framed(art: Art, progress: number) {
  const layers = art.layers.filter((l) => l.visible)
  if (progress > 0) {
    layers.push({
      id: '',
      x: 0,
      y: 0,
      rot: 0,
      scale: 1,
      visible: true,
      pattern: null,
      curve: art.curve,
      style: art.style,
      extent: progress,
    })
  }
  return { layers, ...frame(layers) }
}

/** The square that holds these layers with some air around them. */
function frame(layers: Layer[]) {
  const at = layers.flatMap((l) =>
    instances(l.pattern).map(({ m, wedge }) => {
      const k = Math.hypot(m[0], m[1])
      const c = apply(m, l.x, l.y)
      const reach = layerReach(l) * k
      // A wedge is cut from the middle outward, so it stays inside this circle.
      return wedge ? { x: 0, y: 0, reach: Math.hypot(c.x, c.y) + reach } : { ...c, reach }
    }),
  )
  const x0 = Math.min(...at.map((l) => l.x - l.reach))
  const x1 = Math.max(...at.map((l) => l.x + l.reach))
  const y0 = Math.min(...at.map((l) => l.y - l.reach))
  const y1 = Math.max(...at.map((l) => l.y + l.reach))
  const size = Math.max(x1 - x0, y1 - y0) * 1.14
  return { size, left: (x0 + x1 - size) / 2, top: (y0 + y1 - size) / 2 }
}

export const canExport = (art: Art, inking: boolean) => inking || art.layers.some((l) => l.visible)

export function toPng(
  art: Art,
  progress: number,
  paper: string | null,
  pixels: number,
): Promise<Blob | null> {
  const { layers, size, left, top } = framed(art, progress)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = pixels
  const ctx = canvas.getContext('2d')
  if (!ctx) return Promise.resolve(null)
  if (paper) {
    ctx.fillStyle = paper
    ctx.fillRect(0, 0, pixels, pixels)
  }
  ctx.scale(pixels / size, pixels / size)
  ctx.translate(-left, -top)
  layers.forEach((l) => drawLayer(ctx, l))
  return new Promise((done) => canvas.toBlob(done, 'image/png'))
}

const n = (v: number) => String(Math.round(v * 100) / 100)

export function toSvg(art: Art, progress: number, paper: string | null): string {
  const { layers, size, left, top } = framed(art, progress)
  const defs: string[] = []
  const groups = layers.map((l, i) => {
    const { curve, style } = l
    const { inner, outer } = trace(curve)
    const edge = Math.max(outer, inner + 1)
    const spot = `translate(${n(l.x)} ${n(l.y)}) rotate(${n(l.rot)}) scale(${l.scale})`
    const places = instances(l.pattern).map(({ m, wedge }, k) => {
      if (wedge) {
        const [a, b] = wedge.map((w) => `${n(FAR * Math.cos(w))} ${n(FAR * Math.sin(w))}`)
        defs.push(`<clipPath id="cut${i}-${k}"><path d="M0 0L${a}L${b}Z"/></clipPath>`)
      }
      const matrix = m.map((v) => String(Math.round(v * 1e5) / 1e5)).join(' ')
      return { clip: wedge ? ` clip-path="url(#cut${i}-${k})"` : '', matrix }
    })
    const strokes = passesOf(style).map((pass, k) => {
      const { colors, width } = style
      const blend = style.fill === 'blend' && colors.length > 1
      if (blend) {
        const stops = colors.map((c, at) => {
          const offset = (inner + ((edge - inner) * at) / (colors.length - 1)) / edge
          return `<stop offset="${offset.toFixed(4)}" stop-color="${toned(c, pass.tone)}"/>`
        })
        defs.push(
          `<radialGradient id="ink${i}-${k}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${n(edge)}">${stops.join('')}</radialGradient>`,
        )
      }
      const dash = dashOf(style, pass).map(n).join(' ')
      const lines = runs(style, curve, pass, 0, l.extent).map((run) => {
        let d = ''
        walk(curve, pass, width, run.from, run.to, (x, y, start) => {
          d += `${start ? 'M' : 'L'}${n(x)} ${n(y)}`
        })
        const ink = run.color ?? (blend ? `url(#ink${i}-${k})` : toned(colors[0]!, pass.tone))
        return (
          `<path stroke="${ink}"` +
          (run.offset ? ` stroke-dashoffset="${n(run.offset)}"` : '') +
          ` d="${d}"/>`
        )
      })
      // One copy is written out; the others point to it.
      const id = `line${i}-${k}`
      defs.push(`<g id="${id}" transform="${spot}">${lines.join('')}</g>`)
      const copies = places.map(
        ({ clip, matrix }) => `<g${clip}><use href="#${id}" transform="matrix(${matrix})"/></g>`,
      )
      return (
        `<g opacity="${n(pass.alpha * style.alpha)}" stroke-width="${n(pass.width * width)}"` +
        ` stroke-linecap="${capOf(style, pass)}"${dash ? ` stroke-dasharray="${dash}"` : ''}>` +
        `${copies.join('')}</g>`
      )
    })
    return strokes.join('')
  })
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(left)} ${n(top)} ${n(size)} ${n(size)}">` +
    (defs.length ? `<defs>${defs.join('')}</defs>` : '') +
    (paper
      ? `<rect x="${n(left)}" y="${n(top)}" width="${n(size)}" height="${n(size)}" fill="${paper}"/>`
      : '') +
    `<g fill="none" stroke-linejoin="round">${groups.join('')}</g></svg>`
  )
}

/** A small square picture of one curve, for the presets and layers lists. */
export function drawThumb(canvas: HTMLCanvasElement, curve: Curve, style: Style, extent = 1) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const size = canvas.width
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, size, size)
  const k = size / 2 / (REACH * 1.06)
  ctx.setTransform(k, 0, 0, k, size / 2, size / 2)
  // Thin the ink a little less than the shrink factor, or fine curves vanish.
  const width = Math.max(style.width, 0.9 / k)
  // Fine strands are lost at this size, so small pictures use plain ink in the same colours.
  strokeCurve(ctx, curve, { ...style, width, line: 'solid', material: 'ink' }, extent)
}

/** A small picture of several layers, framed to fit, in plain ink. */
export function drawPiece(canvas: HTMLCanvasElement, layers: Layer[], paper: string | null) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const { width, height } = canvas
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, width, height)
  if (paper) {
    ctx.fillStyle = paper
    ctx.fillRect(0, 0, width, height)
  }
  if (!layers.length) return
  const { size, left, top } = frame(layers)
  const k = Math.min(width, height) / size
  ctx.setTransform(k, 0, 0, k, width / 2 - (left + size / 2) * k, height / 2 - (top + size / 2) * k)
  for (const l of layers) {
    const shrunk = l.scale * (l.pattern?.fit ?? 1)
    const pen = { ...l.style, width: Math.max(l.style.width, 0.7 / k / shrunk) }
    drawLayer(ctx, { ...l, style: { ...pen, line: 'solid', material: 'ink' } })
  }
}

const SAMPLE: Curve = { ...PLAIN, ring: 60, wheel: 24, pen: 0.8 }

/** A close look at one material: a corner of a loop, big enough to see the strands. */
export function drawSample(canvas: HTMLCanvasElement, style: Style) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  const k = canvas.width / 330
  ctx.setTransform(k, 0, 0, k, canvas.width / 2, k * 425)
  strokeCurve(ctx, SAMPLE, { ...style, width: 13, line: 'solid' })
}
