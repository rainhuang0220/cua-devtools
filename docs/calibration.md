# Why did my computer-use agent click in the wrong place?

[Measure eight clicks](https://rainhuang0220.github.io/cua-devtools/#calibrate) · [Preview a shift](https://rainhuang0220.github.io/cua-devtools/#shift) · [Preview a scale error](https://rainhuang0220.github.io/cua-devtools/#scale)

Use the browser and display your agent normally controls. Keep the size, scroll position and zoom fixed. Ask it to click the center of each orange crosshair once. Every click inside the grid advances the test, even a miss. If the number stays the same, stop. A click outside the grid is invisible to the page. You can also use a mouse to establish a baseline.

The two previews use simulated points. They cannot be exported as measurements.

## Read the pattern

| Result | Check next |
| --- | --- |
| Within 5 px | All eight browser events arrived within five CSS pixels of center. Check timing, focus, overlays and the state of the actual application. |
| Fixed offset | Inspect crop origin, window borders, tab bars and whether you added an offset twice. Positive X means right and positive Y means down. |
| Scale pattern | Compare captured image dimensions with the input coordinate space. Check browser zoom, image resizing and display scaling separately. |
| Inconsistent offsets | Repeat in a fixed window. Check for reflow, scrolling, delayed actions or ambiguous target selection. Do not apply a single correction to these readings. |

A pattern suggests what to inspect. It cannot establish the OS setting, identify the sender, measure events in other applications or diagnose a second monitor. A driver using a DOM locator can pass even when its screenshot-to-screen transform is wrong. Test the same path that produced the error.

## Inspect the numbers

The origin is the **top left of the test grid**, in CSS pixels. Let `p` be the crosshair center and `q` the click received by the page. Each axis uses `q = scale × p + offset`. The displayed offset belongs to this grid. Never paste it into a screen-wide driver without measuring the relationship between coordinate systems.

The first five observations estimate a translation and a separate linear fit on each axis. The last three check the predictions. They never enter the fit. The simpler model wins if it meets the tolerance. For a candidate to be shown, its largest residual on both sets must be at most 5 px and its overall RMS error must be at most 45% of the raw error. Scale has additional guards for slope, magnitude and improvement over a constant shift. Treat these as diagnostic thresholds. They do not quantify statistical confidence. [Algorithm](../src/calibration.js) · [Test cases](../tests/calibration.test.js)

On a sufficiently large grid the shift preview uses `(+87, -18)` CSS px. On smaller grids it limits the distance to stay inside. If independent measurements confirm that the screenshot covers a crop of a viewport, convert the requested location once at the boundary. For an uncropped 1280 × 720 image resized from a 1920 × 1080 viewport, image point `(320, 240)` corresponds to viewport point `(480, 360)`. Keep image size, viewport and any crop origin from the same observation.

[Open the coordinate mapper](https://rainhuang0220.github.io/cua-devtools/coordinates/) to try those values, inspect a screenshot in the browser and copy a checked conversion for Python or JavaScript. It works with independent axis scales, explicit image padding and negative origins.

## Recheck a saved run

Click **Save JSON**. From a project with CUA DevTools installed, run

```bash
npx cua-devtools calibrate calibration.trace.json
npx cua-devtools calibrate calibration.trace.json --json
```

The command accepts a single complete calibration. It exits 0 when all eight observations meet the tolerance, 1 for drift or an inconsistent pattern, and 2 for invalid input. It never modifies your driver or invokes an action. To open a new test locally, run `npx cua-devtools calibrate` without a file.

The JSON file includes the local grid size and click positions. Review it before sharing. The CLI summary contains only the pattern, counts and numeric diagnostics.

[Back to CUA DevTools](../README.md)
