import { useMemo, useState, type PointerEvent } from 'react'
import { petalsOf, pose, teethFor, turnOptions, turnsOf, type Curve, type Gear } from './curve'
import { deg, IconButton, pct, Segmented, Slider } from './controls'
import { useText } from './i18n'
import { LIMITS, MAX_GEARS } from './model'
import { KNOTS, passedAt, spotAt, trackOf, TRACKS } from './track'

const TAU = Math.PI * 2
const NEW_GEAR: Gear = { size: 0.3, ratio: 3, laps: 2, pen: 0.8, phase: 0 }

type Part = 'ring' | 'wheel' | number

/** The toy as a picture: ring, wheel, and the gears inside it. Tap a part to see only its settings. */
export function GearChain(props: {
  curve: Curve
  onCurve: (patch: Partial<Curve>, key?: string) => void
  onTeeth: (patch: Partial<Curve>, key: string) => void
}) {
  const t = useText()
  const { curve, onCurve, onTeeth } = props
  const [picked, setPart] = useState<Part>('wheel')
  // Undo can take away the gear that was open.
  const part = typeof picked === 'number' && picked >= curve.gears.length ? 'wheel' : picked
  const setGear = (i: number, patch: Partial<Gear>, key?: string) =>
    onCurve({ gears: curve.gears.map((g, k) => (k === i ? { ...g, ...patch } : g)) }, key)
  const chips: [Part, string][] = [
    ['ring', t.ringPart],
    ['wheel', t.wheelPart],
    ...curve.gears.map((_, i): [Part, string] => [i, t.gearPart(i + 1)]),
  ]
  return (
    <div className="stack chain">
      <Picture curve={curve} part={part} onPart={setPart} onCurve={onCurve} />
      <div className="chips" role="group" aria-label={t.chain}>
        {chips.map(([id, name]) => (
          <button key={id} type="button" aria-pressed={id === part} onClick={() => setPart(id)}>
            {name}
          </button>
        ))}
        {curve.gears.length < MAX_GEARS && (
          <IconButton
            icon="plus"
            label={t.addGear}
            onClick={() => {
              onCurve({ gears: [...curve.gears, NEW_GEAR] })
              setPart(curve.gears.length)
            }}
          />
        )}
      </div>
      {part === 'ring' && <RingPart {...props} />}
      {part === 'wheel' && <WheelPart curve={curve} onCurve={onCurve} onTeeth={onTeeth} />}
      {typeof part === 'number' && (
        <GearPart
          gear={curve.gears[part]!}
          onChange={(patch, key) => setGear(part, patch, `${key}${part}`)}
          onRemove={() => {
            onCurve({ gears: curve.gears.toSpliced(part, 1) })
            setPart('wheel')
          }}
        />
      )}
    </div>
  )
}

function RingPart({ curve, onCurve, onTeeth }: Parameters<typeof GearChain>[0]) {
  const t = useText()
  const inside = curve.mode === 'inside'
  const petals = petalsOf(curve)
  return (
    <>
      <Segmented
        label={t.mode}
        value={curve.mode}
        options={[
          { value: 'inside', label: t.inside },
          { value: 'outside', label: t.outside },
        ]}
        // A wheel bigger than the ring only works outside, so it shrinks to fit when it goes in.
        onChange={(mode) =>
          onCurve({
            mode,
            wheel: mode === 'inside' ? Math.min(curve.wheel, curve.ring - 1) : curve.wheel,
          })
        }
      />
      {curve.track === 'circle' && <p className="help">{inside ? t.insideHelp : t.outsideHelp}</p>}
      <div className="chips" role="group" aria-label={t.track}>
        {TRACKS.map((track) => (
          <button
            key={track}
            type="button"
            aria-pressed={track === curve.track}
            onClick={() => onCurve({ track })}
          >
            {t.tracks[track]}
          </button>
        ))}
      </div>
      {trackOf(curve)?.soft && <p className="help">{t.soft}</p>}
      {curve.track === 'custom' && <p className="help">{t.knots}</p>}
      {(curve.track === 'polygon' || curve.track === 'star') && (
        <Slider
          label={t.sides}
          min={LIMITS.sides[0]}
          max={LIMITS.sides[1]}
          value={curve.sides}
          onChange={(sides) => onCurve({ sides }, 'sides')}
        />
      )}
      {curve.track !== 'circle' && curve.track !== 'custom' && (
        <Slider
          label={t.bend}
          min={LIMITS.bend[0]}
          max={LIMITS.bend[1]}
          step={0.02}
          value={curve.bend}
          shown={pct(curve.bend)}
          onChange={(bend) => onCurve({ bend }, 'bend')}
        />
      )}
      <Slider
        label={t.ring}
        help={t.ringHelp}
        min={LIMITS.ring[0]}
        max={LIMITS.ring[1]}
        value={curve.ring}
        onChange={(ring) =>
          onTeeth({ ring, wheel: inside ? Math.min(curve.wheel, ring - 1) : curve.wheel }, 'ring')
        }
      />
      <Slider
        label={t.petals}
        min={2}
        max={72}
        value={petals}
        onChange={(v) => onTeeth(teethFor(v, curve.wheel / curve.ring), 'petals')}
      />
    </>
  )
}

function WheelPart({ curve, onCurve, onTeeth }: Parameters<typeof GearChain>[0]) {
  const t = useText()
  const petals = petalsOf(curve)
  const turns = turnsOf(curve)
  const options = turnOptions(Math.min(72, Math.max(2, petals)))
  const nearest = options.reduce(
    (best, q, i) => (Math.abs(q - turns) < Math.abs(options[best]! - turns) ? i : best),
    0,
  )
  return (
    <>
      <Slider
        label={t.wheel}
        help={t.wheelHelp}
        min={LIMITS.wheel[0]}
        max={curve.mode === 'inside' ? curve.ring - 1 : LIMITS.wheel[1]}
        value={curve.wheel}
        onChange={(wheel) => onTeeth({ wheel }, 'wheel')}
      />
      {options.length > 1 && petals <= 72 && (
        <Slider
          label={t.ratio}
          help={t.ratioHelp}
          min={0}
          max={options.length - 1}
          value={nearest}
          shown={`${petals} : ${turns}`}
          onChange={(i) => onTeeth(teethFor(petals, options[i]! / petals), 'turns')}
        />
      )}
      <Slider
        label={t.pen}
        help={t.penHelp}
        min={LIMITS.pen[0]}
        max={LIMITS.pen[1]}
        step={0.01}
        value={curve.pen}
        shown={pct(curve.pen)}
        onChange={(pen) => onCurve({ pen }, 'pen')}
      />
    </>
  )
}

function GearPart(props: {
  gear: Gear
  onChange: (patch: Partial<Gear>, key: string) => void
  onRemove: () => void
}) {
  const t = useText()
  const { gear, onChange } = props
  return (
    <>
      <Slider
        label={t.gearSize}
        help={t.gearSizeHelp}
        min={LIMITS.holeSize[0]}
        // Gears from old drawings can be larger than anything worth offering.
        max={Math.max(0.8, gear.size)}
        step={0.01}
        value={gear.size}
        shown={pct(gear.size)}
        onChange={(size) => onChange({ size }, 'size')}
      />
      <Slider
        label={t.gearRatio}
        help={t.gearRatioHelp}
        min={LIMITS.holeRatio[0]}
        max={LIMITS.holeRatio[1]}
        value={gear.ratio}
        shown={`${gear.ratio} : 1`}
        onChange={(ratio) => onChange({ ratio }, 'ratio')}
      />
      <Slider
        label={t.gearLaps}
        help={t.gearLapsHelp}
        min={LIMITS.laps[0]}
        max={LIMITS.laps[1]}
        value={gear.laps}
        onChange={(laps) => onChange({ laps }, 'laps')}
      />
      <Slider
        label={t.pen}
        help={t.gearPenHelp}
        min={LIMITS.gearPen[0]}
        max={LIMITS.gearPen[1]}
        step={0.01}
        value={gear.pen}
        shown={pct(gear.pen)}
        onChange={(pen) => onChange({ pen }, 'pen')}
      />
      <Slider
        label={t.gearPhase}
        min={0}
        max={LIMITS.phase[1]}
        step={5}
        value={gear.phase}
        shown={deg(gear.phase)}
        onChange={(phase) => onChange({ phase }, 'phase')}
      />
      <IconButton icon="trash" text label={t.removeGear} onClick={props.onRemove} />
    </>
  )
}

function Picture(props: {
  curve: Curve
  part: Part
  onPart: (p: Part) => void
  onCurve: (patch: Partial<Curve>, key?: string) => void
}) {
  const t = useText()
  const { curve, part, onPart, onCurve } = props
  const { p, outline, dots, view } = useMemo(() => {
    const still = { ...curve, start: 0, size: 1, morph: null, points: 0 }
    const p = pose(still, 0)
    const track = trackOf(still)
    const pts = Array.from({ length: 180 }, (_, i) => {
      const a = (i / 180) * TAU
      const { x, y } = track ? spotAt(track, i / 180) : { x: Math.cos(a), y: Math.sin(a) }
      // The same quarter turn the drawing has, so its start is at the top.
      return `${(y * p.R).toFixed(1)} ${(-x * p.R).toFixed(1)}`
    })
    const view = Math.max(p.R, Math.hypot(p.cx, p.cy) + p.r, Math.hypot(p.x, p.y)) + 16
    // The ring is scaled and softened to fit, so each dot sits where its outline really is.
    const dots = Array.from({ length: KNOTS }, (_, i) => {
      const spot = track && spotAt(track, passedAt(track, (i / KNOTS) * TAU))
      return p.R * (spot ? Math.hypot(spot.x, spot.y) : 1)
    })
    return { p, dots, outline: `M${pts.join('L')}Z`, view }
  }, [curve])
  const drag = (i: number) => (e: PointerEvent<SVGCircleElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const box = e.currentTarget.ownerSVGElement!.getBoundingClientRect()
    const x = e.clientX - box.left - box.width / 2
    const y = e.clientY - box.top - box.height / 2
    const a = (i / KNOTS) * TAU - Math.PI / 2
    const wanted = ((x * Math.cos(a) + y * Math.sin(a)) * 2 * view) / box.height
    setKnot(i, (curve.knots[i]! * wanted) / dots[i]!)
  }
  const setKnot = (i: number, v: number) => {
    const [lo, hi] = LIMITS.knot
    const knot = Number(Math.min(hi, Math.max(lo, v)).toFixed(2))
    onCurve({ knots: curve.knots.map((k, j) => (j === i ? knot : k)) }, 'knots')
  }
  const editing = part === 'ring' && curve.track === 'custom'
  return (
    <svg className="toy" viewBox={`${-view} ${-view} ${view * 2} ${view * 2}`}>
      <path className="ring" d={outline} data-on={part === 'ring'} onClick={() => onPart('ring')} />
      <circle
        className="wheel"
        cx={p.cx}
        cy={p.cy}
        r={p.r}
        data-on={part === 'wheel'}
        onClick={() => onPart('wheel')}
      />
      <path className="arm" d={`M${p.cx} ${p.cy}L${p.hx} ${p.hy}`} />
      {p.inner.map((g, i) => (
        <g key={i} data-on={part === i} onClick={() => onPart(i)}>
          <circle className="hole" cx={g.hx} cy={g.hy} r={g.hole} />
          <circle className="gear" cx={g.cx} cy={g.cy} r={g.r} />
        </g>
      ))}
      <circle className="pen" cx={p.x} cy={p.y} r={view / 34} />
      {editing &&
        curve.knots.map((v, i) => {
          const a = (i / KNOTS) * TAU - Math.PI / 2
          return (
            <circle
              key={i}
              className="knot"
              role="slider"
              tabIndex={0}
              aria-label={t.knot(i + 1)}
              aria-valuemin={LIMITS.knot[0] * 100}
              aria-valuemax={100}
              aria-valuenow={Math.round(v * 100)}
              cx={dots[i]! * Math.cos(a)}
              cy={dots[i]! * Math.sin(a)}
              r={view / 15}
              onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
              onPointerMove={drag(i)}
              onKeyDown={(e) => {
                const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key]
                if (!by) return
                e.preventDefault()
                e.stopPropagation()
                setKnot(i, v + by * 0.02)
              }}
            />
          )
        })}
    </svg>
  )
}
