import { Segmented, Slider, pct } from './controls'
import { useText } from './i18n'
import { LIMITS } from './model'
import { COUNTS, KINDS, STARTS, type Pattern } from './pattern'
import { applyDraft, set, tryPattern, useStore } from './store'

/** Repeats layers around the paper. Changes show on the paper at once, and count once applied. */
export function Arrange() {
  const t = useText()
  const selected = useStore((s) => s.selected)
  const trying = useStore((s) => s.draft !== null)
  const pattern = useStore((s) => {
    const layers = s.draft ?? s.art.layers
    return (layers.find((l) => l.id === s.selected) ?? layers.at(-1))?.pattern ?? null
  })
  const change = (patch: Partial<Pattern>) => pattern && tryPattern({ ...pattern, ...patch })
  return (
    <div className="group">
      <h3>{t.arrange}</h3>
      <p className="help">{selected ? t.arrangeOne : t.arrangeAll}</p>
      <div className="chips" role="group" aria-label={t.arrange}>
        <button type="button" aria-pressed={!pattern} onClick={() => tryPattern(null)}>
          {t.once}
        </button>
        {KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            aria-pressed={pattern?.kind === kind}
            onClick={() => tryPattern(STARTS[kind])}
          >
            {t.kinds[kind]}
          </button>
        ))}
      </div>
      {trying && (
        <div className="actions">
          <button type="button" className="button strong" onClick={applyDraft}>
            {t.apply}
          </button>
          <button type="button" className="button" onClick={() => set({ draft: null })}>
            {t.cancel}
          </button>
        </div>
      )}
      {pattern && (
        <>
          {pattern.kind === 'mirror' ? (
            <Segmented
              label={t.mirrors}
              value={pattern.count}
              options={[
                { value: 1, label: '1' },
                { value: 2, label: '2' },
              ]}
              onChange={(count) => change({ count })}
            />
          ) : (
            <Slider
              label={pattern.kind === 'grid' ? t.rows : t.count}
              min={COUNTS[pattern.kind][0]}
              max={COUNTS[pattern.kind][1]}
              value={pattern.count}
              onChange={(count) => change({ count })}
            />
          )}
          <Slider
            label={t.spread}
            min={LIMITS.spread[0]}
            max={LIMITS.spread[1]}
            step={0.01}
            value={pattern.spread}
            shown={pct(pattern.spread)}
            onChange={(spread) => change({ spread })}
          />
          <Slider
            label={t.copySize}
            min={LIMITS.fit[0]}
            max={LIMITS.fit[1]}
            step={0.01}
            value={pattern.fit}
            shown={pct(pattern.fit)}
            onChange={(fit) => change({ fit })}
          />
        </>
      )}
    </div>
  )
}
