#!/usr/bin/env node
import { readFile, writeFile, stat, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawn } from 'node:child_process'
import { diagnose, calibrationReport } from '../src/calibration.js'
import { reportLink } from '../src/share.js'
import { parseFileBytes } from '../src/node-input.js'
import { MAX_BYTES } from '../src/parse.js'
import { safeSummary, markdown } from '../src/analyze.js'

const viewer = fileURLToPath(new URL('../docs/index.html', import.meta.url))
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url)))
const help = 'CUA DevTools ' + pkg.version + '\n' + [
  '  cua-devtools                                Open the offline demo',
  '  cua-devtools doctor                         Open a local pointer and typing check',
  '  cua-devtools calibrate [file] [--json]      Measure eight clicks or inspect a calibration',
  '  cua-devtools [view] <file> [--out run.html] [--no-open]',
  '  cua-devtools check <file> [--strict] [--json]',
  '  cua-devtools report <file> [--link]         Print reviewed fields as Markdown or a URL',
  '',
  'Use - for stdin. Inputs include CUA, Playwright trace.zip, Freefall, DeskDive, OpenAI Responses and Claude Messages.',
  'An HTML replay can include screenshots and private text. Keep it private.',
  'Only report/check omit arbitrary text, frame data and absolute positions.',
  'Exit codes: 0 no failed steps, 1 failed step, 2 invalid input or usage.',
  '--strict also fails on warnings or unverified steps.',
  'https://github.com/rainhuang0220/cua-devtools'
].join('\n')

async function readInput(file) {
  let data
  if (file === '-') {
    const parts = []
    let size = 0
    for await (const chunk of process.stdin) {
      size += chunk.length
      if (size > MAX_BYTES) throw new Error('Trace limit is 64 MiB.')
      parts.push(chunk)
    }
    data = Buffer.concat(parts)
  } else {
    const info = await stat(file)
    if (!info.isFile()) throw new Error('Expected a regular file or - for stdin.')
    if (info.size > MAX_BYTES) throw new Error('Trace limit is 64 MiB.')
    data = await readFile(file)
  }
  if (data.length > MAX_BYTES) throw new Error('Trace limit is 64 MiB.')
  return parseFileBytes(data)
}

function launch(path, hash = '') {
  const url = pathToFileURL(path).href + hash
  const system = process.platform
  const executable = system === 'darwin' ? 'open' : system === 'win32' ? 'rundll32.exe' : 'xdg-open'
  const args = system === 'win32' ? ['url.dll,FileProtocolHandler', url] : [url]
  const child = spawn(executable, args, { stdio: 'ignore', detached: true })
  child.once('error', () => console.error('Open the HTML file in your browser.'))
  child.unref()
}

async function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) return console.log(help)
  if (argv.includes('--version') || argv.includes('-v')) return console.log(pkg.version)
  if (argv[0] === 'calibrate') {
    const args = argv.slice(1)
    if (!args.length || (args.length === 1 && args[0] === '--no-open')) {
      console.log(pathToFileURL(viewer).href + '#calibrate')
      if (!args.length) launch(viewer, '#calibrate')
      return
    }
    if (args.length > 2 || (args[1] && args[1] !== '--json') || args[0].startsWith('--'))
      throw new Error('Use calibrate [file] [--json].')
    const runs = await readInput(args[0])
    if (runs.length !== 1) throw new Error('Expected one calibration trace.')
    const summary = diagnose(runs[0])
    console.log(args[1] ? JSON.stringify(summary) : calibrationReport(summary))
    process.exitCode = summary.kind === 'aligned' && !summary.example ? 0 : 1
    return
  }
  if (argv[0] === 'doctor') {
    if (argv.length > 2 || (argv[1] && argv[1] !== '--no-open')) throw new Error('Use doctor [--no-open].')
    console.log(pathToFileURL(viewer).href + '#check')
    if (argv[1] !== '--no-open') launch(viewer, '#check')
    return
  }
  const op = ['view', 'report', 'check'].includes(argv[0]) ? argv.shift() : 'view'
  const args = []
  const flags = new Set()
  let out
  while (argv.length) {
    const tok = argv.shift()
    if (op === 'view' && tok === '--out') {
      out = argv.shift()
      if (!out || out.startsWith('-') || !/\.html?$/i.test(out)) throw new Error('--out requires an HTML filename.')
    } else if ((op === 'report' && tok === '--link') || (op === 'view' && tok === '--no-open') || (op === 'check' && ['--json', '--strict'].includes(tok))) flags.add(tok)
    else if (tok === '--') args.push(...argv.splice(0))
    else if (tok !== '-' && tok.startsWith('-')) throw new Error('Unknown option. See --help.')
    else args.push(tok)
  }
  if (args.length > 1 || (!args.length && op !== 'view')) throw new Error('Expected one trace. See --help.')
  const traces = args.length ? await readInput(args[0]) : null
  if (op === 'check') {
    const reports = traces.map(safeSummary)
    if (flags.has('--json')) console.log(JSON.stringify(reports))
    else {
      for (const [i, { counts: c, steps }] of reports.entries()) {
        console.log('Run ' + (i+1) + ' · ' + c.failed + ' failed · ' + c.verified + ' verified · ' +
          c.unverified + ' unverified · ' + c.warning + ' warnings · ' + c.info + ' informational')
        for (const row of steps) {
          if (row.codes.length) console.log('  #' + row.step + ' ' + row.action + ' · ' + row.codes.join(', ') +
            (row.fromCenterPx == null ? '' : ' · ' + row.fromCenterPx + ' px from center'))
        }
      }
    }
    process.exitCode = reports.some(({counts:c}) => c.failed || (flags.has('--strict') && (c.warning || c.unverified))) ? 1 : 0
    return
  }
  if (op === 'report') {
    if (flags.has('--link')) {
      const links = traces.map(t=>reportLink(t))
      if (links.includes(null)) throw new Error('Trace too large for a replay link. Use report without --link.')
      console.error('Anyone with the link can read these actions, results, relative offsets and timings. Review before sharing.')
      console.log(links.join('\n'))
      return
    }
    process.stdout.write(traces.map(t=>markdown(t)).join('\n---\n\n'))
    return
  }
  let path = viewer
  if (out || traces) {
    path = out ? resolve(out) : join(await mkdtemp(join(tmpdir(),'cua-devtools-')), 'replay.html')
    const template = await readFile(viewer,'utf8')
    const marker = '<script type="application/json" id="embedded">null</script>'
    if (!template.includes(marker)) throw new Error('Viewer template missing. Run npm run build.')
    // Keep JSON inert, including literal </script> and replacement-string tokens.
    const data = JSON.stringify(traces).replaceAll('<','\\u003c')
    if (Buffer.byteLength(data) > MAX_BYTES) throw new Error('Normalized replay exceeds 64 MiB.')
    const html = template.replace(marker, () => marker.replace('null', () => data))
    await writeFile(path, html, { mode: 0o600, flag: 'wx' })
    if (traces) console.error('Private replay saved. It can contain screen content. Delete it when finished.')
  }
  console.log(path)
  if (!flags.has('--no-open')) launch(path)
}

main(process.argv.slice(2)).catch(e => {
  const generic = { EEXIST: 'Output already exists. Choose a new path.', ENOENT: 'File not found.', EACCES: 'Permission denied.' }
  console.error('cua-devtools: ' + (generic[e.code] || e.message))
  process.exitCode = 2
})
