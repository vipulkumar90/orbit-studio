import { useEffect, useRef, useState } from 'react'
import { IconButton, Segmented, Tabs, Thumb } from './controls'
import { PARTS, STRENGTHS } from './evolve'
import { lanes, type Node } from './history'
import { useText } from './i18n'
import { Icon } from './icons'
import { PRESETS } from './presets'
import {
  accident,
  choose,
  compare,
  get,
  loadCurve,
  revisit,
  set,
  subject,
  useStore,
  vary,
} from './store'

export function ExplorePanel() {
  const t = useText()
  return (
    <Tabs label={t.explore} tabs={['variations', 'presets', 'past']}>
      {(tab) =>
        tab === 'variations' ? <Variations /> : tab === 'presets' ? <Presets /> : <History />
      }
    </Tabs>
  )
}

function Variations() {
  const t = useText()
  const { strength, held, generations, generation, draft } = useStore((s) => s)
  const { curve, style, is } = subject(useStore((s) => s))
  const [right, setRight] = useState(0)
  const shown = generations[generation]
  const comparing = draft !== null && shown !== undefined
  // On a phone the results would otherwise land below the edge of the sheet.
  const results = useRef<HTMLUListElement>(null)
  const newest = generations.at(-1)
  const seen = useRef(newest)
  useEffect(() => {
    if (seen.current === newest) return
    seen.current = newest
    results.current?.scrollIntoView({ block: 'nearest' })
  }, [newest])
  useEffect(
    () => () => {
      if (get().draft) set({ draft: null })
    },
    [],
  )
  const go = (to: number) => set({ generation: to, draft: null })
  return (
    <>
      <p className="help">{t.subject[is]}</p>
      <Segmented
        label={t.strength}
        value={strength}
        options={STRENGTHS.map((value) => ({ value, label: t.strengths[value] }))}
        onChange={(v) => set({ strength: v })}
      />
      <div className="makers">
        <button
          type="button"
          className="button strong"
          disabled={held.length === PARTS.length}
          onClick={() => vary()}
        >
          {t.six}
        </button>
        <button
          type="button"
          className="button"
          disabled={held.length === PARTS.length}
          onClick={accident}
        >
          <Icon name="dice" />
          {t.accident}
        </button>
      </div>
      {!shown && <p className="empty">{t.noVariations}</p>}
      {shown && (
        <>
          <div className="generations">
            <IconButton
              icon="back"
              label={t.older}
              disabled={generation === 0}
              onClick={() => go(generation - 1)}
            />
            <span>{t.generation(generation + 1, generations.length)}</span>
            <IconButton
              icon="next"
              label={t.newer}
              disabled={generation === generations.length - 1}
              onClick={() => go(generation + 1)}
            />
          </div>
          <ul className="presets variations" ref={results}>
            {shown.items.map((d, i) => (
              <li key={i}>
                <button
                  type="button"
                  aria-label={t.variation(i + 1)}
                  aria-pressed={comparing ? i === right : d.curve === curve && d.style === style}
                  onClick={() => {
                    setRight(i)
                    if (comparing) compare(shown.base, d)
                    else choose(d)
                  }}
                >
                  <Thumb curve={d.curve} style={d.style} />
                </button>
              </li>
            ))}
          </ul>
          {comparing ? (
            <>
              <p className="help">{t.comparing(right + 1)}</p>
              <div className="actions">
                <button
                  type="button"
                  className="button strong"
                  onClick={() => choose(shown.items[right]!)}
                >
                  {t.use}
                </button>
                <button type="button" className="button" onClick={() => set({ draft: null })}>
                  {t.cancel}
                </button>
              </div>
            </>
          ) : (
            <div className="actions">
              <button
                type="button"
                className="button"
                onClick={() => compare(shown.base, shown.items[right]!)}
              >
                {t.compare}
              </button>
              <button type="button" className="button" onClick={() => choose(shown.base)}>
                {t.original}
              </button>
            </div>
          )}
        </>
      )}
      <div className="hold">
        <span id="hold">{t.hold}</span>
        <div className="chips" role="group" aria-labelledby="hold">
          {PARTS.map((part) => {
            const on = held.includes(part)
            return (
              <button
                key={part}
                type="button"
                aria-pressed={on}
                onClick={() => set({ held: on ? held.filter((p) => p !== part) : [...held, part] })}
              >
                <Icon name={on ? 'lock' : 'unlock'} />
                {t.parts[part]}
              </button>
            )
          })}
        </div>
      </div>
      {shown && <Seed key={shown.seed} seed={shown.seed} />}
    </>
  )
}

function Seed({ seed }: { seed: number }) {
  const t = useText()
  const [value, setValue] = useState(String(seed))
  const valid = /^\d{1,9}$/.test(value)
  return (
    <form
      className="seed"
      onSubmit={(e) => {
        e.preventDefault()
        if (valid) vary(Number(value))
      }}
    >
      <label htmlFor="seed">{t.seed}</label>
      <input
        id="seed"
        inputMode="numeric"
        autoComplete="off"
        value={value}
        aria-invalid={!valid}
        aria-describedby="seed-help"
        onChange={(e) => setValue(e.target.value.trim())}
      />
      <IconButton
        icon="check"
        label={t.six}
        disabled={!valid}
        onClick={() => vary(Number(value))}
      />
      <p className="help" id="seed-help">
        {t.seedHelp}
      </p>
    </form>
  )
}

function Presets() {
  const lang = useStore((s) => s.lang)
  return (
    <ul className="presets">
      {PRESETS.map((p) => (
        <li key={p.id}>
          <button
            type="button"
            onClick={() => {
              set({ selected: null })
              loadCurve(p.curve, p.style)
            }}
          >
            <Thumb curve={p.curve} style={p.style} />
            <span>{p.name[lang]}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

const ROW = 68
const LANE = 16

/** Newest on top. Lines at the side join each state to the one it grew from. */
function History() {
  const t = useText()
  const nodes = useStore((s) => s.history)
  const at = useStore((s) => s.at)
  const here = useRef<HTMLLIElement>(null)
  useEffect(() => {
    here.current?.scrollIntoView({ block: 'nearest' })
  }, [at])
  if (!nodes.length) return <p className="empty">{t.noHistory}</p>
  const lane = lanes(nodes)
  const wide = (Math.max(...lane.values()) + 1) * LANE
  const row = new Map(nodes.map((n, i) => [n.id, nodes.length - 1 - i]))
  const x = (n: string) => lane.get(n)! * LANE + LANE / 2
  const y = (n: string) => row.get(n)! * ROW + ROW / 2
  const link = (n: Node) => {
    if (!n.parent) return null
    const [x0, y0, x1, y1] = [x(n.parent), y(n.parent), x(n.id), y(n.id)]
    const bend = Math.min(ROW / 2, y0 - y1)
    return `M${x0} ${y0}C${x0} ${y0 - bend} ${x1} ${y0 - bend / 3} ${x1} ${y0 - bend}L${x1} ${y1}`
  }
  return (
    <>
      <p className="help">{t.historyHelp}</p>
      <div className="timeline">
        <svg width={wide} height={nodes.length * ROW} aria-hidden="true">
          {nodes.map((n) => {
            const d = link(n)
            return d && <path key={n.id} d={d} />
          })}
          {nodes.map((n) => (
            <circle key={n.id} cx={x(n.id)} cy={y(n.id)} r={4.5} data-on={n.id === at} />
          ))}
        </svg>
        <ol>
          {nodes.toReversed().map((n) => (
            <li key={n.id} ref={n.id === at ? here : undefined} style={{ height: ROW }}>
              <button
                type="button"
                aria-current={n.id === at || undefined}
                onClick={() => revisit(n.id)}
              >
                {n.thumb ? <img src={n.thumb} alt="" /> : <i />}
                <span>
                  {t.curves(n.art.layers.length)}
                  {n.id === at && <small>{t.here}</small>}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </>
  )
}
