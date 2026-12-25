import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import type { Curve } from './curve'
import { useText, type Dict } from './i18n'
import { Icon, type IconName } from './icons'
import type { Style } from './model'
import { drawSample, drawThumb } from './paint'

export const pct = (v: number) => `${Math.round(v * 100)}%`
export const deg = (v: number) => `${v}°`

export function IconButton(props: {
  icon: IconName
  label: string
  onClick: () => void
  pressed?: boolean
  disabled?: boolean
  text?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      className={`icon-button ${props.className ?? ''}`}
      data-icon={props.icon}
      aria-label={props.text ? undefined : props.label}
      data-tip={props.text ? undefined : props.label}
      aria-pressed={props.pressed}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      <Icon name={props.icon} />
      {props.text && <span>{props.label}</span>}
    </button>
  )
}

/** A value once it stops changing. Little pictures use it, so a moving slider never waits for them. */
export function useSettled<T>(value: T): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), 120)
    return () => clearTimeout(timer)
  }, [value])
  return settled
}

export const fill = (value: number, min: number, max: number) =>
  ({ '--p': `${((value - min) / (max - min || 1)) * 100}%` }) as CSSProperties

export function Slider(props: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  shown?: string
  /** A track that pictures the setting. */
  look?: 'wedge' | 'fade'
  /** One plain sentence, tucked behind a question mark. */
  help?: string
  onChange: (v: number) => void
}) {
  const id = useId()
  const t = useText()
  const [asked, setAsked] = useState(false)
  const { label, value, min, max, step = 1, shown = String(value), onChange } = props
  return (
    <div className="slider" data-look={props.look}>
      <span>
        <label htmlFor={id}>{label}</label>
        {props.help && (
          <button
            type="button"
            className="ask"
            aria-label={t.about(label)}
            aria-expanded={asked}
            onClick={() => setAsked(!asked)}
          >
            ?
          </button>
        )}
      </span>
      <output htmlFor={id}>{shown}</output>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={shown}
        style={fill(value, min, max)}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      {asked && <p className="help">{props.help}</p>}
    </div>
  )
}

/** A row of small pictures of the same curve, from less to more of one setting. */
export function Pictures(props: {
  label: string
  value: number
  shown?: string
  style: Style
  options: { value: number; label: string; curve: Curve }[]
  onChange: (v: number) => void
}) {
  return (
    <div className="pictures" role="group" aria-label={props.label}>
      <span>{props.label}</span>
      <output>{props.shown}</output>
      {props.options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-label={o.label}
          aria-pressed={Math.abs(o.value - props.value) < 0.005}
          onClick={() => props.onChange(o.value)}
        >
          <Thumb curve={o.curve} style={props.style} />
        </button>
      ))}
    </div>
  )
}

/** Turn it like a knob. Shows its picture inside the ring. */
export function Dial(props: {
  label: string
  value: number
  onChange: (v: number) => void
  children: ReactNode
}) {
  const { value, onChange } = props
  const wrap = (v: number) => Math.round(v - 360 * Math.round(v / 360))
  const grab = useRef<number | null>(null)
  const angle = (e: ReactPointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - box.left - box.width / 2
    const y = e.clientY - box.top - box.height / 2
    return (Math.atan2(y, x) * 180) / Math.PI
  }
  return (
    <div
      className="dial"
      role="slider"
      tabIndex={0}
      aria-label={props.label}
      aria-valuemin={-180}
      aria-valuemax={180}
      aria-valuenow={value}
      aria-valuetext={`${value}°`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        grab.current = value - angle(e)
      }}
      onPointerMove={(e) => {
        if (grab.current !== null) onChange(wrap(angle(e) + grab.current))
      }}
      onPointerUp={() => (grab.current = null)}
      onPointerCancel={() => (grab.current = null)}
      onKeyDown={(e) => {
        const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]
        if (!by) return
        e.preventDefault()
        e.stopPropagation()
        onChange(wrap(value + by * (e.shiftKey ? 15 : 1)))
      }}
    >
      {props.children}
      <i style={{ rotate: `${value}deg` }} />
      <output>{value}°</output>
    </div>
  )
}

/** Matches a picture to the pixels it covers on screen. Scaled canvases break thin lines into dots. */
const calm = matchMedia('(prefers-reduced-motion: reduce)')

function fit(canvas: HTMLCanvasElement) {
  const { width, height } = canvas.getBoundingClientRect()
  canvas.width = Math.round((width || 64) * devicePixelRatio)
  canvas.height = Math.round((height || 64) * devicePixelRatio)
}

export function Sample({ style, paper }: { style: Style; paper: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (!ref.current) return
    fit(ref.current)
    drawSample(ref.current, style)
  })
  return <canvas ref={ref} style={{ background: paper }} aria-hidden="true" />
}

export function Segmented<T extends string | number>(props: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  const name = useId()
  return (
    <fieldset className="segmented">
      <legend className="sr-only">{props.label}</legend>
      {props.options.map((o) => (
        <label key={o.value}>
          <input
            type="radio"
            className="sr-only"
            name={name}
            checked={o.value === props.value}
            onChange={() => props.onChange(o.value)}
          />
          <span>{o.label}</span>
        </label>
      ))}
    </fieldset>
  )
}

export function Switch(props: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="switch">
      <span>{props.label}</span>
      <input
        type="checkbox"
        role="switch"
        checked={props.checked}
        onChange={(e) => props.onChange(e.target.checked)}
      />
    </label>
  )
}

export function Swatches(props: {
  label: string
  colors: string[]
  value: string | null
  custom: string
  onChange: (hex: string) => void
}) {
  const value = props.value?.toUpperCase()
  const isCustom = !!value && !props.colors.includes(value)
  return (
    <div className="swatches" role="group" aria-label={props.label}>
      {props.colors.map((c) => (
        <button
          key={c}
          type="button"
          className="swatch"
          style={{ background: c }}
          aria-label={c}
          aria-pressed={c === value}
          onClick={() => props.onChange(c)}
        />
      ))}
      <label
        className="swatch custom"
        data-on={isCustom}
        data-tip={props.custom}
        style={isCustom ? { background: value } : undefined}
      >
        {!isCustom && <Icon name="plus" />}
        <input
          type="color"
          aria-label={props.custom}
          value={(value ?? '#888888').toLowerCase()}
          onChange={(e) => props.onChange(e.target.value.toUpperCase())}
        />
      </label>
    </div>
  )
}

export function Thumb(props: { curve: Curve; style: Style; extent?: number }) {
  const { curve, style, extent = 1 } = props
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    fit(canvas)
    drawThumb(canvas, curve, style, extent)
    // Under a mouse the picture draws itself, as the real curve would.
    const button = canvas.closest('button')
    let frame = 0
    const play = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || calm.matches) return
      cancelAnimationFrame(frame)
      const start = performance.now()
      const step = (now: number) => {
        const t = Math.min(1, Math.max(0.02, (now - start) / 900))
        drawThumb(canvas, curve, style, extent * t)
        if (t < 1) frame = requestAnimationFrame(step)
      }
      frame = requestAnimationFrame(step)
    }
    button?.addEventListener('pointerenter', play)
    return () => {
      cancelAnimationFrame(frame)
      button?.removeEventListener('pointerenter', play)
    }
  }, [curve, style, extent])
  return <canvas ref={ref} className="thumb" aria-hidden="true" />
}

export function Menu(props: {
  icon: IconName
  label: string
  text?: boolean
  className?: string
  children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      ref.current?.querySelector('button')?.focus()
    }
    addEventListener('pointerdown', outside)
    addEventListener('keydown', escape)
    return () => {
      removeEventListener('pointerdown', outside)
      removeEventListener('keydown', escape)
    }
  }, [open])
  return (
    <div className="menu" ref={ref}>
      <button
        type="button"
        className={`icon-button ${props.className ?? ''}`}
        aria-label={props.text ? undefined : props.label}
        data-tip={props.text ? undefined : props.label}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon name={props.icon} />
        {props.text && <span>{props.label}</span>}
      </button>
      {open && <div className="menu-body">{props.children(() => setOpen(false))}</div>}
    </div>
  )
}

/** Names of tabs are keys of the dictionary. */
type TabName = { [K in keyof Dict]: Dict[K] extends string ? K : never }[keyof Dict]

export function Tabs<T extends TabName>(props: {
  label: string
  tabs: readonly T[]
  children: (tab: T) => ReactNode
}) {
  const t = useText()
  const { tabs } = props
  const [tab, setTab] = useState<T>(tabs[0]!)
  return (
    <>
      <div
        className="tabs"
        role="tablist"
        aria-label={props.label}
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
            {t[id] as string}
          </button>
        ))}
      </div>
      <div className="stack" id="tab-body" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {props.children(tab)}
      </div>
    </>
  )
}

/** A window over the studio. The browser keeps focus inside it and gives it back afterwards. */
export function Dialog(props: {
  title: string
  className: string
  onClose: () => void
  children: ReactNode
}) {
  const t = useText()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el?.open) el?.showModal()
  }, [])
  const close = () => ref.current?.close()
  return (
    <dialog
      ref={ref}
      className={`window ${props.className}`}
      aria-label={props.title}
      onClose={(e) => e.target === e.currentTarget && props.onClose()}
      onPointerDown={(e) => e.target === e.currentTarget && close()}
    >
      <div className="window-body">
        <header>
          <h2>{props.title}</h2>
          <IconButton icon="close" label={t.close} onClick={close} />
        </header>
        <div className="window-content">{props.children}</div>
      </div>
    </dialog>
  )
}

/** Names of icon buttons, for the mouse and the keyboard. One element serves the whole app. */
export function Tips() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const tip = ref.current!
    if (!tip.showPopover) return
    let timer = 0
    let tabbed = false
    const hide = () => {
      clearTimeout(timer)
      if (tip.matches(':popover-open')) tip.hidePopover()
    }
    const show = (el: Element) => {
      hide()
      if (!el.isConnected) return
      tip.textContent = el.getAttribute('data-tip')
      tip.showPopover()
      const at = el.getBoundingClientRect()
      const { width, height } = tip.getBoundingClientRect()
      const below = at.bottom + 6 + height < innerHeight
      const left = Math.max(6, Math.min(innerWidth - width - 6, at.x + (at.width - width) / 2))
      tip.style.left = `${left}px`
      tip.style.top = `${below ? at.bottom + 6 : at.top - 6 - height}px`
    }
    const over = (e: PointerEvent) => {
      const el = (e.target as Element).closest?.('[data-tip]')
      if (e.pointerType !== 'mouse') return
      hide()
      if (el) timer = window.setTimeout(() => show(el), 450)
    }
    const focus = (e: FocusEvent) => {
      const el = e.target as Element
      // Only when the user walked there, not when a window opens and takes the focus.
      if (tabbed && el.matches('[data-tip]')) show(el)
    }
    const key = (e: KeyboardEvent) => {
      tabbed = e.key === 'Tab'
      if (e.key === 'Escape') hide()
    }
    const events = ['pointerdown', 'focusout', 'scroll', 'wheel'] as const
    addEventListener('pointerover', over)
    addEventListener('focusin', focus)
    addEventListener('keydown', key, true)
    events.forEach((name) => addEventListener(name, hide, { capture: true, passive: true }))
    return () => {
      hide()
      removeEventListener('pointerover', over)
      removeEventListener('focusin', focus)
      removeEventListener('keydown', key, true)
      events.forEach((name) => removeEventListener(name, hide, { capture: true }))
    }
  }, [])
  // The buttons carry the same words as labels, so screen readers do not need this copy.
  return <div ref={ref} popover="manual" className="tip" aria-hidden="true" />
}

/** Keeps something on the page a moment longer after it closes, so it can leave smoothly. */
export function useLeaving(open: boolean) {
  const [shown, setShown] = useState(open)
  if (open && !shown) setShown(true)
  useEffect(() => {
    if (open) return
    const timer = setTimeout(() => setShown(false), calm.matches ? 0 : 180)
    return () => clearTimeout(timer)
  }, [open])
  return { shown, leaving: shown && !open }
}
