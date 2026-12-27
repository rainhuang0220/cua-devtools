# Contributing

A good bug report starts with a small synthetic recording. Include the source version, platform, expected result, observed result and a reviewed structural report. Never attach raw personal logs, screenshots or credentials.

For an adapter, link to the source schema, add one minimal fixture and test both missing and contradictory evidence. Keep data local. Unknown outcomes must remain unverified.

```bash
npm ci
npx playwright install chromium
npm run check
```

Use Node.js 22 or newer for development. Set `CUA_BROWSER=chrome` to use a locally installed Google Chrome. `npm run build` bundles the viewer into `docs/index.html`, the mapping and report pages into `docs/coordinates/` and `docs/playwright/` and the standalone reader into `skills/debug-computer-use/scripts/inspect.mjs`. Edit `scripts/skill-inspect.mjs` or the shared code in `src/` to change the reader. Commit the corresponding build output after changes. Keep unrelated formatting out of patches.

For the Python recorder, install the local package and matching Playwright in a virtual environment. Run `python -I tests/test_python.py`. To verify the two optional SDK fixtures, run `uv run tests/sdk_roundtrip.py`. Neither test calls a model.

Run `python3 -I scripts/make-trace-sample.py` to rebuild the synthetic Playwright archive. A browser test also records and inspects a real failing Playwright test in a disposable project. The failure stays in that fixture.

The media script uses FFmpeg and an isolated demo page. `node scripts/film.mjs` rebuilds the GIF and MP4 from the shipped examples. It adds a pointer and adjusts playback time to show the controls.
