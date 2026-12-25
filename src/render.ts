import { checkCanvas, drawLayer, paintPicture, toSvg, type Picture } from './paint'

export interface Job extends Picture {
  type: 'image/png' | 'image/jpeg' | 'image/svg+xml'
}

/** Makes the file. Runs in the worker, or on the page where workers cannot draw. */
export async function renderPicture(job: Job): Promise<Blob> {
  if (job.type === 'image/svg+xml') return new Blob([toSvg(job)], { type: job.type })
  const { width, height, type } = job
  const canvas =
    typeof document === 'undefined'
      ? new OffscreenCanvas(width, height)
      : Object.assign(document.createElement('canvas'), { width, height })
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null
  if (!ctx) throw new Error('no canvas')
  checkCanvas(ctx, width, height)
  paintPicture(ctx, job)
  if ('toBlob' in canvas) {
    return new Promise((done, fail) =>
      canvas.toBlob((b) => (b ? done(b) : fail(new Error('too big'))), type, 0.95),
    )
  }
  return canvas.convertToBlob({ type, quality: 0.95 })
}

/** Renders in the background. Gives null when the browser cannot make a picture that big. */
export function render(job: Job, signal?: AbortSignal): Promise<Blob | null> {
  if (typeof OffscreenCanvas === 'undefined') return renderPicture(job).catch(() => null)
  return new Promise((done) => {
    const worker = new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' })
    const end = (blob: Blob | null) => {
      // A worker per picture, so the memory of a huge one is given back at once.
      worker.terminate()
      done(blob)
    }
    worker.onmessage = (e: MessageEvent<Blob | null>) => end(e.data)
    worker.onerror = () => end(null)
    signal?.addEventListener('abort', () => end(null))
    worker.postMessage(job)
  })
}

// --- Video ---

const DRAW_SECONDS = 9
const HOLD_SECONDS = 1.5
const VIDEO_TYPES = ['video/webm;codecs=vp9', 'video/webm', 'video/mp4']

/** The first kind of video this browser can record, or undefined. */
export const videoType = () =>
  typeof MediaRecorder === 'undefined' || !('captureStream' in HTMLCanvasElement.prototype)
    ? undefined
    : VIDEO_TYPES.find((v) => MediaRecorder.isTypeSupported(v))

/** Films the artwork drawing itself, layer after layer. It is recorded live, so it takes that long. */
export async function film(
  p: Picture,
  onProgress: (share: number) => void,
  signal: AbortSignal,
): Promise<Blob | null> {
  const mimeType = videoType()
  if (!mimeType) return null
  const { width, height } = p
  const make = () => Object.assign(document.createElement('canvas'), { width, height })
  const canvas = make()
  const ctx = canvas.getContext('2d', { alpha: false })!
  // Finished layers are painted once and reused.
  const done = make()
  const doneCtx = done.getContext('2d')!
  let kept = -1
  const draw = (at: number) => {
    const now = Math.min(p.layers.length, Math.floor(at))
    if (now !== kept) {
      kept = now
      paintPicture(doneCtx, p, () => p.layers.slice(0, now).forEach((l) => drawLayer(doneCtx, l)))
    }
    paintPicture(ctx, p, () => {
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.drawImage(done, 0, 0)
      ctx.restore()
      const l = p.layers[now]
      if (l && at > now) drawLayer(ctx, l, l.extent * (at - now))
    })
  }
  // Throws for sizes this browser cannot film.
  const stream = canvas.captureStream(60)
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: Math.min(40e6, width * height * 8),
  })
  const parts: Blob[] = []
  recorder.ondataavailable = (e) => parts.push(e.data)
  const stopped = new Promise<void>((ok, fail) => {
    recorder.onstop = () => ok()
    recorder.onerror = () => fail(new Error('recording failed'))
  })
  let last = performance.now()
  let time = 0
  const step = () => {
    const now = performance.now()
    time += Math.min(100, now - last) / 1000
    last = now
    if (recorder.state === 'inactive') return
    if (time >= DRAW_SECONDS + HOLD_SECONDS) return recorder.stop()
    draw(Math.min(1, time / DRAW_SECONDS) * p.layers.length)
    onProgress(time / (DRAW_SECONDS + HOLD_SECONDS))
    requestAnimationFrame(step)
  }
  // A hidden page stops drawing, so the film waits with it.
  const hide = () => {
    if (recorder.state === 'inactive') return
    if (document.hidden) recorder.pause()
    else recorder.resume()
  }
  const abort = () => recorder.state !== 'inactive' && recorder.stop()
  document.addEventListener('visibilitychange', hide)
  signal.addEventListener('abort', abort)
  try {
    draw(0)
    recorder.start(1000)
    requestAnimationFrame(step)
    await stopped
  } finally {
    document.removeEventListener('visibilitychange', hide)
    signal.removeEventListener('abort', abort)
    abort()
    stream.getTracks().forEach((track) => track.stop())
  }
  return signal.aborted ? null : new Blob(parts, { type: mimeType.split(';')[0] })
}

// --- Files ---

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/svg+xml': 'svg',
  'video/webm': 'webm',
  'video/mp4': 'mp4',
  'application/json': 'json',
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  // Characters that some systems do not allow in file names.
  const safe = name.replace(/[\\/:*?"<>|\p{Cc}]/gu, ' ').trim() || 'orbit-studio'
  a.download = `${safe}.${EXTENSIONS[blob.type.split(';')[0]!] ?? 'bin'}`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
