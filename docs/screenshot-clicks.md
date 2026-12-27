# Why a Playwright click lands on the wrong button at 2×

[简体中文](screenshot-clicks.zh-CN.md) · [Try the coordinate calculator](https://rainhuang0220.github.io/cua-devtools/coordinates/#retina) · [Run the experiment](../tests/pixel-roundtrip.mjs)

A 960 × 600 browser viewport contains two buttons. The green target sits at (240, 160). A second button sits at (480, 320). At device scale factor 2, the target appears at **(480, 320) in a 1920 × 1200 screenshot**. Give that location directly to the mouse and it clicks the second button. The call returns successfully. The target's counter stays at zero.

Playwright [mouse coordinates](https://playwright.dev/docs/api/class-mouse) use CSS pixels in the main frame's viewport. A [page screenshot](https://playwright.dev/docs/api/class-page#page-screenshot) defaults to device pixels. Pick the simplest path that fits your driver.

## If you control the screenshot

Capture the viewport at CSS scale and keep that image at its original size through detection.

```js
const png = await page.screenshot({ scale: 'css' })
// Find the target in this exact PNG. The test fixture returns [240, 160].
```

Now a pixel in the image corresponds to one CSS pixel. Dividing by the device scale factor again would give (120, 80). If your driver already uses a locator, let Playwright handle the position.

## If the image was transformed

Record the dimensions **after** resizing or padding. Record the area of the viewport the image represents at capture time. Here are five captures of the same fixture on the same 2× browser context.

| Image seen by the detector | Size | Detected center | Correct click |
| --- | --- | --- | --- |
| Device pixels | 1920 × 1200 | (480, 320) | (240, 160) |
| CSS pixels | 960 × 600 | (240, 160) | (240, 160) |
| Resized viewport | 720 × 450 | (180, 120) | (240, 160) |
| CSS crop starting at (80, 48) | 480 × 320 | (160, 112) | (240, 160) |
| Viewport with 144 px bars above and below | 768 × 768 | (192, 272) | (240, 160) |

For a full, unpadded viewport the conversion is short. The sample computes a point without sending input.

```js
const viewport = { width: 960, height: 600 }
const image = { width: 720, height: 450 }
const [x, y] = [180, 120]
const point = [x * viewport.width / image.width, y * viewport.height / image.height]
// [240, 160]
```

For a [crop](https://rainhuang0220.github.io/cua-devtools/coordinates/#crop), map to the crop's CSS dimensions and add its viewport origin. For [letterboxing](https://rainhuang0220.github.io/cua-devtools/coordinates/#pad), reject points in the bars and subtract the padding before scaling. Keep each axis separate. [Inspect the checked implementation](../web/coordinates/math.js).

A full-page capture on a scrolling site needs a document-to-viewport conversion. If the page moves, resizes or reflows, capture it again. Confirm the resulting application state before deciding whether to retry a real action.

## Reproduce both clicks offline

From a checkout with Node.js 20+ and Playwright Chromium installed, run

```bash
node tests/pixel-roundtrip.mjs --save
node bin/cua-devtools.js view pixels.trace.json
```

For a fresh checkout, run `npm ci --ignore-scripts` and `npx playwright install chromium` first. The experiment uses local pages with networking disabled. It creates `pixels.trace.json` once and refuses to overwrite it. Omit `--save` to print results without writing a trace.

1. A detector in a separate page finds the green pixels in each PNG, without access to the test page's layout.
2. The test sends a raw image point and a converted point. The recorder captures the element that actually received each click. The target counter provides an independent state check.
3. In the saved 2× example, the first click misses the target center by about 288 CSS pixels. The second lands on the target and advances the counter. Both tool calls succeed.

The test runs all five image paths at device scale factors 1, 1.25, 1.5, 2 and 3. All 25 converted clicks pass the counter check in this fixture. This deterministic test covers geometry in Chromium. It does not measure model accuracy or diagnose a physical monitor.

[Measure eight clicks from your own agent](https://rainhuang0220.github.io/cua-devtools/#calibrate) · [Back to CUA DevTools](../README.md)
