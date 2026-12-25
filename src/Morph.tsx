import { useEffect, useState } from 'react'
import type { Curve } from './curve'
import { IconButton, pct, Slider, Thumb } from './controls'
import { useText } from './i18n'
import type { Style } from './model'
import { PRESETS, SHAPES } from './presets'
import { get, seal, useStore } from './store'

/** Seconds from one shape to the other. */
const SWEEP = 4

/** Blends the curve into another one. Finished lines are mixed; gears have no part in it. */
export function Morph(props: {
  curve: Curve
  style: Style
  onCurve: (patch: Partial<Curve>, key?: string) => void
}) {
  const { curve, style, onCurve } = props
  const t = useText()
  const lang = useStore((s) => s.lang)
  const layers = useStore((s) => s.art.layers)
  const [open, setOpen] = useState(false)
  const { morph } = curve
  if (!morph) {
    if (!open)
      return (
        <button type="button" className="button" onClick={() => setOpen(true)}>
          {t.morph}
        </button>
      )
    const own = layers
      .map((l, i) => ({ id: l.id, name: t.layerN(i + 1), curve: l.curve }))
      .filter((l) => l.curve !== curve && !l.curve.morph)
      .slice(-4)
    const built = [...SHAPES, ...PRESETS].map((s) => ({ ...s, name: s.name[lang] }))
    return (
      <div className="group">
        <h3>{t.morphTo}</h3>
        <ul className="presets shapes">
          {[...own, ...built].map((s) => (
            <li key={s.name}>
              <button type="button" onClick={() => onCurve({ morph: { to: s.curve, t: 0.5 } })}>
                <Thumb curve={s.curve} style={style} />
                <span>{s.name}</span>
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="button" onClick={() => setOpen(false)}>
          {t.cancel}
        </button>
      </div>
    )
  }
  return <Blend {...props} morph={morph} onEnd={() => setOpen(false)} />
}

function Blend(props: {
  curve: Curve
  style: Style
  morph: NonNullable<Curve['morph']>
  onCurve: (patch: Partial<Curve>, key?: string) => void
  onEnd: () => void
}) {
  const t = useText()
  const { curve, morph, onCurve } = props
  const { to } = morph
  const [playing, setPlaying] = useState(false)
  const ends = useEnds(curve)
  useEffect(() => {
    if (!playing) return
    let frame = 0
    let last = performance.now()
    let at = morph.t
    let way = at < 1 ? 1 : -1
    const step = (now: number) => {
      // Undo should not be played over.
      if (get().future.length) return setPlaying(false)
      at += (way * Math.min(50, now - last)) / 1000 / SWEEP
      last = now
      if (at >= 1 || at <= 0) way = at >= 1 ? -1 : 1
      at = Math.min(1, Math.max(0, at))
      onCurve({ morph: { to, t: at } }, 'morph')
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(frame)
      seal()
    }
    // Restarting on every step would lose the direction, so only play and pause count.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, to])
  const show = (at: number) => {
    setPlaying(false)
    onCurve({ morph: { to, t: at } }, 'morph')
  }
  return (
    <>
      <div className="blend">
        <button type="button" aria-label={`${t.morphAt} 0%`} onClick={() => show(0)}>
          <Thumb curve={ends[0]} style={props.style} />
        </button>
        <IconButton
          icon={playing ? 'pause' : 'play'}
          label={playing ? t.morphStop : t.morphPlay}
          onClick={() => setPlaying(!playing)}
        />
        <button type="button" aria-label={`${t.morphAt} 100%`} onClick={() => show(1)}>
          <Thumb curve={ends[1]} style={props.style} />
        </button>
      </div>
      <Slider
        label={t.morphAt}
        min={0}
        max={1}
        step={0.01}
        value={Number(morph.t.toFixed(2))}
        shown={pct(morph.t)}
        onChange={show}
      />
      <p className="help">{t.morphHelp}</p>
      <button
        type="button"
        className="button"
        onClick={() => {
          setPlaying(false)
          props.onEnd()
          onCurve({ morph: null })
        }}
      >
        {t.morphEnd}
      </button>
    </>
  )
}

/** The two shapes on their own, kept as the same objects while the blend between them moves. */
function useEnds(curve: Curve): [Curve, Curve] {
  const make = (): [Curve, Curve] => [{ ...curve, morph: null }, curve.morph!.to]
  const [ends, setEnds] = useState(make)
  const key = JSON.stringify(make())
  const [seen, setSeen] = useState(key)
  if (key !== seen) {
    setSeen(key)
    setEnds(make())
  }
  return ends
}
