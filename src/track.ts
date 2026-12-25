/**
 * Rings that are not round. Every track is a closed line around the centre, sampled at equal steps
 * of its own length, so a wheel that covers equal lengths in equal time neither slips nor rushes.
 * Lengths here are in ring radii: the furthest point of a track is 1 from the centre.
 */

export const TRACKS = ['circle', 'ellipse', 'polygon', 'star', 'custom'] as const
export type TrackKind = (typeof TRACKS)[number]

export interface TrackSpec {
  track: TrackKind
  /** Corners of a polygon or points of a star. */
  sides: number
  /** How far the track departs from a circle, 0 to 1. */
  bend: number
  /** Distances from the centre in KNOTS directions, for custom tracks. */
  knots: number[]
  mode: 'inside' | 'outside'
  ring: number
  wheel: number
}

export interface Track {
  /** Points at equal lengths along the track, and the direction pointing away from it (unwrapped). */
  x: Float64Array
  y: Float64Array
  face: Float64Array
  /** Length divided by a full circle's. The wheel's radius shrinks by the same share. */
  length: number
  /** Share of the length passed at equal angles around the centre. */
  passed: Float64Array
  /** Its corners had to be rounded to let the wheel through. */
  soft: boolean
}

export const KNOTS = 8
const TAU = Math.PI * 2
const STEPS = 720
const WAVES = 40
const COS = Float64Array.from({ length: STEPS }, (_, i) => Math.cos((i / STEPS) * TAU))
/** Sine is cosine a quarter turn earlier. */
const QUARTER = STEPS * 0.75
/** How much of the wheel may dip into the track before it counts as not fitting. */
const SLACK = 0.985

/** Distance from the centre in one direction, before any softening. */
function reachAt(s: TrackSpec, a: number): number {
  const bend = s.bend
  if (s.track === 'ellipse') {
    const b = 1 - 0.6 * bend
    return b / Math.hypot(b * Math.cos(a), Math.sin(a))
  }
  const part = TAU / s.sides
  const off = Math.abs(a - part * Math.round(a / part))
  if (s.track === 'polygon') {
    const flat = Math.cos(part / 2) / Math.cos(part / 2 - off)
    return 1 + (flat - 1) * bend
  }
  // Straight edges from each point down to the notch beside it.
  const notch = 1 - 0.6 * bend
  const half = part / 2
  // The line from (1, 0) to the notch, as a distance from the centre.
  const line = Math.sin(off) * (1 - notch * Math.cos(half)) + notch * Math.sin(half) * Math.cos(off)
  return (notch * Math.sin(half)) / line
}

/** The track as a sum of waves around the centre. Fading the short ones rounds its corners. */
function wavesOf(s: TrackSpec): { cos: Float64Array; sin: Float64Array } {
  const cos = new Float64Array(WAVES + 1)
  const sin = new Float64Array(WAVES + 1)
  if (s.track === 'custom') {
    // The one smooth line through all knots.
    for (let k = 0; k <= KNOTS / 2; k++) {
      const share = k === 0 || k === KNOTS / 2 ? 1 / KNOTS : 2 / KNOTS
      s.knots.forEach((v, i) => {
        cos[k]! += v * share * Math.cos((TAU * k * i) / KNOTS)
        sin[k]! += v * share * Math.sin((TAU * k * i) / KNOTS)
      })
    }
    return { cos, sin }
  }
  const n = STEPS
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU
    const v = reachAt(s, a)
    for (let k = 0; k <= WAVES; k++) cos[k]! += ((k ? 2 : 1) * v * COS[(k * i) % n]!) / n
  }
  return { cos, sin }
}

function build(waves: { cos: Float64Array; sin: Float64Array }, soft: number): Track {
  const n = STEPS
  const px = new Float64Array(n + 1)
  const py = new Float64Array(n + 1)
  const nx = new Float64Array(n + 1)
  let most = 0
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU
    let v = waves.cos[0]!
    let dv = 0
    for (let k = 1; k <= WAVES; k++) {
      const c = waves.cos[k]!
      const d = waves.sin[k]!
      if (!c && !d) continue
      const fade = Math.exp(-k * k * soft)
      const cs = COS[(k * i) % n]!
      const sn = COS[(k * i + QUARTER) % n]!
      v += fade * (c * cs + d * sn)
      dv += fade * k * (d * cs - c * sn)
    }
    px[i] = v * Math.cos(a)
    py[i] = v * Math.sin(a)
    // The way out is square to the direction of travel.
    let out = a - Math.atan2(dv, v)
    if (i) out += TAU * Math.round((nx[i - 1]! - out) / TAU)
    nx[i] = out
    most = Math.max(most, v)
  }
  const passed = new Float64Array(n + 1)
  for (let i = 1; i <= n; i++)
    passed[i] = passed[i - 1]! + Math.hypot(px[i]! - px[i - 1]!, py[i]! - py[i - 1]!)
  const total = passed[n]!
  const x = new Float64Array(n + 1)
  const y = new Float64Array(n + 1)
  const face = new Float64Array(n + 1)
  for (let i = 0, j = 0; i <= n; i++) {
    const want = (total * i) / n
    while (j < n - 1 && passed[j + 1]! < want) j++
    const f = Math.min(1, (want - passed[j]!) / (passed[j + 1]! - passed[j]!))
    x[i] = (px[j]! + (px[j + 1]! - px[j]!) * f) / most
    y[i] = (py[j]! + (py[j + 1]! - py[j]!) * f) / most
    face[i] = nx[j]! + (nx[j + 1]! - nx[j]!) * f
  }
  for (let i = 0; i <= n; i++) passed[i]! /= total
  return { x, y, face, length: total / most / TAU, passed, soft: false }
}

/** True when the wheel touches the track only where it rolls, all the way round. */
function fits(t: Track, s: TrackSpec): boolean {
  const r = (t.length * s.wheel) / s.ring
  const side = s.mode === 'inside' ? -r : r
  const near = (r * SLACK) ** 2
  for (let i = 0; i < STEPS; i += 4) {
    const cx = t.x[i]! + side * Math.cos(t.face[i]!)
    const cy = t.y[i]! + side * Math.sin(t.face[i]!)
    for (let j = 0; j < STEPS; j += 3) {
      // Math.hypot is several times slower, and this runs hundreds of thousands of times.
      const dx = t.x[j]! - cx
      const dy = t.y[j]! - cy
      if (dx * dx + dy * dy < near) return false
    }
  }
  return true
}

const tracks = new Map<string, Track>()
/** The same by object, because a pose is asked for thousands of times per curve. */
const known = new WeakMap<TrackSpec, Track>()

/** The track for these settings, or null for a plain circle. Softened until the wheel fits. */
export function trackOf(s: TrackSpec): Track | null {
  if (s.track === 'circle') return null
  let track = known.get(s)
  if (!track) known.set(s, (track = findTrack(s)))
  return track
}

function findTrack(s: TrackSpec): Track {
  const shape = s.track === 'custom' ? s.knots.join() : `${s.sides} ${s.bend}`
  const key = `${s.track} ${shape} ${s.mode} ${(s.wheel / s.ring).toFixed(4)}`
  const same = tracks.get(key)
  if (same) return same
  const waves = wavesOf(s)
  let soft = 0.0012
  let track = build(waves, soft)
  if (!fits(track, s)) {
    let low = Math.log(soft)
    let high = Math.log(8)
    for (let i = 0; i < 9; i++) {
      const mid = (low + high) / 2
      if (fits(build(waves, Math.exp(mid)), s)) high = mid
      else low = mid
    }
    soft = Math.exp(high)
    track = { ...build(waves, soft), soft: true }
  }
  if (tracks.size > 60) tracks.delete(tracks.keys().next().value!)
  tracks.set(key, track)
  return track
}

/** The spot after `laps` laps, counting whole laps into the direction so that it never jumps. */
export function spotAt(t: Track, laps: number): { x: number; y: number; face: number } {
  const lap = Math.floor(laps)
  const at = (laps - lap) * STEPS
  const i = Math.min(STEPS - 1, Math.floor(at))
  const f = at - i
  return {
    x: t.x[i]! + (t.x[i + 1]! - t.x[i]!) * f,
    y: t.y[i]! + (t.y[i + 1]! - t.y[i]!) * f,
    face: t.face[i]! + (t.face[i + 1]! - t.face[i]!) * f + lap * TAU,
  }
}

/** Share of the track's length passed on the way to this angle around the centre. */
export function passedAt(t: Track, angle: number): number {
  const at = (angle / TAU - Math.floor(angle / TAU)) * STEPS
  const i = Math.min(STEPS - 1, Math.floor(at))
  return t.passed[i]! + (t.passed[i + 1]! - t.passed[i]!) * (at - i)
}
