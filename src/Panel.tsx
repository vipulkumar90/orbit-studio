import { useState } from 'react'
import { gcd, petalsOf, teethFor, turnOptions, turnsOf, type Curve } from './curve'
import { useText } from './i18n'
import { HOME, INKS, LIMITS, PAPER, PAPERS, type Layer, type Style } from './model'
import { PRESETS, surprise } from './presets'
import {
  duplicateLayer,
  edit,
  editCurve,
  editLayer,
  editTeeth,
  loadCurve,
  moveLayer,
  removeLayer,
  replay,
  seal,
  set,
  useStore,
} from './store'
import { layerOf } from './stage'
import { IconButton, Segmented, Slider, Swatches, Switch, Thumb } from './controls'
import { Icon } from './icons'

const pct = (v: number) => `${Math.round(v * 100)}%`
const deg = (v: number) => `${v}°`
const TABS = ['shape', 'color', 'stroke', 'motion', 'more'] as const

function SideSwitch() {
  const t = useText()
  const curve = useStore((s) => s.art.curve)
  return (
    <Segmented
      label={t.mode}
      value={curve.mode}
      options={[
        { value: 'inside', label: t.inside },
        { value: 'outside', label: t.outside },
      ]}
      // A wheel bigger than the ring only works outside, so it shrinks to fit when it goes in.
      onChange={(mode) => editCurve({ mode, wheel: Math.min(curve.wheel, curve.ring - 1) })}
    />
  )
}

function ShapeTab({ curve }: { curve: Curve }) {
  const t = useText()
  const petals = petalsOf(curve)
  const ratio = curve.wheel / curve.ring
  const options = turnOptions(Math.min(72, Math.max(2, petals)))
  const turns = turnsOf(curve)
  const nearest = options.reduce(
    (best, q, i) => (Math.abs(q - turns) < Math.abs(options[best]! - turns) ? i : best),
    0,
  )
  return (
    <>
      <Slider
        label={t.petals}
        min={2}
        max={72}
        value={petals}
        onChange={(v) => editTeeth(teethFor(v, ratio), 'petals')}
      />
      {options.length > 1 && petals <= 72 && (
        <Slider
          label={t.turns}
          min={0}
          max={options.length - 1}
          value={nearest}
          shown={String(turns)}
          onChange={(i) => editTeeth(teethFor(petals, options[i]! / petals), 'turns')}
        />
      )}
      <Slider
        label={t.pen}
        min={LIMITS.pen[0]}
        max={1}
        step={0.01}
        value={curve.pen}
        shown={pct(curve.pen)}
        onChange={(pen) => editCurve({ pen }, 'pen')}
      />
    </>
  )
}

function MoreTab({ curve }: { curve: Curve }) {
  const t = useText()
  const maxWheel = curve.mode === 'inside' ? curve.ring - 1 : LIMITS.wheel[1]
  return (
    <>
      <Slider
        label={t.copies}
        min={1}
        max={LIMITS.repeat[1]}
        value={curve.repeat}
        onChange={(repeat) =>
          // A copy with no twist or shrink would land exactly on the first and look broken.
          editCurve(
            { repeat, ...(repeat > 1 && !curve.twist && !curve.shrink ? { twist: 3 } : {}) },
            'repeat',
          )
        }
      />
      {curve.repeat > 1 && (
        <>
          <Slider
            label={t.twist}
            min={0}
            max={LIMITS.twist[1]}
            step={0.5}
            value={curve.twist}
            shown={deg(curve.twist)}
            onChange={(twist) => editCurve({ twist }, 'twist')}
          />
          <Slider
            label={t.shrink}
            min={0}
            max={LIMITS.shrink[1]}
            step={0.01}
            value={curve.shrink}
            shown={pct(curve.shrink)}
            onChange={(shrink) => editCurve({ shrink }, 'shrink')}
          />
        </>
      )}
      <Slider
        label={t.size}
        min={LIMITS.size[0]}
        max={LIMITS.size[1]}
        step={0.01}
        value={curve.size}
        shown={pct(curve.size)}
        onChange={(size) => editCurve({ size }, 'size')}
      />
      <Slider
        label={t.start}
        min={-180}
        max={180}
        value={Math.round(curve.start)}
        shown={deg(Math.round(curve.start))}
        onChange={(start) => editCurve({ start }, 'start')}
      />
      <Slider
        label={t.ring}
        min={LIMITS.ring[0]}
        max={LIMITS.ring[1]}
        value={curve.ring}
        onChange={(ring) =>
          editTeeth(
            {
              ring,
              wheel: curve.mode === 'inside' ? Math.min(curve.wheel, ring - 1) : curve.wheel,
            },
            'ring',
          )
        }
      />
      <Slider
        label={t.wheel}
        min={LIMITS.wheel[0]}
        max={maxWheel}
        value={curve.wheel}
        onChange={(wheel) => editTeeth({ wheel }, 'wheel')}
      />
    </>
  )
}

type StyleEdit = (patch: Partial<Style>, key?: string) => void

function InkEditor({ style, onEdit }: { style: Style; onEdit: StyleEdit }) {
  const t = useText()
  const [edge, setEdge] = useState(false)
  const second = edge && style.ink2 !== null
  return (
    <>
      <Switch
        label={t.blend}
        checked={style.ink2 !== null}
        onChange={(on) =>
          onEdit({ ink2: on ? (INKS.find((c) => c !== style.ink && c !== INKS[0]) ?? null) : null })
        }
      />
      {style.ink2 !== null && (
        <div className="wells">
          <button type="button" aria-pressed={!second} onClick={() => setEdge(false)}>
            <i style={{ background: style.ink }} />
            {t.center}
          </button>
          <button type="button" aria-pressed={second} onClick={() => setEdge(true)}>
            <i style={{ background: style.ink2 }} />
            {t.edge}
          </button>
        </div>
      )}
      <Swatches
        label={t.ink}
        colors={INKS}
        custom={t.custom}
        value={second ? style.ink2 : style.ink}
        onChange={(c) => onEdit(second ? { ink2: c } : { ink: c }, 'ink')}
      />
    </>
  )
}

function LineEditor({ style, onEdit }: { style: Style; onEdit: StyleEdit }) {
  const t = useText()
  return (
    <>
      <Slider
        label={t.width}
        min={LIMITS.width[0]}
        max={LIMITS.width[1]}
        step={0.1}
        value={style.width}
        shown={style.width.toFixed(1)}
        onChange={(width) => onEdit({ width }, 'width')}
      />
      <Segmented
        label={t.line}
        value={style.line}
        onChange={(line) => onEdit({ line })}
        options={(['solid', 'dash', 'dot'] as const).map((value) => ({ value, label: t[value] }))}
      />
    </>
  )
}

function PaperPicker() {
  const t = useText()
  const paper = useStore((s) => s.art.paper ?? PAPER[s.theme])
  return (
    <div className="group">
      <h3>{t.paper}</h3>
      <Swatches
        label={t.paper}
        colors={PAPERS}
        custom={t.custom}
        value={paper}
        onChange={(c) => edit({ paper: c }, 'paper')}
      />
    </div>
  )
}

function MotionTab() {
  const t = useText()
  const speed = useStore((s) => s.speed)
  const gears = useStore((s) => s.gears)
  const ghost = useStore((s) => s.ghost)
  const bare = useStore((s) => s.bare)
  const empty = useStore((s) => !s.art.layers.some((l) => l.visible))
  return (
    <>
      <Slider
        label={t.speed}
        min={0.25}
        max={4}
        step={0.25}
        value={speed}
        shown={`${speed}×`}
        onChange={(v) => set({ speed: v })}
      />
      <Switch label={t.gears} checked={gears} onChange={(v) => set({ gears: v })} />
      <Switch label={t.bare} checked={bare} onChange={(v) => set({ bare: v })} />
      <Switch label={t.ghost} checked={ghost} onChange={(v) => set({ ghost: v })} />
      <button type="button" className="button" disabled={empty} onClick={replay}>
        {t.replay}
      </button>
    </>
  )
}

function DrawPanel() {
  const t = useText()
  const [tab, setTab] = useState<(typeof TABS)[number]>('shape')
  const { curve, style } = useStore((s) => s.art)
  const editStyle: StyleEdit = (patch, key) =>
    edit({ style: { ...style, ...patch } }, key, { pending: true })
  return (
    <>
      <div
        className="tabs"
        role="tablist"
        aria-label={t.draw}
        onKeyDown={(e) => {
          const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
          if (!by) return
          const next = TABS[(TABS.indexOf(tab) + by + TABS.length) % TABS.length]!
          setTab(next)
          document.getElementById(`tab-${next}`)?.focus()
        }}
      >
        {TABS.map((id) => (
          <button
            key={id}
            id={`tab-${id}`}
            type="button"
            role="tab"
            aria-selected={id === tab}
            aria-controls="tab-body"
            tabIndex={id === tab ? 0 : -1}
            onClick={() => setTab(id)}
          >
            {t[id]}
          </button>
        ))}
      </div>
      <div className="stack" id="tab-body" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === 'shape' && <SideSwitch />}
        {tab === 'shape' && <ShapeTab curve={curve} />}
        {tab === 'color' && <InkEditor style={style} onEdit={editStyle} />}
        {tab === 'color' && <PaperPicker />}
        {tab === 'stroke' && <LineEditor style={style} onEdit={editStyle} />}
        {tab === 'motion' && <MotionTab />}
        {tab === 'more' && <MoreTab curve={curve} />}
      </div>
    </>
  )
}

function LayerActions({ layer }: { layer: Layer }) {
  const t = useText()
  return (
    <div className="actions">
      <IconButton icon="copy" text label={t.duplicate} onClick={() => duplicateLayer(layer.id)} />
      <IconButton icon="trash" text label={t.remove} onClick={() => removeLayer(layer.id)} />
    </div>
  )
}

function SelectPanel({ layer }: { layer: Layer }) {
  const onEdit: StyleEdit = (patch, key) =>
    editLayer(layer.id, { style: { ...layer.style, ...patch } }, key)
  return (
    <>
      <InkEditor style={layer.style} onEdit={onEdit} />
      <LineEditor style={layer.style} onEdit={onEdit} />
      <LayerActions layer={layer} />
    </>
  )
}

function TransformPanel({ layer }: { layer: Layer }) {
  const t = useText()
  return (
    <>
      <Slider
        label={t.rotation}
        min={-180}
        max={180}
        value={Math.round(layer.rot)}
        shown={deg(Math.round(layer.rot))}
        onChange={(rot) => editLayer(layer.id, { rot }, 'rot')}
      />
      <Slider
        label={t.size}
        min={LIMITS.scale[0]}
        max={LIMITS.scale[1]}
        step={0.01}
        value={layer.scale}
        shown={pct(layer.scale)}
        onChange={(scale) => editLayer(layer.id, { scale }, 'size')}
      />
      <div className="actions">
        <button
          type="button"
          className="button"
          onClick={() => editLayer(layer.id, { x: 0, y: 0 })}
        >
          {t.recenter}
        </button>
        <button type="button" className="button" onClick={() => editLayer(layer.id, HOME)}>
          {t.reset}
        </button>
      </div>
    </>
  )
}

function LayersPanel() {
  const t = useText()
  const layers = useStore((s) => s.art.layers)
  const selected = useStore((s) => s.selected)
  if (!layers.length) return <p className="empty">{t.noLayers}</p>
  return (
    <ol className="layers">
      {layers.toReversed().map((l, i) => {
        const on = l.id === selected
        return (
          <li key={l.id} data-on={on} data-off={!l.visible}>
            <button
              type="button"
              className="layer-pick"
              aria-pressed={on}
              onClick={() => set({ selected: on ? null : l.id })}
            >
              <Thumb curve={l.curve} style={l.style} extent={l.extent} />
              <span>{t.layerName(l.curve.ring / gcd(l.curve.ring, l.curve.wheel))}</span>
            </button>
            <IconButton
              icon={l.visible ? 'eye' : 'eyeOff'}
              label={l.visible ? t.hide : t.show}
              onClick={() => {
                seal()
                editLayer(l.id, { visible: !l.visible })
              }}
            />
            {on && (
              <div className="layer-tools">
                <IconButton
                  icon="up"
                  label={t.up}
                  disabled={i === 0}
                  onClick={() => moveLayer(l.id, 1)}
                />
                <IconButton
                  icon="down"
                  label={t.down}
                  disabled={i === layers.length - 1}
                  onClick={() => moveLayer(l.id, -1)}
                />
                <IconButton icon="copy" label={t.duplicate} onClick={() => duplicateLayer(l.id)} />
                <IconButton icon="trash" label={t.remove} onClick={() => removeLayer(l.id)} />
              </div>
            )}
          </li>
        )
      })}
    </ol>
  )
}

function PresetsPanel() {
  const t = useText()
  const lang = useStore((s) => s.lang)
  return (
    <>
      <button
        type="button"
        className="button wide"
        onClick={() => {
          const s = surprise()
          loadCurve(s.curve, s.style)
        }}
      >
        <Icon name="dice" />
        {t.surprise}
      </button>
      <ul className="presets">
        {PRESETS.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => loadCurve(p.curve, p.style)}>
              <Thumb curve={p.curve} style={p.style} />
              <span>{p.name[lang]}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

export function Panel() {
  const t = useText()
  const tool = useStore((s) => s.tool)
  const layer = useStore(layerOf)
  if (tool === 'draw') return <DrawPanel />
  return (
    <div className="stack">
      <h2>{t[tool]}</h2>
      {tool === 'presets' && <PresetsPanel />}
      {tool === 'layers' && <LayersPanel />}
      {(tool === 'select' || tool === 'transform') && !layer && (
        <p className="empty">{t.noSelection}</p>
      )}
      {tool === 'select' && layer && <SelectPanel layer={layer} />}
      {tool === 'transform' && layer && <TransformPanel layer={layer} />}
    </div>
  )
}
