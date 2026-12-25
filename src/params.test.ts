import { expect, it } from 'vitest'
import { blankArt } from './store'
import { parseArt } from './model'
import { nudgeParam, PARAMS } from './params'
import { PRESETS } from './presets'

it('keeps every gesture inside valid limits', () => {
  for (const { curve, style } of PRESETS) {
    for (const p of PARAMS) {
      for (const share of [-3, -0.4, 0.01, 0.37, 3]) {
        const next = { ...curve, ...nudgeParam(curve, p, share) }
        expect(parseArt(JSON.stringify(blankArt(next, style))), `${p} ${share}`).not.toBeNull()
      }
    }
  }
})
