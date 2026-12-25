# Orbit Studio

Turn a wheel inside a ring and draw geometric art in your browser. No maths needed.

**Live:** https://orbit-studio.career-bloom.workers.dev

![A brass wheel drawing a twelve-petal flower inside a toothed ring](docs/screenshot.png)

## What it does

- **By hand:** drag around the ring to roll the wheel, either way. Slide the pen along its slot, or pull the grip on the wheel's rim to change its size. Flick to keep it rolling.
- **Auto:** play, pause, reverse, loop, scrub, change speed or finish at once. The gears can hide while it plays.
- **Gesture:** drag to bend the shape, pinch to scale, twist two fingers to turn. You choose which setting each direction changes.
- A faint ghost shows the finished curve before you draw it. It is never exported.
- Layers, move/turn/scale, undo, 12 presets and Surprise me, focus mode.
- PNG up to 4096 px (paper optional) and SVG. Work is saved in your browser.
- English and Japanese, light and dark, phone and desktop.

## Keys

`V` select, `D` draw, `T` transform, `L` layers, `P` presets, `F` focus mode, `Space` play, `←` `→` turn the wheel (with the canvas focused), `+` `-` `0` zoom, `Ctrl+Z` undo, `Delete` remove the selected curve. Shift-drag or middle-drag pans.

## Run it

```bash
npm install
npm run dev
npm test
npm run deploy   # Cloudflare Workers static assets
```

## Built with

React, TypeScript, Vite and Canvas 2D, with no graphics library. Fonts: Familjen Grotesk and Zen Kaku Gothic New.
