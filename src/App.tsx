import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointer,
} from 'react'
import { fill, IconButton, Menu, Segmented, Switch } from './controls'
import { useText } from './i18n'
import { Icon } from './icons'
import { canExport, toPng, toSvg } from './paint'
import { PARAMS, showParam, type Param } from './params'
import { Panel } from './Panel'
import { createStage, paperOf, type Stage } from './stage'
import {
  editLayer,
  edit,
  finish,
  get,
  inkShown,
  keepInk,
  live,
  newArt,
  onProgress,
  redo,
  removeLayer,
  restart,
  set,
  setFocus,
  setLang,
  setMode,
  setProgress,
  setTheme,
  setTool,
  togglePlay,
  undo,
  useStore,
  type Tool,
} from './store'

const TOOLS: Tool[] = ['select', 'draw', 'transform', 'layers', 'presets']
const KEYS: Record<string, Tool> = {
  v: 'select',
  d: 'draw',
  t: 'transform',
  l: 'layers',
  p: 'presets',
}

const wide = matchMedia('(min-width: 900px)')
const useWide = () =>
  useSyncExternalStore(
    (fn) => {
      wide.addEventListener('change', fn)
      return () => wide.removeEventListener('change', fn)
    },
    () => wide.matches,
  )

const Logo = () => (
  <svg className="logo" viewBox="0 0 32 32" fill="none" strokeWidth="2" aria-hidden="true">
    <circle cx="16" cy="16" r="13" stroke="currentColor" />
    <circle cx="16" cy="10.5" r="7.500" stroke="var(--brass)" />
    <circle cx="16" cy="6" r="2" fill="var(--brass)" />
  </svg>
)

function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen()
  else document.documentElement.requestFullscreen().catch(() => {})
}

function download(blob: Blob, ext: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `orbit-studio-${new Date().toLocaleDateString('sv')}.${ext}`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

function ExportMenu({ phone }: { phone: boolean }) {
  const t = useText()
  const [size, setSize] = useState(2048)
  const clear = useStore((s) => s.art.clear)
  const [failed, setFailed] = useState(false)
  const ready = useStore((s) => canExport(s.art, s.inking && s.mode !== 'gesture'))
  const paper = () => (clear ? null : paperOf(get()))
  return (
    <Menu icon="export" label={t.export} text={!phone} className="primary">
      {(close) => (
        <>
          <h3>{t.pixels}</h3>
          <Segmented
            label={t.pixels}
            value={size}
            onChange={setSize}
            options={[1024, 2048, 4096].map((value) => ({ value, label: String(value) }))}
          />
          <Switch label={t.transparent} checked={clear} onChange={(v) => edit({ clear: v })} />
          <button
            type="button"
            className="button strong"
            disabled={!ready}
            onClick={async () => {
              const blob = await toPng(get().art, inkShown(), paper(), size).catch(() => null)
              setFailed(!blob)
              if (!blob) return
              download(blob, 'png')
              close()
            }}
          >
            {t.png}
          </button>
          <button
            type="button"
            className="button"
            disabled={!ready}
            onClick={() => {
              download(
                new Blob([toSvg(get().art, inkShown(), paper())], { type: 'image/svg+xml' }),
                'svg',
              )
              close()
            }}
          >
            {t.svg}
          </button>
          {!ready && <p className="empty">{t.exportEmpty}</p>}
          {failed && (
            <p className="empty" role="alert">
              {t.exportFailed}
            </p>
          )}
        </>
      )}
    </Menu>
  )
}

function ModeSwitch() {
  const t = useText()
  const mode = useStore((s) => s.mode)
  return (
    <Segmented
      label={t.drawBy}
      value={mode}
      onChange={setMode}
      options={[
        { value: 'hand', label: t.handMode },
        { value: 'auto', label: t.auto },
        { value: 'gesture', label: t.gesture },
      ]}
    />
  )
}

function ViewMenu({ phone, onFit }: { phone: boolean; onFit: () => void }) {
  const t = useText()
  const { gears, ghost, grid, theme, lang } = useStore((s) => s)
  return (
    <Menu icon="view" label={t.view}>
      {(close) => (
        <>
          {phone && (
            <>
              <button
                type="button"
                className="button"
                onClick={() => {
                  newArt()
                  close()
                }}
              >
                {t.new}
              </button>
              <button
                type="button"
                className="button"
                onClick={() => {
                  onFit()
                  close()
                }}
              >
                {t.fit}
              </button>
              <button type="button" className="button" onClick={() => setFocus(true)}>
                {t.focus}
              </button>
              {document.fullscreenEnabled && (
                <button
                  type="button"
                  className="button"
                  onClick={() => {
                    toggleFullscreen()
                    close()
                  }}
                >
                  {t.fullscreen}
                </button>
              )}
            </>
          )}
          <Switch label={t.gears} checked={gears} onChange={(v) => set({ gears: v })} />
          <Switch label={t.ghost} checked={ghost} onChange={(v) => set({ ghost: v })} />
          <Switch label={t.grid} checked={grid} onChange={(v) => set({ grid: v })} />
          <Switch
            label={t.dark}
            checked={theme === 'dark'}
            onChange={(v) => setTheme(v ? 'dark' : 'light')}
          />
          <Segmented
            label={t.language}
            value={lang}
            onChange={setLang}
            options={[
              { value: 'en', label: 'English' },
              { value: 'ja', label: '日本語' },
            ]}
          />
        </>
      )}
    </Menu>
  )
}

function TopBar({ phone, onFit }: { phone: boolean; onFit: () => void }) {
  const t = useText()
  const canUndo = useStore((s) => s.past.length > 0 || (s.inking && s.mode !== 'gesture'))
  const canRedo = useStore((s) => s.future.length > 0)
  return (
    <header className="top">
      <h1>
        <Logo />
        <span className={phone ? 'sr-only' : ''}>Orbit Studio</span>
      </h1>
      <div className="row">
        {!phone && <IconButton icon="new" label={t.new} onClick={newArt} />}
        <IconButton icon="undo" label={t.undo} disabled={!canUndo} onClick={undo} />
        <IconButton icon="redo" label={t.redo} disabled={!canRedo} onClick={redo} />
      </div>
      {!phone && <ModeSwitch />}
      <div className="row end">
        <ViewMenu phone={phone} onFit={onFit} />
        {!phone && <IconButton icon="focus" label={t.focus} onClick={() => setFocus(true)} />}
        {!phone && document.fullscreenEnabled && (
          <IconButton icon="fullscreen" label={t.fullscreen} onClick={toggleFullscreen} />
        )}
        <ExportMenu phone={phone} />
      </div>
    </header>
  )
}

function Tools({ phone }: { phone: boolean }) {
  const t = useText()
  const tool = useStore((s) => s.tool)
  const panel = useStore((s) => s.panel)
  return (
    <nav className="tools" aria-label={t.tools}>
      {TOOLS.map((id) => (
        <IconButton
          key={id}
          icon={id}
          text
          label={t[id]}
          pressed={id === tool}
          // On a phone, tapping the open tool again puts its sheet away.
          onClick={() => (id === tool && (panel || phone) ? set({ panel: !panel }) : setTool(id))}
        />
      ))}
    </nav>
  )
}

function ProgressBar() {
  const t = useText()
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const show = (p: number) => {
      const el = ref.current
      if (!el) return
      el.value = String(p)
      el.style.setProperty('--p', `${p * 100}%`)
      el.setAttribute('aria-valuetext', `${Math.round(p * 100)}%`)
    }
    show(live.progress)
    return onProgress(show)
  }, [])
  // Finishing by scrubbing waits for release, so the bar can still be pulled back.
  const settle = () => live.progress >= 1 && keepInk()
  return (
    <input
      ref={ref}
      className="progress"
      type="range"
      min={0}
      max={1}
      step={0.001}
      defaultValue={0}
      aria-label={t.progress}
      onInput={(e) => {
        live.spin = 0
        live.replay = null
        // The timeline moves real ink, which gesture mode does not show.
        const { mode } = get()
        set({ playing: false, hint: false, mode: mode === 'gesture' ? 'auto' : mode })
        setProgress(Number(e.currentTarget.value))
      }}
      onPointerUp={settle}
      onKeyUp={settle}
    />
  )
}

function DragMap({ axis }: { axis: 'dragX' | 'dragY' }) {
  const t = useText()
  const value = useStore((s) => s[axis])
  const curve = useStore((s) => s.art.curve)
  return (
    <label className="drag-map" title={t[axis]}>
      <Icon name={axis === 'dragX' ? 'sideways' : 'upright'} />
      <select
        aria-label={t[axis]}
        value={value ?? ''}
        onChange={(e) => set({ [axis]: (e.target.value || null) as Param | null })}
      >
        <option value="">{t.none}</option>
        {PARAMS.map((p) => (
          <option key={p} value={p}>
            {t[p]}
          </option>
        ))}
      </select>
      <output>{value && showParam(curve, value)}</output>
    </label>
  )
}

function PlayButton() {
  const t = useText()
  const playing = useStore((s) => s.playing)
  const toDraw = useToDraw()
  return (
    <IconButton
      icon={playing ? 'pause' : 'play'}
      label={playing ? t.pause : t.play}
      className="play"
      onClick={() => {
        toDraw()
        togglePlay()
      }}
    />
  )
}

/** Dock controls work from any tool, by going back to drawing first. */
const useToDraw = () => {
  const drawing = useStore((s) => s.tool === 'draw' || s.tool === 'presets')
  return () => {
    if (!drawing) setTool('draw')
  }
}

function Dock({ phone, slim }: { phone: boolean; slim: boolean }) {
  const t = useText()
  const { mode, playing, inking, speed, reverse, loop, snap, tool } = useStore((s) => s)
  const toDraw = useToDraw()
  const drawing = tool === 'draw' || tool === 'presets'
  const switcher = phone && !slim && <ModeSwitch />
  if (mode === 'gesture') {
    return (
      <>
        <div className="dock gesture">
          <DragMap axis="dragX" />
          <DragMap axis="dragY" />
          <IconButton
            icon="check"
            text={!phone}
            label={t.add}
            className="primary"
            onClick={() => {
              toDraw()
              finish()
            }}
          />
        </div>
        {switcher}
      </>
    )
  }
  const auto = mode === 'auto'
  return (
    <>
      <div className="dock" data-auto={auto}>
        {!phone && (
          <IconButton
            icon="hand"
            label={t.hand}
            pressed={drawing && !auto}
            onClick={() => setMode('hand')}
          />
        )}
        <IconButton
          icon="restart"
          label={t.restart}
          onClick={() => {
            toDraw()
            restart()
          }}
        />
        {auto && (
          <IconButton
            icon="reverse"
            label={t.reverse}
            pressed={reverse}
            onClick={() => set({ reverse: !reverse })}
          />
        )}
        <PlayButton />
        {auto && (
          <IconButton
            icon="loop"
            label={t.loop}
            pressed={loop}
            onClick={() => set({ loop: !loop })}
          />
        )}
        <ProgressBar />
        {!phone && auto && (
          <label className="speed" title={t.speed}>
            <input
              type="range"
              min={0.25}
              max={4}
              step={0.25}
              value={speed}
              aria-label={t.speed}
              style={fill(speed, 0.25, 4)}
              onChange={(e) => set({ speed: Number(e.target.value) })}
            />
            <output>{speed}×</output>
          </label>
        )}
        {!auto && (
          <IconButton
            icon="magnet"
            label={t.snap}
            pressed={snap}
            onClick={() => set({ snap: !snap })}
          />
        )}
        <IconButton
          icon="finish"
          label={t.finish}
          onClick={() => {
            toDraw()
            finish()
          }}
        />
        <IconButton icon="check" label={t.keep} disabled={!inking || playing} onClick={keepInk} />
      </div>
      {switcher}
    </>
  )
}

function FocusDock() {
  const t = useText()
  return (
    <div className="bottom focus-dock">
      <div className="dock">
        <PlayButton />
        <ProgressBar />
        <IconButton icon="close" label={t.unfocus} onClick={() => setFocus(false)} />
      </div>
    </div>
  )
}

function Sheet() {
  const t = useText()
  const [tall, setTall] = useState(false)
  const from = useRef<{ y: number; moved: boolean } | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const shift = (y: number) => ref.current?.style.setProperty('--drag', `${y}px`)
  const release = (e: ReactPointer) => {
    const start = from.current
    from.current = null
    shift(0)
    if (!start) return
    const by = e.clientY - start.y
    if (by > 50) {
      if (tall) setTall(false)
      else set({ panel: false })
    } else if (by < -30) setTall(true)
  }
  return (
    <section className="sheet" data-tall={tall} ref={ref}>
      <button
        type="button"
        className="grip"
        aria-label={t.sheet}
        aria-expanded={tall}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          from.current = { y: e.clientY, moved: false }
        }}
        onPointerMove={(e) => {
          if (from.current) shift(Math.max(0, e.clientY - from.current.y))
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') setTall(!tall)
          if (e.key === 'Escape') set({ panel: false })
        }}
      />
      <div className="sheet-body">
        <Panel />
      </div>
    </section>
  )
}

function Notice() {
  const t = useText()
  const notice = useStore((s) => s.notice)
  const hint = useStore(
    (s) => s.hint && !s.playing && (s.mode === 'gesture' ? 'gestureHint' : 'hint'),
  )
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => set({ notice: null }), 7000)
    return () => clearTimeout(timer)
  }, [notice])
  return (
    <div className="notice" role="status">
      {notice ? (
        <p>
          {t[notice]}
          {notice === 'cleared' && (
            <button type="button" onClick={undo}>
              {t.undo}
            </button>
          )}
        </p>
      ) : (
        hint && <p>{t[hint]}</p>
      )}
    </div>
  )
}

export function App() {
  const t = useText()
  const phone = !useWide()
  const tool = useStore((s) => s.tool)
  const panel = useStore((s) => s.panel)
  const lang = useStore((s) => s.lang)
  const canvas = useRef<HTMLCanvasElement>(null)
  const bottom = useRef<HTMLDivElement>(null)
  const stage = useRef<Stage | null>(null)
  const focus = useStore((s) => s.focus)
  const drawing = tool === 'draw' || tool === 'presets'

  useEffect(() => {
    stage.current = createStage(canvas.current!)
    return () => stage.current?.dispose()
  }, [])

  // Keep the art centred in whatever space the panels leave free.
  useEffect(() => {
    if (focus) {
      stage.current?.setInsets({ top: 12, left: 12, right: 12, bottom: 76 })
      return
    }
    if (!phone) {
      stage.current?.setInsets({ top: 60, left: 92, right: panel ? 312 : 16, bottom: 84 })
      return
    }
    const el = bottom.current!
    const watch = new ResizeObserver(() =>
      stage.current?.setInsets({ top: 56, left: 0, right: 0, bottom: el.offsetHeight }),
    )
    watch.observe(el)
    return () => watch.disconnect()
  }, [phone, panel, focus])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      const key = e.key.toLowerCase()
      if (e.ctrlKey || e.metaKey) {
        if (key === 'z') (e.shiftKey ? redo : undo)()
        else if (key === 'y') redo()
        else return
        e.preventDefault()
        return
      }
      // Letters typed in a list pick an option there.
      if (e.altKey || el.closest('select')) return
      const next = KEYS[key]
      if (next) return get().focus ? undefined : setTool(next)
      if (key === 'f') return setFocus(!get().focus)
      if (key === 'escape' && get().focus) return setFocus(false)
      if (key === '+' || key === '=') return stage.current?.zoomBy(1.25)
      if (key === '-') return stage.current?.zoomBy(0.8)
      if (key === '0') return stage.current?.fit()
      // The rest would fight with the control that has focus.
      if (el.closest('button, input, label')) return
      const s = get()
      const drawingNow = s.tool === 'draw' || s.tool === 'presets'
      if (key === ' ') {
        if (!drawingNow) setTool('draw')
        togglePlay()
      } else if (drawingNow && (key === 'arrowright' || key === 'arrowleft')) {
        stage.current?.turn((key === 'arrowright' ? 1 : -1) * (e.shiftKey ? 30 : 6))
      } else if (s.selected && (key === 'delete' || key === 'backspace')) {
        removeLayer(s.selected)
      } else if (s.selected && key.startsWith('arrow')) {
        const l = s.art.layers.find((x) => x.id === s.selected)
        const by = e.shiftKey ? 20 : 4
        if (l) {
          const dx = key === 'arrowright' ? by : key === 'arrowleft' ? -by : 0
          const dy = key === 'arrowdown' ? by : key === 'arrowup' ? -by : 0
          editLayer(l.id, { x: l.x + dx, y: l.y + dy }, 'nudge')
        }
      } else return
      e.preventDefault()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  const fit = () => stage.current?.fit()
  return (
    <div className="studio" lang={lang} data-phone={phone}>
      <canvas
        ref={canvas}
        className="canvas"
        data-tool={drawing ? 'draw' : 'select'}
        tabIndex={0}
        role="application"
        aria-label={drawing ? t.canvas : t.canvasSelect}
      />
      {!focus && <TopBar phone={phone} onFit={fit} />}
      {focus ? (
        <FocusDock />
      ) : phone ? (
        <div className="bottom" ref={bottom}>
          <Notice />
          <Dock phone slim={panel} />
          {panel && <Sheet />}
          <Tools phone />
        </div>
      ) : (
        <>
          <Tools phone={false} />
          {panel && (
            <aside className="panel">
              <Panel />
            </aside>
          )}
          <div className="bottom">
            <Notice />
            <Dock phone={false} slim={false} />
          </div>
          <div className="zoom">
            <IconButton icon="minus" label={t.zoomOut} onClick={() => stage.current?.zoomBy(0.8)} />
            <IconButton icon="fit" label={t.fit} onClick={fit} />
            <IconButton icon="plus" label={t.zoomIn} onClick={() => stage.current?.zoomBy(1.25)} />
          </div>
        </>
      )}
    </div>
  )
}
