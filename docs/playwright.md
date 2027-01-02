# From a Playwright trace.zip to an issue report

[Make a short Markdown report](https://rainhuang0220.github.io/cua-devtools/playwright/) · [Inspect a failed assertion](https://rainhuang0220.github.io/cua-devtools/#playwright) · [Synthetic sample ZIP](../examples/playwright.zip)

A trace can include input values, source files, selectors, DOM snapshots, screenshots and network activity. To show a failure without attaching that archive, make an independent summary. Keep the original private.

For a failing CI job, [generate the same short table in GitHub Actions](github-actions.md). The action reads the ZIP on the runner.

## Start with an existing trace

1. Drop one trusted Playwright `trace.zip` into the [report page](https://rainhuang0220.github.io/cua-devtools/playwright/). There is no account, API key or server-side processing.
2. Review the imported steps around the first failure. A returned call means Playwright returned without a recorded call error. A Playwright Test assertion has its own result. A later passing assertion may have checked something else entirely.
3. Switch to **Markdown**. Inspect the exact text before you copy or save it. Add the relevant test version, expected result and what you observed without including sensitive data.

The short report defaults to at most seven steps, retaining their positions in the **imported** sequence. It starts up to four steps before the first failure, shifting toward earlier steps at the end of a run. With no recorded failure it starts at the first step. **Include all steps** expands the range. Durations are opt-in. The preview table shows at most 100 rows. The Markdown tab contains the entire selection.

[![Sample report with a call, a passing assertion, and a failed assertion](playwright/preview.png)](https://rainhuang0220.github.io/cua-devtools/playwright/)

For the selected step as a PNG or the full timeline, open the same file in the [viewer](https://rainhuang0220.github.io/cua-devtools/#playwright). Choose **Issue report → Step image**. For DOM snapshots and network inspection, open the original archive in [Playwright Trace Viewer](https://playwright.dev/docs/trace-viewer).

## Try it offline

From this checkout, run the CLI with Node.js 20 or later.

```bash
node bin/cua-devtools.js report examples/playwright.zip
node bin/cua-devtools.js check examples/playwright.zip --json
```

The example contains two synthetic event streams. A type call and a mouse click return. Two assertions pass. A third fails. The report shows one failed, two verified and two unverified steps. The check command exits with code 1. The [fixture generator](../scripts/make-trace-sample.py) creates only the streams this example needs.

With a project-local installation you can also run

```bash
npx cua-devtools check trace.zip
npx cua-devtools report trace.zip > report.md
npx cua-devtools view trace.zip --no-open
```

The CLI reports all imported steps and includes rounded durations. `--strict` on `check` also fails on absent checks and warnings. The exit code describes these imported steps. Use your test runner for the actual suite result.

## Evidence and limits

| Record | Treatment |
| --- | --- |
| Browser actions | Recognized calls such as click, type, key, scroll and navigation become steps. Returns and errors are kept separately from assertions. Setup, console events and unrelated methods are omitted. |
| Input point | Used as a request in the local viewer. An input record cannot establish a DOM event recipient. Absolute points stay out of the Markdown. |
| Test runner `expect` | A runner result with a matching call ID becomes a separate assertion. An overlapping library expectation with the same ID is counted once. A missing result stays unverified. |
| Context tracing | A library expectation can show a call error. A normal library return provides no independent assertion verdict here. [Playwright distinguishes library and test runner tracing](https://playwright.dev/docs/api/class-tracing). |
| Test runner error | If no other imported step records failure, the reader adds a failure for a top-level runner error. The error text is omitted. |
| Retries | Repeated coordinates in a stream are a hint. Concurrent pages and multiple frames can be ambiguous. Results are ordered by recorded start time, without causal attribution. |

Supported inputs are a single test or context archive with root-level `.trace` streams, or a raw stream, using [schema 8](https://github.com/microsoft/playwright/blob/4222ebe7f99e30789ee65f29b14ac9f29f7ff9bd/packages/isomorphic/trace/versions/traceV8.ts), [9](https://github.com/microsoft/playwright/blob/4222ebe7f99e30789ee65f29b14ac9f29f7ff9bd/packages/isomorphic/trace/versions/traceV9.ts) or [10](https://github.com/microsoft/playwright/blob/4222ebe7f99e30789ee65f29b14ac9f29f7ff9bd/packages/isomorphic/trace/versions/traceV10.ts). These are internal Playwright formats. Verify a new version before relying on it.

The importer is limited to single-disk ZIP32 archives without an archive comment, with stored or deflated event streams. It does not open encrypted event streams, other archives inside the ZIP or folders containing multiple tests. Maximum input and combined event stream sizes are 64 MiB each. It reads at most 20,000 directory entries, 128 event streams, 100,000 events and 25,000 imported steps. A browser needs native raw DEFLATE support for compressed entries. The Node reader uses built-in zlib.

The importer reads the selected event streams into memory and rebuilds actions from known fields. It skips the other files, including screenshot and network resources. Data inside a `.trace` stream can still include private values. No archive member is written to disk. This summary cannot recover a private trace, guarantee anonymity or authenticate a recording. Use the [offline HTML](https://github.com/rainhuang0220/cua-devtools/releases/latest/download/cua-devtools.html) when needed. [Privacy details](../SECURITY.md)

## Reproduce the compatibility checks

[Browser test](../tests/native-browser.mjs) · [Events and archive tests](../tests/trace-events.test.js) · [Python check](../tests/test_python.py)

The browser test generates a failing test in a temporary project, reads its trace in Chromium, checks the summary and confirms that fixture strings stay out of the standalone replay. The Python test records a local form and a failing expectation. Local compatibility checks also used traces created with Python Playwright 1.56.0 and 1.62.0 (schema 8), 1.63.0 (schema 9), 1.64.0, 1.65.0 and 1.66.1 (schema 10).

If you control the agent and need a record of delivered clicks, [add a recorder and an explicit application check](format.md#playwright).
