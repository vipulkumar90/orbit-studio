import { afterEach, expect, it, vi } from 'vitest'
import { PRESETS } from './presets'

afterEach(() => vi.unstubAllGlobals())

it('does not overwrite a state that was gone back to before a reload', async () => {
  const { curve, style } = PRESETS[0]!
  const layer = {
    ...{ id: 'l', curve, style, extent: 1, visible: true, pattern: null },
    ...{ x: 0, y: 0, rot: 0, scale: 1 },
  }
  const art = { paper: '#ECEAE4', clear: false, layers: [layer], curve, style }
  const saved: Record<string, string> = {
    'orbit-studio-art': JSON.stringify({ ...art, progress: 0, pending: false, at: 'a' }),
    'orbit-studio-history': JSON.stringify([
      { id: 'a', parent: null, art, pending: false, thumb: '' },
    ]),
  }
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => saved[k] ?? null,
    setItem: (k: string, v: string) => void (saved[k] = v),
  })
  vi.resetModules()
  const store = await import('./store')
  expect(store.get().at).toBe('a')
  store.editStyle({ width: 7 })
  store.finish()
  expect(store.get().history[0]!.art.layers[0]!.style.width).toBe(style.width)
  expect(store.get().history.length).toBeGreaterThan(1)
})
