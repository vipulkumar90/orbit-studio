import { useEffect, useMemo, useRef, useState } from 'react'
import { Dialog, Segmented, Swatches, Thumb } from './controls'
import { useText } from './i18n'
import { PAPERS, type Layer } from './model'
import { download, film, render, videoType } from './render'

/** What to export: finished layers and any ink so far, on its paper. */
export interface Source {
  name: string
  layers: Layer[]
  paper: string
  clear: boolean
}

const FORMATS = ['png', 'jpeg', 'svg', 'video'] as const
type Format = (typeof FORMATS)[number]
/** Width to height. */
const SHAPES = {
  square: [1, 1],
  desktop: [16, 9],
  phone: [9, 19.5],
  instagram: [4, 5],
  ultrawide: [21, 9],
  custom: null,
} as const
type Shape = keyof typeof SHAPES
/** Named after the short side, as screens are. */
const SIZES = [
  { value: 1080, label: '1080p' },
  { value: 1440, label: '2K' },
  { value: 2160, label: '4K' },
  { value: 4320, label: '8K' },
]
const SIDE = [16, 12_000] as const
const PREVIEW = 720

/** Choices stay as they were for the next export. */
let last = {
  format: 'png' as Format,
  shape: 'square' as Shape,
  size: 2160,
  custom: ['3000', '2000'] as [string, string],
}

export function ExportDialog({ source, onClose }: { source: Source; onClose: () => void }) {
  const t = useText()
  const [options, setOptions] = useState(last)
  const [clear, setClear] = useState(source.clear)
  const [paper, setPaper] = useState(source.paper)
  const [left, setLeft] = useState<string[]>([])
  const [work, setWork] = useState<number | 'busy' | 'failed' | null>(null)
  const abort = useRef<AbortController>(null)
  useEffect(() => () => abort.current?.abort(), [])
  const change = (patch: Partial<typeof last>) => {
    setWork(null)
    setOptions((last = { ...options, ...patch }))
  }
  const { format, shape, custom } = options
  const video = format === 'video'
  const size = video ? Math.min(1440, options.size) : options.size
  const ratio = SHAPES[shape]
  const [width, height] = ratio
    ? ratio.map((v) => 2 * Math.round((size * v) / Math.min(...ratio) / 2))
    : custom.map((v) => (/^\d{1,5}$/.test(v) ? Number(v) : 0))
  const valid = [width!, height!].every((v) => v >= SIDE[0] && v <= SIDE[1])
  const canClear = format === 'png' || format === 'svg'
  const layers = useMemo(
    () => source.layers.filter((l) => !left.includes(l.id)),
    [source.layers, left],
  )
  const picture = {
    ...{ layers, width: width!, height: height! },
    paper: canClear && clear ? null : paper,
  }
  const working = work === 'busy' || typeof work === 'number'

  const save = async () => {
    const { signal } = (abort.current = new AbortController())
    setWork(video ? 0 : 'busy')
    const blob = video
      ? await film(picture, setWork, signal).catch(() => null)
      : await render(
          {
            ...picture,
            type:
              format === 'svg' ? 'image/svg+xml' : format === 'png' ? 'image/png' : 'image/jpeg',
          },
          signal,
        )
    if (signal.aborted) return
    if (blob) download(blob, source.name)
    setWork(blob ? null : 'failed')
  }

  return (
    <Dialog title={t.export} className="export" onClose={onClose}>
      <Preview {...picture} valid={valid} />
      <div className="stack">
        <Segmented
          label={t.format}
          value={format}
          options={FORMATS.filter((f) => f !== 'video' || videoType()).map((value) => ({
            value,
            label: t.formats[value],
          }))}
          onChange={(v) => change({ format: v })}
        />
        <p className="help">{t.formatHelp[format]}</p>
        <div className="shapes-row" role="group" aria-label={t.canvasShape}>
          {(Object.keys(SHAPES) as Shape[]).map((id) => {
            const [w, h] = SHAPES[id] ?? [1.2, 1]
            const k = 22 / Math.max(w, h)
            return (
              <button
                key={id}
                type="button"
                aria-pressed={id === shape}
                onClick={() => change({ shape: id })}
              >
                <i
                  data-dashed={id === 'custom'}
                  style={{ width: Math.max(8, w * k), height: Math.max(8, h * k) }}
                />
                {t.shapes[id]}
              </button>
            )
          })}
        </div>
        {shape === 'custom' ? (
          <div className="custom-size">
            {custom.map((v, i) => (
              <label key={i}>
                {i ? t.height : t.sideWidth}
                <input
                  inputMode="numeric"
                  autoComplete="off"
                  value={v}
                  aria-invalid={
                    !((i ? height! : width!) >= SIDE[0] && (i ? height! : width!) <= SIDE[1])
                  }
                  onChange={(e) =>
                    change({ custom: custom.with(i, e.target.value.trim()) as [string, string] })
                  }
                />
              </label>
            ))}
            {!valid && <p className="help">{t.sideRange(...SIDE)}</p>}
          </div>
        ) : (
          format !== 'svg' && (
            <Segmented
              label={t.pixels}
              value={size}
              options={SIZES.filter((s) => !video || s.value <= 1440)}
              onChange={(v) => change({ size: v })}
            />
          )
        )}
        {canClear && (
          <Segmented
            label={t.paper}
            value={clear ? 'clear' : 'solid'}
            options={[
              { value: 'solid', label: t.solidPaper },
              { value: 'clear', label: t.clearPaper },
            ]}
            onChange={(v) => setClear(v === 'clear')}
          />
        )}
        {!(canClear && clear) && (
          <Swatches
            label={t.paper}
            colors={PAPERS}
            custom={t.custom}
            value={paper}
            onChange={setPaper}
          />
        )}
        {source.layers.length > 1 && (
          <div className="pick-layers" role="group" aria-label={t.layers}>
            <span>
              {t.layersOf(layers.length, source.layers.length)}
              {left.length > 0 && (
                <button type="button" onClick={() => setLeft([])}>
                  {t.allLayers}
                </button>
              )}
            </span>
            <div>
              {source.layers.map((l, i) => {
                const on = !left.includes(l.id)
                return (
                  <button
                    key={l.id}
                    type="button"
                    aria-label={t.layerN(i + 1)}
                    aria-pressed={on}
                    // An export needs at least one layer.
                    disabled={on && layers.length === 1}
                    onClick={() => setLeft(on ? [...left, l.id] : left.filter((id) => id !== l.id))}
                  >
                    <Thumb curve={l.curve} style={l.style} extent={l.extent} />
                  </button>
                )
              })}
            </div>
          </div>
        )}
        <div className="save">
          {typeof work === 'number' ? (
            <>
              <progress value={work} aria-label={t.recording} />
              <button
                type="button"
                className="button"
                onClick={() => {
                  abort.current?.abort()
                  setWork(null)
                }}
              >
                {t.cancel}
              </button>
              <p className="help">{t.recording}</p>
            </>
          ) : (
            <button
              type="button"
              className="button strong"
              disabled={!valid || working}
              onClick={save}
            >
              {work === 'busy' ? t.making : t.saveAs(t.formats[format])}
            </button>
          )}
          {format !== 'svg' && valid && typeof work !== 'number' && (
            <output>{`${width} × ${height}`}</output>
          )}
          {work === 'failed' && (
            <p className="help" role="alert">
              {t.exportFailed}
            </p>
          )}
        </div>
      </div>
    </Dialog>
  )
}

/** The real export at a smaller size, so what is shown is what is saved. */
function Preview(props: {
  layers: Layer[]
  paper: string | null
  width: number
  height: number
  valid: boolean
}) {
  const t = useText()
  const { layers, paper, width, height, valid } = props
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!valid) return
    const stop = new AbortController()
    const k = PREVIEW / Math.max(width, height)
    const timer = setTimeout(async () => {
      const small = { width: Math.ceil(width * k), height: Math.ceil(height * k) }
      const blob = await render({ layers, paper, ...small, type: 'image/png' }, stop.signal)
      if (blob && !stop.signal.aborted) setUrl(URL.createObjectURL(blob))
    }, 60)
    return () => {
      clearTimeout(timer)
      stop.abort()
    }
  }, [layers, paper, width, height, valid])
  useEffect(() => () => URL.revokeObjectURL(url ?? ''), [url])
  return (
    <div className="preview">{url && <img src={url} alt={t.preview} data-clear={!paper} />}</div>
  )
}
