import { pose, radii, REACH, trace, type Curve, type Pose } from './curve'
import { isDark, type Art, type Layer, type Place, type Style } from './model'

type Ctx = CanvasRenderingContext2D
const TAU = Math.PI * 2
const DEG = Math.PI / 180

/** Dash lengths as multiples of the line width. Shared by canvas and SVG. */
const DASHES = { solid: [], dash: [5, 4], dot: [0.01, 2.6] }

export function inkOf(ctx: Ctx, style: Style, curve: Curve): string | CanvasGradient {
  if (!style.ink2) return style.ink
  const { inner, outer } = trace(curve)
  const g = ctx.createRadialGradient(0, 0, inner, 0, 0, Math.max(outer, inner + 1))
  g.addColorStop(0, style.ink)
  g.addColorStop(1, style.ink2)
  return g
}

export function setPen(ctx: Ctx, style: Style, curve: Curve) {
  ctx.strokeStyle = inkOf(ctx, style, curve)
  ctx.lineWidth = style.width
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.setLineDash(DASHES[style.line].map((n) => n * style.width))
}

/** Strokes the stretch of a curve between two progress values, exactly up to `to`. */
export function strokeCurve(ctx: Ctx, curve: Curve, from: number, to: number) {
  const { steps, copies } = trace(curve)
  ctx.beginPath()
  copies.forEach((pts, copy) => {
    const a = Math.max(0, from * curve.repeat - copy)
    const b = Math.min(1, to * curve.repeat - copy)
    if (a >= 1 || b <= 0) return
    const i0 = Math.floor(a * steps)
    const i1 = Math.floor(b * steps)
    ctx.moveTo(pts[i0 * 2]!, pts[i0 * 2 + 1]!)
    for (let i = i0 + 1; i <= i1; i++) ctx.lineTo(pts[i * 2]!, pts[i * 2 + 1]!)
    if (b < 1) {
      const tip = pose(curve, (copy + b) / curve.repeat)
      ctx.lineTo(tip.x, tip.y)
    }
  })
  ctx.stroke()
}

export function place(ctx: Ctx, p: Place) {
  ctx.translate(p.x, p.y)
  ctx.rotate(p.rot * DEG)
  ctx.scale(p.scale, p.scale)
}

export function drawLayer(ctx: Ctx, l: Layer, extent = l.extent) {
  ctx.save()
  place(ctx, l)
  setPen(ctx, l.style, l.curve)
  strokeCurve(ctx, l.curve, 0, extent)
  ctx.restore()
}

/** Radius of the circle a layer covers on the paper. */
export const layerReach = (l: Layer) => (trace(l.curve).outer + l.style.width / 2) * l.scale

/** Distance from a paper point to the nearest ink of a layer, in paper units. */
export function inkDistance(l: Layer, x: number, y: number): number {
  const c = Math.cos(-l.rot * DEG)
  const s = Math.sin(-l.rot * DEG)
  const dx = (x - l.x) / l.scale
  const dy = (y - l.y) / l.scale
  const px = dx * c - dy * s
  const py = dx * s + dy * c
  const { steps, copies } = trace(l.curve)
  let best = Infinity
  copies.forEach((pts, copy) => {
    const last = Math.floor(Math.min(1, l.extent * l.curve.repeat - copy) * steps)
    for (let i = 0; i < last; i++) {
      const ax = pts[i * 2]!
      const ay = pts[i * 2 + 1]!
      const bx = pts[i * 2 + 2]! - ax
      const by = pts[i * 2 + 3]! - ay
      const t = ((px - ax) * bx + (py - ay) * by) / (bx * bx + by * by || 1)
      const near = Math.min(1, Math.max(0, t))
      best = Math.min(best, Math.hypot(ax + bx * near - px, ay + by * near - py))
    }
  })
  return Math.max(0, best * l.scale - (l.style.width * l.scale) / 2)
}

// --- Gears ---

/** Traces a toothed circle. `lift` is +1 where a tooth sits at angle 0 and -1 where a gap does. */
function teeth(
  ctx: Ctx,
  radius: number,
  count: number,
  height: number,
  lift: 1 | -1,
  reverse = false,
) {
  const steps = count * 6
  for (let n = 0; n <= steps; n++) {
    const i = reverse ? steps - n : n
    const a = (i / steps) * TAU
    const wave = Math.max(-1, Math.min(1, Math.cos(a * count) * 1.8))
    const rad = radius + lift * wave * height
    if (n === 0) ctx.moveTo(rad * Math.cos(a), rad * Math.sin(a))
    else ctx.lineTo(rad * Math.cos(a), rad * Math.sin(a))
  }
  ctx.closePath()
}

const BAND = 30

/** The spot on the wheel rim that resizes it. It tracks the pointer exactly in both modes. */
export function sizeHandle(curve: Curve, p: Pose) {
  const { R, r } = radii(curve)
  const a = Math.atan2(p.cy, p.cx)
  const from = curve.mode === 'inside' ? R - 2 * r : R
  return { x: from * Math.cos(a), y: from * Math.sin(a), angle: a }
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
  const { R, r } = radii(curve)
  const dark = isDark(paper)
  const line = dark ? '236,234,228' : '38,40,43'
  const brass = dark ? '214,176,92' : '150,112,30'
  const tooth = (R / curve.ring) * 1.1

  ctx.save()
  ctx.lineWidth = px
  ctx.lineJoin = 'round'

  ctx.save()
  ctx.rotate(p.base)
  ctx.beginPath()
  if (curve.mode === 'inside') {
    ctx.arc(0, 0, R + BAND, 0, TAU)
    ctx.closePath()
    teeth(ctx, R, curve.ring, tooth, 1, true)
  } else {
    teeth(ctx, R, curve.ring, tooth, -1)
    if (R > BAND * 2) {
      ctx.moveTo(R - BAND, 0)
      ctx.arc(0, 0, R - BAND, 0, TAU, true)
      ctx.closePath()
    }
  }
  ctx.fillStyle = `rgba(${line},0.055)`
  ctx.fill()
  ctx.strokeStyle = `rgba(${line},0.3)`
  ctx.stroke()
  // Every tenth tooth is marked, like the printed scale on a real ring.
  const mark = curve.mode === 'inside' ? R + BAND - 5 : R - BAND + 5
  const inward = curve.mode === 'inside' ? -7 : 7
  ctx.beginPath()
  for (let i = 0; i < curve.ring; i += 5) {
    const a = (i / curve.ring) * TAU
    const len = i % 10 ? inward * 0.5 : inward
    ctx.moveTo(mark * Math.cos(a), mark * Math.sin(a))
    ctx.lineTo((mark + len) * Math.cos(a), (mark + len) * Math.sin(a))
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

  ctx.beginPath()
  ctx.arc(p.x, p.y, px * (held === 'pen' ? 10 : held ? 8 : 7), 0, TAU)
  ctx.fillStyle = ink
  ctx.fill()
  ctx.lineWidth = px * 2
  ctx.strokeStyle = paper
  ctx.stroke()
  ctx.restore()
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
      curve: art.curve,
      style: art.style,
      extent: progress,
    })
  }
  const at = layers.map((l) => ({ ...l, reach: layerReach(l) }))
  const x0 = Math.min(...at.map((l) => l.x - l.reach))
  const x1 = Math.max(...at.map((l) => l.x + l.reach))
  const y0 = Math.min(...at.map((l) => l.y - l.reach))
  const y1 = Math.max(...at.map((l) => l.y + l.reach))
  const size = Math.max(x1 - x0, y1 - y0) * 1.14
  return { layers, size, left: (x0 + x1 - size) / 2, top: (y0 + y1 - size) / 2 }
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
  const paths = layers.map((l, i) => {
    const { steps, copies, inner, outer } = trace(l.curve)
    let ink = l.style.ink
    if (l.style.ink2) {
      const edge = Math.max(outer, inner + 1)
      defs.push(
        `<radialGradient id="ink${i}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${n(edge)}">` +
          `<stop offset="${(inner / edge).toFixed(4)}" stop-color="${l.style.ink}"/>` +
          `<stop offset="1" stop-color="${l.style.ink2}"/></radialGradient>`,
      )
      ink = `url(#ink${i})`
    }
    const d = copies
      .map((pts, copy) => {
        const b = Math.min(1, l.extent * l.curve.repeat - copy)
        if (b <= 0) return ''
        const seg: string[] = []
        for (let k = 0; k <= Math.floor(b * steps); k++)
          seg.push(`${n(pts[k * 2]!)} ${n(pts[k * 2 + 1]!)}`)
        if (b < 1) {
          const tip = pose(l.curve, (copy + b) / l.curve.repeat)
          seg.push(`${n(tip.x)} ${n(tip.y)}`)
        }
        return `M${seg.join('L')}`
      })
      .join('')
    const dash = DASHES[l.style.line].map((v) => n(v * l.style.width)).join(' ')
    return (
      `<path transform="translate(${n(l.x)} ${n(l.y)}) rotate(${n(l.rot)}) scale(${l.scale})" ` +
      `stroke="${ink}" stroke-width="${l.style.width}"${dash ? ` stroke-dasharray="${dash}"` : ''} d="${d}"/>`
    )
  })
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(left)} ${n(top)} ${n(size)} ${n(size)}">` +
    (defs.length ? `<defs>${defs.join('')}</defs>` : '') +
    (paper
      ? `<rect x="${n(left)}" y="${n(top)}" width="${n(size)}" height="${n(size)}" fill="${paper}"/>`
      : '') +
    `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${paths.join('')}</g></svg>`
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
  setPen(ctx, { ...style, width: Math.max(style.width, 0.55 / k), line: 'solid' }, curve)
  strokeCurve(ctx, curve, 0, extent)
}
