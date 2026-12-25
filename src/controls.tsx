import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Curve } from './curve'
import { Icon, type IconName } from './icons'
import type { Style } from './model'
import { drawThumb } from './paint'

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
      aria-label={props.text ? undefined : props.label}
      title={props.text ? undefined : props.label}
      aria-pressed={props.pressed}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      <Icon name={props.icon} />
      {props.text && <span>{props.label}</span>}
    </button>
  )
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
  onChange: (v: number) => void
}) {
  const id = useId()
  const { label, value, min, max, step = 1, shown = String(value), onChange } = props
  return (
    <div className="slider">
      <label htmlFor={id}>{label}</label>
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
    </div>
  )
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
        title={props.custom}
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

export function Thumb({ curve, style, extent }: { curve: Curve; style: Style; extent?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (ref.current) drawThumb(ref.current, curve, style, extent)
  }, [curve, style, extent])
  return <canvas ref={ref} width={176} height={176} className="thumb" aria-hidden="true" />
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
        title={props.text ? undefined : props.label}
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
