# Bring a computer-use trace

`cua-devtools/v1` is a JSON object, or an array of independent runs. A minimal trace only needs its format and a non-empty steps array. [Complete click example](../examples/minimal.json)

```json
{
  "format": "cua-devtools/v1",
  "title": "Type a recipient",
  "steps": [
    {
      "action": "type",
      "ok": true,
      "check": { "name": "Recipient field matches", "pass": false }
    },
    { "action": "done" }
  ]
}
```

An input dispatch succeeded, but the recipient field failed its check. `check run.json` exits with `1`. The completion claim is unverified. Without a check or other evidence, a successful tool return alone leaves the action unverified.

## Fields

Use a single coordinate space throughout a run. For a browser viewport, use CSS pixels relative to the top left. If your model sees a resized frame, convert model coordinates to the event coordinate space before exporting. Keep the original scale and crop offset in your own adapter. Never substitute requested coordinates for observed ones. [Calculate a mapping for a crop, resize or second display](https://rainhuang0220.github.io/cua-devtools/coordinates/).

| Field | Meaning |
| --- | --- |
| `title` | Optional local label. Omitted from issue reports. |
| `screen` | Optional `{"width":1280,"height":720}` in the units used by every step. Start a new run after resizing. |
| `frames` | Optional dictionary of identifiers to embedded PNG, JPEG or WebP base64 data URLs. No network paths. |
| `steps[].action` | Required. Use `click`, `type`, `key`, `scroll`, `observe`, `wait`, `verify`, `done` or another [supported verb](../src/analyze.js). Use `action` for a custom operation. |
| `label`, `detail`, `hit`, `via` | Optional local strings. `hit` describes the observed recipient. |
| `target` | Expected rectangle `{x, y, width, height, name?}` immediately before dispatch. The upper and left edges are included, lower and right excluded. |
| `point` | Requested `[x, y]`. A request is not a receipt. |
| `landed` | Observed `[x, y]` in the same space. Only include it when independently measured. The displayed offset is measured from the target center. |
| `onTarget` | Whether the actual event path contained the intended element. Useful when an overlay covers the target. |
| `before`, `after` | Keys in the frame dictionary. After-frame markers use **pre-action** target geometry. Diff highlights pixels whose largest channel delta exceeds 24/255 at equal image dimensions. A pixel change never proves a semantic outcome. |
| `ok` | Boolean tool result, when known. |
| `check` | Explicit `{name, pass}`, with boolean `pass`. Check a state you can observe independently. |
| `checkError` | Set to `true` if a state check threw or returned an invalid result. The step fails. The application outcome remains unknown. Mutually exclusive with `check`. |
| `atMs`, `ms` | Optional nonnegative start offset and duration, in milliseconds. Replay uses a readable step cadence instead of real-time delays. |
| `tokens`, `costUsd` | Optional usage from your caller. No model prices are inferred. |
| `blocked`, `dryRun` | Policy or simulation evidence. These steps are warnings and cannot prove completion. |

`parse(text)` returns normalized traces. `analyze(trace)` returns per-step codes, counts and an initial focus. `safeSummary(trace)` and `markdown(trace)` produce structural reports. These functions are exported from `cua-devtools`.

A failed check, failed action, outside click or wrong receiving element marks the step failed. A repeated point is only a heuristic. It looks back up to five steps past waits, observations and completion labels in the same run. A verified outcome or gap stops the search. A verified final step does not erase earlier failures. `done` is a reported completion. With no direct check it uses the most recent action as a clue and never turns into independent proof of an entire task.

## Playwright

For an existing `trace.zip`, [import calls and assertions without the recorder](playwright.md). The API below adds event receipts and user-defined outcome checks while a run is executing.

[Python recorder](../python/README.md) · [Python example](../examples/python_mail.py)

The JavaScript API below uses separate action and check functions.

`record(page, options)` accepts `title`, `screenshots` (default `false`) and a locator and screenshot timeout in milliseconds (default `3000`). Await one operation at a time.

```js
import { record } from 'cua-devtools/playwright'

const rec = record(page)
const query = 'release notes'
await rec.step(
  { action: 'type', label: 'Search' },
  () => page.keyboard.type(query),
  { name: 'Search field matches', test: async () => await page.inputValue('#search') === query }
)
await rec.save('search.trace.json')
```

Use an already focused field in a test browser. The callback executes once. Its returned value goes to the test function. Return a boolean. Exceptions propagate. A thrown action records `ok: false`. A check that throws or returns a non-boolean preserves `ok: true` and records `checkError: true`. Either fails the step. Error messages stay out of the trace. `rec.done()` appends a reported completion. `rec.trace()` returns a snapshot. `rec.result()` analyzes it. `save` never overwrites.

`rec.click({target, label, at, check})` accepts a selector or locator. `at` may be a point or a function from the bounding box to a point. A temporary capture listener records the first trusted click in the main document, including its event coordinates and whether the intended element was in its path. The recorder uses a tag name or an explicitly provided `data-cua-label`. No arbitrary element text is read. Playwright dispatches a real mouse action. Use a disposable environment. A trusted browser event does not prove OS-level placement or identify the sender. Avoid concurrent input. Navigation, cross-frame targets, pointer capture or page event handlers can prevent attribution. Missing evidence remains absent. Do not use this as a security boundary.

## Source adapters

Adapters project selected fields into a common display. They do not drive native apps, query closed clients, read log folders automatically, or execute imported commands.

- OpenAI Responses and Claude Messages support chronological computer-use items. See the [transcript import guide](import.md) for field mapping, export snippets and limitations.
- Freefall for macOS writes an array of [task records](https://github.com/walidboulanouar/freefall/blob/9c899c04a16f013cac4e5ec325580dcf4c4253e4/app/Sources/FreefallApp/AppState.swift). `check` there is a timing measurement. [JSONL runs](https://github.com/walidboulanouar/freefall/blob/9c899c04a16f013cac4e5ec325580dcf4c4253e4/src/freefall/telemetry.py) use `timing` and `run_done`. The “total” clock ends at dispatch. Freefall records neither browser click receipts nor image bytes here.
- DeskDive [history version 1](https://github.com/lymvista/DeskDive/blob/f7c2e6cc49211d472f492168fc7ca2c31bbfd869/src/telemetry/history.rs) uses normalized point descriptors. Approval is separate from verification. [Session event schema 1](https://github.com/lymvista/DeskDive/blob/f7c2e6cc49211d472f492168fc7ca2c31bbfd869/docs/session-events.md) is optional. With collection already enabled, use `deskdive events --jsonl --after 0 > events.jsonl`. This is a snapshot of a bounded log. Events stay in stream order and are grouped by instance and session. Dispatch and verification are displayed as distinct events. Inspect proposal references before attributing a verification. A gap indicates lost events.

Examples are synthetic schema fixtures. Check the version and shape before relying on a newer upstream build. See [security limits](../SECURITY.md).
