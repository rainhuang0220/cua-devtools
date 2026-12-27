// Diagnose a screenshot → mouse mismatch without a model or a live service.
// Run from a checkout with Playwright installed. The page never leaves about:blank.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { record } from '../src/playwright.js'
import { project } from '../web/coordinates/math.js'

const viewport = { width: 960, height: 600 }
const crop = { x: 80, y: 48, width: 480, height: 320 }
const html = `<!doctype html>
<style>
  body { margin:0; color:#232736; font:17px system-ui }
  button { position:absolute; width:40px; height:40px; border:0; padding:0 }
  p { position:absolute; top:24px; left:36px; margin:0 }
  b { position:absolute; left:275px; top:148px }
  b + b { left:515px; top:308px }
  #target { left:220px; top:140px; background:#008055 }
  #other  { left:460px; top:300px; background:#ff8250 }
</style>
<button id="target" data-cua-label="target" aria-label="target"></button>
<button id="other" data-cua-label="other" aria-label="other"></button>
<p>Target clicks · <output>0</output></p>
<b>Target</b><b>Other button</b>
<script>
  const out = document.querySelector('output')
  document.querySelector('#target').onclick = () => { out.value = String(Number(out.value) + 1) }
</script>`

// Find the green square in the same raster a vision model would receive.
// The detector cannot read the target element, CSS layout or devicePixelRatio.
async function detect(reader, png, mode) {
  return reader.evaluate(async ({ data, mode }) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + data
    await image.decode()
    const canvas = document.createElement('canvas')
    const bars = mode === 'letterbox' ? 144 : 0
    const iw = canvas.width = mode === 'resized' ? 720 : bars ? 768 : image.naturalWidth
    const ih = canvas.height = mode === 'resized' ? 450 : bars ? 768 : image.naturalHeight
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image, 0, bars, iw, ih - 2 * bars)
    const pixels = ctx.getImageData(0, 0, iw, ih).data
    let x0 = iw, y0 = ih, x1 = -1, y1 = -1
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] > 12 || Math.abs(pixels[i + 1] - 128) > 12 ||
          Math.abs(pixels[i + 2] - 85) > 12 || pixels[i + 3] !== 255) continue
      const col = (i / 4) % iw, row = Math.floor(i / 4 / iw)
      x0 = Math.min(x0, col)
      x1 = Math.max(x1, col)
      y0 = Math.min(y0, row)
      y1 = Math.max(y1, row)
    }
    if (x1 < 0) throw new Error('No target in this screenshot')
    return { iw, ih, x: (x0 + x1 + 1) / 2, y: (y0 + y1 + 1) / 2, t: bars, b: bars, l: 0, r: 0 }
  }, { data: png.toString('base64'), mode })
}

async function click(page, recorder, point, label) {
  const count = async () => Number(await page.locator('output').textContent())
  const before = await count()
  await recorder.click({
    target: '#target', label, at: point,
    check: { name: 'Counter advanced once', test: async () => (await count()) === before + 1 }
  })
  const step = recorder.trace().steps.at(-1)
  assert.ok(step.ok)
  assert.ok(step.landed)
  assert.equal(step.onTarget, step.check.pass)
  return step
}

const args = process.argv.slice(2)
if (args.length && (args.length !== 1 || args[0] !== '--save'))
  throw new Error('Usage: node tests/pixel-roundtrip.mjs [--save]')
const browser = await chromium.launch({ channel: process.env.CUA_BROWSER || undefined })
const results = []
try {
  const reader = await browser.newPage({ offline: true })
  for (const dpr of [1, 1.25, 1.5, 2, 3]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: dpr, offline: true })
    await page.setContent(html)
    const device = await page.screenshot({ scale: 'device' })
    const shots = {
      device,
      css: await page.screenshot({ scale: 'css' }),
      resized: device,
      crop: await page.screenshot({ scale: 'css', clip: crop }),
      letterbox: device
    }
    for (const [mode, png] of Object.entries(shots)) {
      const image = await detect(reader, png, mode)
      const area = mode === 'crop' ? crop : { ...viewport, x: 0, y: 0 }
      const { point } = project({
        ...image, ox: area.x, oy: area.y, ow: area.width, oh: area.height
      })
      const demo = dpr === 2 && mode === 'device'
      const recorder = record(page, {
        title: 'Image pixels and CSS pixels', screenshots: demo && args.includes('--save')
      })
      const raw = await click(page, recorder, [image.x, image.y], 'Raw point')
      const mapped = await click(page, recorder, point, 'Mapped point')
      assert.equal(raw.onTarget, mode === 'css' || (mode === 'device' && dpr === 1))
      if (demo) assert.equal(raw.hit, 'other')
      assert.ok(mapped.check.pass, `DPR ${dpr}, ${mode}`)
      assert.ok(Math.hypot(mapped.landed[0] - 240, mapped.landed[1] - 160) <= 1.5)
      if (demo && args.includes('--save')) await recorder.save('pixels.trace.json')
      results.push({
        dpr, mode, image: image.iw + '×' + image.ih, detected: [image.x, image.y].join(','),
        rawHit: raw.hit, mappedClick: mapped.landed.join(','), mappedHit: mapped.hit
      })
    }
    await page.close()
  }
  console.table(results)
  console.log('PASS screenshot → mouse · 25 local cases · 50 clicks with event and state checks')
} finally {
  await browser.close()
}
