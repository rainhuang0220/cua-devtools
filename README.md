# CUA DevTools

**The agent said “Email sent.” It clicked Save draft.**

Replay computer-use agents locally. See where a click landed, what changed on screen, and whether the app reached the state you expected.

**[Open the interactive replay](https://rainhuang0220.github.io/cua-devtools/)** · **[Test your own agent](https://rainhuang0220.github.io/cua-devtools/#check)** · [Measure drift](https://rainhuang0220.github.io/cua-devtools/#calibrate) · [Download the offline viewer](https://github.com/rainhuang0220/cua-devtools/releases/latest/download/cua-devtools.html) · [简体中文](README.zh-CN.md)

**Playwright test failed?** [Inspect the failed assertion at step 5](https://rainhuang0220.github.io/cua-devtools/#playwright) · [Summarize your trace.zip](https://rainhuang0220.github.io/cua-devtools/playwright/) · [Add to GitHub Actions](docs/github-actions.md)

[![A Playwright click lands 112 pixels left of Send. The tool returns OK, the state check fails, and a corrected run reaches Message sent.](assets/replay.gif)](https://rainhuang0220.github.io/cua-devtools/)

In the [scripted browser demo](examples/mail.mjs), step 6 returns `OK`. The browser delivered a click at `(856, 555)`, **112 CSS pixels left** of the Send button’s center. Select **Diff** to see the draft count increase. Select **Compare fixed run** to see the receipt appear. The mailbox is a local fixture. No message leaves your machine.

## See the failure in GitHub Actions

Keep traces on failure and add one step to an existing Playwright job. The workflow summary shows up to seven steps around the first failure. The action leaves the ZIP on the runner.

```yaml
- run: npx playwright test --trace retain-on-failure
- if: failure()
  uses: rainhuang0220/cua-devtools@v0.5.0
```

[Example summary and custom paths](docs/github-actions.md#example-summary) · [Privacy notes](SECURITY.md)

## Test your agent without an SDK

1. Open the [pointer and typing check](https://rainhuang0220.github.io/cua-devtools/#check) in the browser your agent controls.
2. Copy the instruction into your agent. It asks for three target clicks and one fixed test string.
3. Inspect individual offsets, missed attempts and the field match. **Save JSON** for a regression test or **Inspect trace** to review each attempt.

The page measures clicks it receives inside the grid, in CSS pixels. It cannot tell a human click from an agent click, observe clicks outside the grid or diagnose OS-level causes. Keyboard activations without coordinates count toward activation, never toward the distance median. The field is cleared when the test finishes. Only the match result goes into the trace.

If the click keeps missing, [measure eight points](https://rainhuang0220.github.io/cua-devtools/#calibrate). Five clicks estimate the pattern and three test it. Compare a simulated [fixed shift](https://rainhuang0220.github.io/cua-devtools/#shift) with [1.2× scaling](https://rainhuang0220.github.io/cua-devtools/#scale). [Read the diagnostics](docs/calibration.md)

**[Convert screenshot coordinates](https://rainhuang0220.github.io/cua-devtools/coordinates/)** on a resized image, padded frame, window crop or left-hand monitor. Select a point to see where the raw click would land and copy the mapping in Python or JavaScript. Your image stays in the tab. [Why the same Playwright target is at (480, 320) in one screenshot and (240, 160) in another](docs/screenshot-clicks.md).

## Open a run

Drop a Playwright `trace.zip`, JSON or JSONL file into the [viewer](https://rainhuang0220.github.io/cua-devtools/). No signup, model key or backend. To work fully offline, save the [standalone HTML](https://github.com/rainhuang0220/cua-devtools/releases/latest/download/cua-devtools.html) and open it locally.

| Input | What you can inspect | Try it |
| --- | --- | --- |
| [Playwright `trace.zip`](docs/playwright.md) | API calls, requested points, errors and test assertions. Screenshot and network files are skipped. | [Failed assertion](https://rainhuang0220.github.io/cua-devtools/#playwright) |
| Playwright recorder · [Python](python/README.md) and [JavaScript](src/playwright.js) | Target bounds, delivered click, explicit state checks and optional before/after frames | [Missed click](https://rainhuang0220.github.io/cua-devtools/#miss) |
| [OpenAI Responses](docs/import.md#openai-responses) | Computer actions, repeated requests and embedded screenshots at batch boundaries | [Repeated request](https://rainhuang0220.github.io/cua-devtools/#responses) |
| [Claude Messages](docs/import.md#claude-messages) | Computer tool calls, errors and screenshots matched by ID | [Tool error](https://rainhuang0220.github.io/cua-devtools/#messages) |
| Freefall for macOS · `~/Library/Application Support/Freefall/history.json` | Commands, reported outcomes, repeated coordinates and timing breakdowns | [Repeated click](https://rainhuang0220.github.io/cua-devtools/#freefall) |
| Freefall · `runs/*.jsonl` | Timing and completion events for each run | [Fixture](examples/freefall-run.jsonl) |
| DeskDive · history JSONL and schema 1 session events | Verified vs. approved, blocked actions, pauses and gaps | [Paused session](https://rainhuang0220.github.io/cua-devtools/#deskdive) |
| [Custom trace](docs/format.md) | JSON from your own agent loop, including optional per-step tokens and cost | [Minimal example](examples/minimal.json) |

Already have a Responses or Messages log? [Export the turns you already have](docs/import.md). No agent rerun is required. The examples use synthetic data. The viewer ignores remote image URLs and file IDs.

Freefall and DeskDive examples use records based on their public formats. Those logs omit screenshots. A requested point alone cannot establish where the click landed. A step without outcome evidence stays **unverified**.

## Ask your coding agent to debug a run

The optional [debug-computer-use skill](skills/debug-computer-use/SKILL.md) reads a local trace and returns a short summary. It separates the first failure from a later retry and leaves screenshots and typed text out of the answer. Try asking *“Inspect run.json. Show the first failed step and tell me what the last check actually proves. Don't repeat the action.”*

With the [Skills CLI](https://github.com/vercel-labs/skills) and Node.js 22.20+ you can add it to a project.

```bash
npx skills@1.12.2 add rainhuang0220/cua-devtools --skill debug-computer-use
```

Or run the reader directly from this checkout with Node.js 20+. No install or network access is needed for analysis.

```bash
node skills/debug-computer-use/scripts/inspect.mjs examples/minimal.json
```

The result shows `toolOk: true`, a click 112 px left of center and `checkPassed: false`. Your coding agent may send the summary and filename to its provider. [Privacy details](SECURITY.md)

## Try it from the terminal

With Node.js 20+ and Git, run the example and look for the failed assertion at step 5. The CLI has zero runtime dependencies.

```bash
git clone --depth 1 --branch v0.5.0 https://github.com/rainhuang0220/cua-devtools.git
node cua-devtools/bin/cua-devtools.js report cua-devtools/examples/playwright.zip
```

For repeated use, download [cua-devtools-0.5.0.tgz](https://github.com/rainhuang0220/cua-devtools/releases/download/v0.5.0/cua-devtools-0.5.0.tgz) next to your project's `package.json`. Keep the archive for future installs. This also works with [npm 12's default restrictions on Git dependencies](https://docs.npmjs.com/cli/v12/using-npm/config/#allow-git).

```bash
npm install --save-dev ./cua-devtools-0.5.0.tgz
npx cua-devtools doctor
npx cua-devtools calibrate
npx cua-devtools view run.json
npx cua-devtools check run.json --json
npx cua-devtools report trace.zip > issue.md
npx cua-devtools report run.json --link
```

`check` exits with `1` on a failed step, `2` on invalid input and `0` otherwise. Use `--strict` to fail on warnings or unverified steps as well. The result covers every step, even when a retry succeeds. Use `-` to read stdin.

## Record a run

### Python

[Install the Python wheel](python/README.md) in the environment where you run Playwright. Both sync and async pages are supported.

```python
from cua_devtools import Recorder

rec = Recorder(page)
rec.click("#send", at=(856, 555), label="Send",
          check=lambda: page.is_visible("#receipt"))
rec.save("run.trace.json")
```

[Runnable Python example](examples/python_mail.py) · [Async example](python/README.md#asynchronous-playwright)

### JavaScript

Pass your Playwright page, the intended target, and a check for an observable result. Supply `at` to record the point chosen by your agent. Omitting it clicks the current target center.

```js
import { record } from 'cua-devtools/playwright'

const rec = record(page, { title: 'Send a message', screenshots: true })

await rec.click({
  target: '#send',
  label: 'Send',
  at: [856, 555],
  check: {
    name: 'Sent receipt appeared',
    test: () => page.isVisible('#receipt')
  }
})

await rec.save('run.json')
```

Both recorders **execute** the supplied click. Use a test environment you control. For asynchronous apps, wait for the expected state inside the check with a bounded timeout. See [the complete runnable example](examples/mail.mjs) and [recorder limits](docs/format.md#playwright).

Reproduce all three recordings without connecting to an agent or email account.

```bash
git clone https://github.com/rainhuang0220/cua-devtools.git
cd cua-devtools
npm ci
npx playwright install chromium
npm run demo -- all
node bin/cua-devtools.js view miss.trace.json
```

## Share evidence

**Issue report** previews Markdown before copying or downloading it. It includes action types, statuses, step numbers, relative distances and durations. It omits arbitrary text, file paths, identifiers, absolute coordinates and screenshots. Review it before posting.

For one step, choose **Issue report → Step image → Save PNG** in the [web viewer](https://rainhuang0220.github.io/cua-devtools/). It redraws just the selected result and relative offsets, or run counts if there is no measured offset. [See an example](docs/step-report.png)

**Copy replay link** creates a [screen-free summary](https://rainhuang0220.github.io/cua-devtools/#report=r1.2.2.8.0.1n.0.0.1_8.2.8.0.8_8.2.8.0.3_8.2.8.0.4_k.2.8.0.1_2.1.7.5.8.-34.0.34_d.3.0.3k.-1) in the URL fragment. It also includes rounded horizontal and vertical offsets. Anyone with the link can read it. Preview before sharing. No server stores the report for you to revoke later. Long traces use Markdown.

Raw traces and HTML replays can contain private information. Screenshots are off by default. `view` writes a private local copy and prints its path. Remove it when finished. The viewer never sends your trace to a server. [Privacy and limits](SECURITY.md)

## Contribute

A small reproducible trace is particularly useful. [How to contribute](CONTRIBUTING.md) · [Trace format](docs/format.md) · [MIT license](LICENSE) · [Geist fonts](docs/OFL.txt)

Independent project. No access to closed desktop-agent internals is required or implied.
