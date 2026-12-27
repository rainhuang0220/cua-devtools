import { ACTIONS, VERSION } from './analyze.js'
import { playwrightTimeline } from './trace-events.js'
import { fromDesktop } from './desktop.js'
import { fromProtocols } from './protocols.js'

export const MAX_BYTES = 64 * 1024 * 1024
const MAX_STEPS = 25_000
const MAX_RECORDS = 100_000
const MAX_RUNS = 2_000
const record = v => v != null && typeof v === 'object' && !Array.isArray(v)
const bounded = v => Number.isFinite(v) && Math.abs(v) <= 1e6
const positive = v => bounded(v) && v > 0
const pair = v => Array.isArray(v) && v.length === 2 && v.every(bounded)
const key = s => typeof s === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(s)
const string = s => typeof s === 'string' ? s.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, ' ').slice(0, 160) : undefined
const bool = x => typeof x === 'boolean'
const clocks = ['observation', 'transport', 'inference', 'line', 'dispatch', 'app_response', 'feedback', 'approval']
const sources = ['CUA DevTools', 'Playwright', 'Playwright trace', 'Agent check', 'Freefall History', 'Freefall Run', 'DeskDive History', 'DeskDive Events', 'OpenAI Responses', 'Claude Messages', 'Pointer calibration', 'Calibration example']

function requireValue(condition, message) {
  if (!condition) throw new Error(message)
}

function cleanTrace(t, index) {
  requireValue(record(t) && t.format === VERSION && Array.isArray(t.steps) && t.steps.length > 0,
    'Expected a cua-devtools/v1 trace with at least one step.')
  const trace = {
    format: VERSION, source: sources.includes(t.source) ? t.source : 'CUA DevTools',
    title: string(t.title) || 'Run ' + (index + 1), frames: Object.create(null)
  }
  if (t.screen != null) {
    requireValue(positive(t.screen.width) && positive(t.screen.height), 'Invalid viewport dimensions.')
    trace.screen = { width: t.screen.width, height: t.screen.height }
  }
  if (t.frames != null) {
    requireValue(record(t.frames), 'Expected a frame dictionary.')
    for (const [id, data] of Object.entries(t.frames)) {
      requireValue(key(id) && typeof data === 'string' && data.length <= 16 * 1024 * 1024 &&
        /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(data),
      'Screens must be embedded PNG, JPEG or WebP data URLs under 16 MiB each.')
      trace.frames[id] = data
    }
  }
  trace.steps = t.steps.map((s, i) => {
    const valid = (test, what) => requireValue(test, 'Step ' + (i + 1) + ' has invalid ' + what + '.')
    valid(record(s) && ACTIONS.includes(s.action), 'action')
    const step = { action: s.action }
    for (const name of ['point', 'landed']) {
      if (s[name] != null) {
        valid(pair(s[name]), name)
        step[name] = s[name].slice()
      }
    }
    for (const k of ['before', 'after']) {
      if (s[k] != null) {
        valid(key(s[k]) && Object.hasOwn(trace.frames, s[k]), k + ' frame reference')
        step[k] = s[k]
      }
    }
    if (s.target != null) {
      const { x, y, width, height, name } = s.target
      valid(bounded(x) && bounded(y) && positive(width) && positive(height), 'target rectangle')
      step.target = { x, y, width, height, name: string(name) }
    }
    for (const k of ['ok', 'onTarget', 'normalized', 'blocked', 'dryRun', 'checkError']) {
      if (s[k] != null) {
        valid(bool(s[k]), k)
        step[k] = s[k]
      }
    }
    if (s.check != null) {
      valid(!s.checkError && bool(s.check.pass), 'check outcome')
      step.check = { name: string(s.check.name) || 'State check', pass: s.check.pass }
    }
    if (s.normalized) valid(!s.target && !s.landed && s.point?.every(x => x >= 0 && x <= 1), 'normalized point')
    for (const k of ['label', 'hit', 'detail', 'via']) if (string(s[k])) step[k] = string(s[k])
    for (const k of ['ms', 'atMs', 'display', 'costUsd', 'tokens']) {
      if (s[k] != null) {
        valid(Number.isFinite(s[k]) && s[k] >= 0 && s[k] <= Number.MAX_SAFE_INTEGER, k)
        step[k] = s[k]
      }
    }
    if (record(s.clocks)) {
      step.clocks = {}
      for (const k of clocks) {
        if (Number.isFinite(s.clocks[k]) && s.clocks[k] >= 0) step.clocks[k] = s.clocks[k]
      }
    }
    return step
  })
  return trace
}

export function normalize(input) {
  const data = Array.isArray(input) ? input : [input]
  requireValue(data.length > 0 && data.length <= MAX_RECORDS && data.every(record), 'Expected a non-empty list of event objects.')
  let runs
  if (data[0].type==='context-options') {
    const timeline=playwrightTimeline()
    timeline.add(data)
    runs=[timeline.finish()]
  } else runs = data[0].format === VERSION ? data : fromDesktop(data) ?? fromProtocols(data)
  requireValue(runs && runs.length > 0, 'Unsupported or empty recording. Choose a CUA trace, Freefall, DeskDive, OpenAI Responses or Claude Messages file.')
  requireValue(runs.length <= MAX_RUNS && runs.reduce((n, t) => n + (t.steps?.length || 0), 0) <= MAX_STEPS,
    'Too many sessions or steps. Select a smaller time range.')
  return runs.map(cleanTrace)
}

export function parse(text) {
  requireValue(typeof text === 'string' && text.length <= MAX_BYTES, 'Trace limit is 64 MiB.')
  let value
  const s = text.replace(/^\uFEFF/, '').trim()
  requireValue(s.length > 0, 'Empty trace file.')
  try { value = JSON.parse(s) }
  catch {
    value = []
    let number = 0
    for (const line of s.split('\n')) {
      number++
      if (!line.trim()) continue
      try { value.push(JSON.parse(line)) }
      catch { throw new Error('Invalid JSON or JSONL at line ' + number + '. Check for a truncated write.') }
      requireValue(value.length <= MAX_RECORDS, 'Too many events. Select a smaller time range.')
    }
  }
  return normalize(value)
}
