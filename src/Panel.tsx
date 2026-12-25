import { useMemo, useState, type ReactNode } from 'react'
import { gcd, petalsOf, teethFor, turnOptions, turnsOf, type Curve } from './curve'
import { useText } from './i18n'
import {
  FILLS,
  HOME,
  INKS,
  isDark,
  LIMITS,
  MATERIALS,
  MAX_COLORS,
  PAPER,
  PAPERS,
  type Layer,
  type Style,
} from './model'
import { adopt, MAX_OWN, PALETTES, RAINBOW, shuffle } from './palettes'
import { copiesFor } from './params'
import { PRESETS, SHAPES, surprise } from './presets'
import {
  applyPalette,
  duplicateLayer,
  edit,
  editCurve,
  editLayer,
  editStyle,
  editTeeth,
  finishedLayer,
  get,
  loadCurve,
  moveLayer,
  removeLayer,
  replay,
  seal,
  set,
  setOwn,
  useStore,
} from './store'
import { layerOf, paperOf } from './stage'
import {
  Dial,
  IconButton,
  Pictures,
  Sample,
  Segmented,
  Slider,
  Swatches,
  Switch,
  Thumb,
  useSettled,
} from './controls'
import { Icon } from './icons'

const pct = (v: number) => `${Math.round(v * 100)}%`
const deg = (v: number) => `${v}°`

/** What the design controls change: the curve being drawn, or a selected layer. */
interface Target {
  curve: Curve
  style: Style
  onCurve: (patch: Partial<Curve>, key?: string) => void
  onTeeth: (patch: Partial<Curve>, key: string) => void
  onStyle: (patch: Partial<Style>, key?: string) => void
  onShape: (curve: Curve) => void
  onPalette: (colors: string[], fill: Style['fill'], paper?: string) => void
}

// --- Shape ---

const PETALS = [3, 5, 6, 8, 12]
const COPIES = [1, 3, 6, 12, 20]
const DEPTHS = [0.2, 0.4, 0.6, 0.8, 1]

function ShapeTab({ target }: { target: Target }) {
  const t = useText()
  const lang = useStore((s) => s.lang)
  const { curve, onCurve, onTeeth, onShape } = target
  const seen = useSettled(curve)
  const style = useSettled(target.style)
  // Kept between renders: a new object here would redraw its picture on every slider step.
  const pictures = useMemo(
    () => ({
      petals: PETALS.map((n) => ({
        value: n,
        label: String(n),
        curve: { ...seen, ...teethFor(n, seen.wheel / seen.ring) },
      })),
      copies: COPIES.map((n, i) => ({
        value: n,
        label: String(i + 1),
        curve: { ...seen, ...copiesFor(seen, n) },
      })),
      depths: DEPTHS.map((pen) => ({ value: pen, label: pct(pen), curve: { ...seen, pen } })),
    }),
    [seen],
  )
  return (
    <>
      <ul className="presets shapes">
        {SHAPES.map((s) => (
          <li key={s.id}>
            <button type="button" onClick={() => onShape(s.curve)}>
              <Thumb curve={s.curve} style={style} />
              <span>{s.name[lang]}</span>
            </button>
          </li>
        ))}
      </ul>
      <Pictures
        label={t.petals}
        value={petalsOf(curve)}
        shown={String(petalsOf(curve))}
        style={style}
        options={pictures.petals}
        onChange={(n) => onTeeth(teethFor(n, curve.wheel / curve.ring), 'petals')}
      />
      <Pictures
        label={t.complexity}
        value={curve.repeat}
        style={style}
        options={pictures.copies}
        onChange={(n) => onCurve(copiesFor(curve, n))}
      />
      <Pictures
        label={t.depth}
        value={curve.pen}
        style={style}
        options={pictures.depths}
        onChange={(pen) => onCurve({ pen })}
      />
      <div className="turn-size">
        <Dial
          label={t.rotation}
          value={Math.round(curve.start)}
          onChange={(start) => onCurve({ start }, 'start')}
        >
          <Thumb curve={seen} style={style} />
        </Dial>
        <Slider
          label={t.size}
          min={LIMITS.size[0]}
          max={LIMITS.size[1]}
          step={0.01}
          value={curve.size}
          shown={pct(curve.size)}
          onChange={(size) => onCurve({ size }, 'size')}
        />
      </div>
      <Advanced target={target} />
    </>
  )
}

function Group({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) {
  return (
    <details name="advanced" open={open}>
      <summary>{title}</summary>
      <div className="stack">{children}</div>
    </details>
  )
}

function Advanced({ target }: { target: Target }) {
  const t = useText()
  const open = useStore((s) => s.advanced)
  return (
    <div className="group">
      <button
        type="button"
        className="fold"
        aria-expanded={open}
        onClick={() => set({ advanced: !open })}
      >
        {t.advanced}
        <Icon name="down" />
      </button>
      {open && <AdvancedBody target={target} />}
    </div>
  )
}

function AdvancedBody({ target: { curve, onCurve, onTeeth } }: { target: Target }) {
  const t = useText()
  const petals = petalsOf(curve)
  const turns = turnsOf(curve)
  const options = turnOptions(Math.min(72, Math.max(2, petals)))
  const nearest = options.reduce(
    (best, q, i) => (Math.abs(q - turns) < Math.abs(options[best]! - turns) ? i : best),
    0,
  )
  const inside = curve.mode === 'inside'
  /** A slider for one plain setting of the curve. */
  const plain = (
    id: 'pen' | 'twist' | 'shrink' | 'taper' | 'wave' | 'waves' | 'nest' | 'nestSpeed' | 'phase',
    label: string,
    step: number,
    shown: (v: number) => string,
    help?: string,
  ) => (
    <Slider
      label={label}
      help={help}
      min={LIMITS[id][0]}
      max={LIMITS[id][1]}
      step={step}
      value={curve[id]}
      shown={shown(curve[id])}
      onChange={(v) => onCurve({ [id]: v }, id)}
    />
  )
  const phase = plain('phase', t.phase, 5, deg, t.phaseHelp)
  return (
    <div className="advanced">
      <p className="closure">{t.closure(petals, turns)}</p>
      <Group title={t.gearSet} open>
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
        <p className="help">{inside ? t.insideHelp : t.outsideHelp}</p>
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
          label={t.wheel}
          help={t.wheelHelp}
          min={LIMITS.wheel[0]}
          max={inside ? curve.ring - 1 : LIMITS.wheel[1]}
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
          label={t.petals}
          min={2}
          max={72}
          value={petals}
          onChange={(v) => onTeeth(teethFor(v, curve.wheel / curve.ring), 'petals')}
        />
        {plain('pen', t.pen, 0.01, pct, t.penHelp)}
      </Group>
      <Group title={t.repeats}>
        <Slider
          label={t.copies}
          min={1}
          max={LIMITS.repeat[1]}
          value={curve.repeat}
          onChange={(repeat) =>
            // A copy with nothing to set it apart would land exactly on the first and look broken.
            onCurve(
              {
                repeat,
                ...(repeat > 1 && !curve.twist && !curve.shrink && !curve.taper && { twist: 3 }),
              },
              'repeat',
            )
          }
        />
        {curve.repeat > 1 && (
          <>
            {plain('twist', t.twist, 0.5, (v) => deg(Number(v.toFixed(1))))}
            {plain('shrink', t.shrink, 0.01, pct, t.shrinkHelp)}
            {plain('taper', t.taper, 0.01, pct, t.taperHelp)}
          </>
        )}
      </Group>
      <Group title={t.waveSet}>
        {plain('wave', t.wave, 0.01, pct, t.waveHelp)}
        {curve.wave > 0 && plain('waves', t.waves, 1, (v) => `${v}×`, t.wavesHelp)}
        {curve.wave > 0 && phase}
      </Group>
      <Group title={t.nestSet}>
        {plain('nest', t.nest, 0.01, pct, t.nestHelp)}
        {curve.nest > 0 && plain('nestSpeed', t.nestSpeed, 1, (v) => `${v}×`, t.nestSpeedHelp)}
        {curve.nest > 0 && phase}
      </Group>
      <Group title={t.resolution}>
        <Slider
          label={t.points}
          help={t.pointsHelp}
          min={1}
          max={LIMITS.points[1] + 1}
          value={curve.points || LIMITS.points[1] + 1}
          shown={curve.points ? String(curve.points) : t.smooth}
          onChange={(v) => onCurve({ points: v > LIMITS.points[1] ? 0 : v }, 'points')}
        />
      </Group>
    </div>
  )
}

// --- Colour ---

const strip = (colors: string[]) =>
  `linear-gradient(to right, ${colors
    .map((c, i) => `${c} ${(i / colors.length) * 100}% ${((i + 1) / colors.length) * 100}%`)
    .join(', ')})`

function ColorTab({ target }: { target: Target }) {
  const t = useText()
  const lang = useStore((s) => s.lang)
  const locks = useStore((s) => s.locks)
  const own = useStore((s) => s.own)
  const [picked, setPicked] = useState(0)
  const { style, onStyle, onPalette } = target
  const { colors, fill } = style
  const slots = fill === 'solid' ? colors.slice(0, 1) : colors
  const at = Math.min(picked, slots.length - 1)
  const recolor = (i: number, c: string) => colors.map((old, k) => (k === i ? c : old))
  const adoptAll = (next: string[], paper?: string, as?: Style['fill']) =>
    onPalette(adopt(colors, locks, next), as ?? (fill === 'solid' ? 'blend' : fill), paper)
  const known = own.some((p) => p.join() === colors.join())
  return (
    <>
      <Segmented
        label={t.fill}
        value={fill}
        options={FILLS.map((value) => ({ value, label: t[value] }))}
        onChange={(next) =>
          onStyle({
            fill: next,
            // Every fill but solid needs a second colour to show.
            ...(next !== 'solid' &&
              colors.length < 2 && {
                colors: [...colors, INKS.slice(3).find((c) => c !== colors[0])!],
              }),
          })
        }
      />
      <div className="wells">
        {slots.map((c, i) => (
          <div key={i}>
            <button
              type="button"
              className="well"
              style={{ background: c }}
              aria-label={t.colorSlot(i + 1, c)}
              aria-pressed={i === at}
              onClick={() => setPicked(i)}
            />
            <IconButton
              icon={locks[i] ? 'lock' : 'unlock'}
              label={t.lock(i + 1)}
              pressed={!!locks[i]}
              onClick={() =>
                set({
                  locks: Array.from({ length: MAX_COLORS }, (_, k) =>
                    k === i ? !locks[k] : !!locks[k],
                  ),
                })
              }
            />
          </div>
        ))}
        {fill !== 'solid' && colors.length < MAX_COLORS && (
          <IconButton
            icon="plus"
            label={t.addColor}
            className="well-add"
            onClick={() => {
              onStyle({ colors: [...colors, INKS.slice(3).find((c) => !colors.includes(c))!] })
              setPicked(colors.length)
            }}
          />
        )}
      </div>
      <Swatches
        label={t.ink}
        colors={INKS}
        custom={t.custom}
        value={slots[at]!}
        onChange={(c) => onStyle({ colors: recolor(at, c) }, 'ink')}
      />
      <div className="actions">
        <IconButton
          icon="dice"
          text
          label={t.shuffle}
          disabled={slots.every((_, i) => locks[i])}
          onClick={() => onStyle({ colors: shuffle(colors, locks) })}
        />
        <IconButton
          icon="trash"
          text
          label={t.removeColor}
          disabled={slots.length < 3}
          onClick={() => {
            onStyle({ colors: colors.toSpliced(at, 1) })
            set({ locks: locks.toSpliced(at, 1) })
          }}
        />
      </div>
      {fill === 'flow' && (
        <Slider
          label={t.cycles}
          min={LIMITS.cycles[0]}
          max={LIMITS.cycles[1]}
          value={style.cycles}
          shown={`${style.cycles}×`}
          onChange={(cycles) => onStyle({ cycles }, 'cycles')}
        />
      )}
      <div className="group">
        <h3>{t.palettes}</h3>
        <ul className="palettes">
          {PALETTES.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => adoptAll(p.colors, p.paper)}>
                <i style={{ background: strip(p.colors) }} />
                {p.name[lang]}
              </button>
            </li>
          ))}
          <li>
            <button type="button" onClick={() => adoptAll(RAINBOW, undefined, 'flow')}>
              <i style={{ background: strip(RAINBOW) }} />
              {t.rainbow}
            </button>
          </li>
          {own.map((p, i) => (
            <li key={p.join()} className="own">
              <button type="button" onClick={() => adoptAll(p)}>
                <i style={{ background: strip(p) }} />
                {t.ownPalette(i + 1)}
              </button>
              <IconButton
                icon="close"
                label={t.forget(i + 1)}
                onClick={() => setOwn(own.filter((q) => q !== p))}
              />
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="button"
          disabled={known || own.length >= MAX_OWN || fill === 'solid'}
          onClick={() => setOwn([...own, colors])}
        >
          {t.savePalette}
        </button>
      </div>
      <Background />
    </>
  )
}

function Background() {
  const t = useText()
  const paper = useStore((s) => s.art.paper ?? PAPER[s.theme])
  const clear = useStore((s) => s.art.clear)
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
      <Switch label={t.transparent} checked={clear} onChange={(v) => edit({ clear: v })} />
    </div>
  )
}

// --- Line ---

function LineTab({ target: { style, onStyle } }: { target: Target }) {
  const t = useText()
  const seen = useSettled(style)
  const paper = useStore((s) => paperOf(s))
  return (
    <>
      <ul className="materials">
        {MATERIALS.map((material) => (
          <li key={material}>
            <button
              type="button"
              aria-pressed={material === style.material}
              onClick={() => onStyle({ material })}
            >
              <Sample style={{ ...seen, material }} paper={paper} />
              <span>{t.materials[material]}</span>
            </button>
          </li>
        ))}
      </ul>
      <Slider
        label={t.width}
        look="wedge"
        min={LIMITS.width[0]}
        max={LIMITS.width[1]}
        step={0.1}
        value={style.width}
        shown={style.width.toFixed(1)}
        onChange={(width) => onStyle({ width }, 'width')}
      />
      <Slider
        label={t.alpha}
        look="fade"
        min={0}
        max={1 - LIMITS.alpha[0]}
        step={0.05}
        value={Number((1 - style.alpha).toFixed(2))}
        shown={pct(1 - style.alpha)}
        onChange={(v) => onStyle({ alpha: Number((1 - v).toFixed(2)) }, 'alpha')}
      />
      <Segmented
        label={t.line}
        value={style.line}
        onChange={(line) => onStyle({ line })}
        options={(['solid', 'dash', 'dot'] as const).map((value) => ({
          value,
          label: t.lines[value],
        }))}
      />
    </>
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

type Tab = 'shape' | 'color' | 'stroke' | 'motion'

function Tabs({ tabs, children }: { tabs: readonly Tab[]; children: (tab: Tab) => ReactNode }) {
  const t = useText()
  const [tab, setTab] = useState<Tab>('shape')
  return (
    <>
      <div
        className="tabs"
        role="tablist"
        aria-label={t.draw}
        onKeyDown={(e) => {
          const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
          if (!by) return
          const next = tabs[(tabs.indexOf(tab) + by + tabs.length) % tabs.length]!
          setTab(next)
          document.getElementById(`tab-${next}`)?.focus()
        }}
      >
        {tabs.map((id) => (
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
        {children(tab)}
      </div>
    </>
  )
}

function DesignTab({ tab, target }: { tab: Tab; target: Target }) {
  if (tab === 'shape') return <ShapeTab target={target} />
  if (tab === 'color') return <ColorTab target={target} />
  if (tab === 'stroke') return <LineTab target={target} />
  return <MotionTab />
}

function DrawPanel() {
  const t = useText()
  const { curve, style } = useStore((s) => s.art)
  const finished = useStore(finishedLayer)
  const target: Target = {
    curve,
    style,
    onCurve: editCurve,
    onTeeth: editTeeth,
    onStyle: editStyle,
    onShape: (shape) =>
      loadCurve({ ...shape, size: curve.size, dir: curve.dir }, get().art.style, false),
    onPalette: applyPalette,
  }
  return (
    <Tabs tabs={['shape', 'color', 'stroke', 'motion']}>
      {(tab) => (
        <>
          {finished && tab !== 'motion' && (
            <p className="finished">
              {t.finished}
              <button type="button" onClick={() => set({ pending: true })}>
                {t.another}
              </button>
            </p>
          )}
          <DesignTab tab={tab} target={target} />
        </>
      )}
    </Tabs>
  )
}

function SelectPanel({ layer }: { layer: Layer }) {
  const t = useText()
  const { id, curve, style } = layer
  const onCurve: Target['onCurve'] = (patch, key) =>
    editLayer(id, { curve: { ...curve, ...patch } }, key)
  const onStyle: Target['onStyle'] = (patch, key) =>
    editLayer(id, { style: { ...style, ...patch } }, key)
  const target: Target = {
    curve,
    style,
    onCurve,
    onTeeth: onCurve,
    onStyle,
    onShape: (shape) => onCurve({ ...shape, size: curve.size, dir: curve.dir }),
    onPalette: (colors, fill) => onStyle({ colors, fill }),
  }
  return (
    <>
      <Tabs tabs={['shape', 'color', 'stroke']}>
        {(tab) => <DesignTab tab={tab} target={target} />}
      </Tabs>
      <div className="actions">
        <IconButton icon="copy" text label={t.duplicate} onClick={() => duplicateLayer(id)} />
        <IconButton icon="trash" text label={t.remove} onClick={() => removeLayer(id)} />
      </div>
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
          const s = surprise(isDark(paperOf(get())))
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
