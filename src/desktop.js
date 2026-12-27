import { VERSION, actionOf, isClick } from './analyze.js'

const trace = (source, i, steps) => ({ format: VERSION, source, title: source + ' · ' + (i + 1), steps })
const known = (value, words) => words.split(' ').includes(value) ? value : undefined
const kind = v => typeof v === 'string' ? v : Object.keys(v || {})[0]
const pretty = s => String(s || '').replaceAll('_', ' ')
const finite = v => Number.isFinite(v) && v >= 0 ? v : undefined
function expect(condition, what) {
  if (!condition) throw new Error('Malformed ' + what + '. Check the source and schema version.')
}

const commands = new Map(Object.entries({
  text: 'type', launch: 'open', inspect: 'observe', screenshot: 'observe', press: 'key',
  doubleclick: 'double_click', rightclick: 'right_click', click: 'click', left_click: 'click'
}))

// Only decode the command verb and numeric click coordinates. Do not retain titles,
// model prose, typed values, URLs or unconstrained log text.
function command(line) {
  expect(typeof line === 'string', 'Freefall command')
  const [verb, x, y] = line.trim().split(/\s+/, 3)
  const action = commands.get(verb) || actionOf(verb)
  const step = { action }
  if (isClick(action) && [x, y].every(t => /^-?\d+(?:\.\d+)?$/.test(t))) step.point = [Number(x), Number(y)]
  return step
}

function freefallHistory(data) {
  return data.map((task, i) => {
    expect(Array.isArray(task.steps) && typeof task.state === 'string', 'Freefall history')
    const steps = task.steps.map(s => {
      const step = command(s?.line)
      step.via = known(s.via, 'pid-events accessibility ax clipboard workspace noop none cg-events keyboard direct')
      step.detail = known(s.status, 'done active waiting todo failed')
      if (s.status === 'failed' || s.ok === false) step.ok = false
      else if (s.status === 'done' && s.ok === true) step.ok = true
      const durations = [s.see, s.send, s.think, s.act, s.app, s.check].filter(v => finite(v) != null)
      if (durations.length) step.ms = durations.reduce((a, b) => a + b)
      // "check" in the Mac app is a duration, never a boolean state assertion.
      step.clocks = { observation: s.see, transport: s.send, inference: s.think,
        dispatch: s.act, app_response: s.app, feedback: s.check, approval: s.waitedMs }
      return step
    })
    if (task.state === 'done' && steps.at(-1)?.action !== 'done') steps.push({ action: 'done', label: 'Task completed' })
    if (['stopped', 'interrupted'].includes(task.state)) steps.push({ action: 'stop', label: 'Task ' + task.state })
    if (!steps.length) steps.push({ action: 'observe', label: 'No recorded steps' })
    return trace('Freefall History', i, steps)
  })
}

function freefallRun(events) {
  let steps = []
  const runs = []
  function flush() {
    if (steps.length) runs.push(trace('Freefall Run', runs.length, steps))
    steps = []
  }
  for (const e of events) {
    expect(typeof e.type === 'string', 'Freefall JSONL record')
    const atMs = finite(e.t) != null ? e.t * 1000 : undefined
    if (e.type === 'timing') {
      const step = command(e.command)
      step.atMs = atMs
      step.ms = finite(e.clocks?.total)
      step.clocks = e.clocks
      if (Number.isSafeInteger(e.turn) && Number.isSafeInteger(e.index)) step.detail = 'Turn ' + e.turn + ', command ' + e.index
      steps.push(step)
    }
    if (e.type === 'run_done') {
      const done = e.status === 'done'
      steps.push({ action: done ? 'done' : 'stop', label: done ? 'Run completed' : 'Run ended', atMs,
        detail: known(e.status, 'done stopped failed interrupted cancelled error timeout'),
        ok: ['failed', 'error'].includes(e.status) ? false : undefined })
      flush()
    }
  }
  flush()
  return runs
}

function deskHistory(records) {
  return records.map((entry, i) => {
    expect(typeof entry.state === 'string' && Array.isArray(entry.steps || []), 'DeskDive history')
    const steps = (entry.steps || []).map(s => {
      expect(s?.version === 1 && typeof s.action === 'string' &&
        known(s.disposition, 'verified planned executed applied_unverified blocked cancelled failed'), 'DeskDive history step')
      const action = commands.get(s.action) || actionOf(s.action)
      const step = { action, display: s.display_ref, atMs: s.offset_ms, detail: pretty(s.disposition) }
      const point = s.descriptor?.point || s.descriptor?.vector?.to
      if (point) Object.assign(step, { point, normalized: true })
      step.dryRun = s.dry_run === true || s.disposition === 'planned'
      step.blocked = ['blocked', 'cancelled'].includes(s.disposition)
      if (s.disposition === 'failed') step.ok = false
      if (!step.dryRun && ['executed', 'verified', 'applied_unverified'].includes(s.disposition)) step.ok = true
      // "confirmed" records an approval. Only the verified disposition attests to an outcome.
      if (!step.dryRun && s.disposition === 'verified') step.check = { name: 'DeskDive verification', pass: true }
      return step
    })
    if (entry.state === 'paused') steps.push({ action: 'pause', atMs: entry.elapsed_ms })
    if (!steps.length) steps.push({ action: 'observe', label: 'No recorded steps' })
    return trace('DeskDive History', i, steps)
  })
}

// Keep the event order. A review, input dispatch and verification may be separated
// by events from other commands. Never apply a verification to the nearest click.
function deskEvents(events) {
  const groups = new Map()
  for (const e of events) {
    expect(e.stamp?.schema === 1 && typeof e.session_id === 'string' &&
      typeof e.stamp.instance_id === 'string' && typeof e.fact === 'object' && e.fact &&
      Object.keys(e.fact).length === 1 && /^\d{1,20}$/.test(e.stamp.mono_us), 'DeskDive event')
    const id = JSON.stringify([e.stamp.instance_id, e.session_id])
    const us = BigInt(e.stamp.mono_us)
    if (!groups.has(id)) groups.set(id, { start: us, steps: [] })
    const group = groups.get(id)
    const [type, f] = Object.entries(e.fact)[0]
    expect(f && typeof f === 'object', 'DeskDive event payload')
    const s = { atMs: Number(us - group.start) / 1000 }
    const step = f.step
    if (step && /^\d{1,20}$/.test(step.proposal_id) && Number.isSafeInteger(step.step_index))
      s.via = 'Proposal ' + step.proposal_id + ' · step ' + step.step_index
    switch (type) {
      case 'action_proposed':
        Object.assign(s, { action: 'observe', label: 'Action proposed', detail: pretty(f.effect) })
        break
      case 'policy_evaluated':
        Object.assign(s, { action: 'policy', detail: pretty(kind(f.decision)), blocked: kind(f.decision) === 'deny' })
        break
      case 'review_settled':
        Object.assign(s, { action: 'review', detail: pretty(kind(f.disposition)), blocked: f.disposition !== 'accepted' })
        break
      case 'actuation_settled':
        Object.assign(s, { action: 'action', label: 'Input dispatch',
          detail: [f.dispatch, f.application, f.reason].filter(Boolean).map(pretty).join(' · ') })
        if (f.application === 'rejected' || f.adapter_received === false) s.ok = false
        else if (f.dispatch === 'not_dispatched') s.blocked = true
        else if (f.dispatch === 'dispatched' && f.adapter_received === true) s.ok = true
        break
      case 'verification_settled':
        Object.assign(s, { action: 'verify', detail: pretty(f.disposition) })
        if (['confirmed', 'contradicted'].includes(f.disposition))
          s.check = { name: 'DeskDive verification', pass: f.disposition === 'confirmed' }
        break
      case 'intervention':
        if (f.kind?.paused) Object.assign(s, { action: 'pause', detail: pretty(kind(f.kind.paused.origin)) })
        else Object.assign(s, { action: 'stop', label: 'Superseded', detail: pretty(kind(f.kind?.superseded?.reason)) })
        break
      case 'session_resumed': s.action = 'resume'; break
      case 'authority_revoked': Object.assign(s, { action: 'stop', label: 'Authority revoked' }); break
      case 'turn_closed':
        Object.assign(s, { action: ['completed', 'applied_unverified'].includes(f.outcome) ? 'done' : 'stop',
          label: 'Turn closed', detail: pretty(f.outcome) })
        if (f.outcome === 'failed') s.ok = false
        break
      case 'gap': s.action = 'gap'; break
      case 'observation_published': s.action = 'observe'; break
      case 'turn_opened': case 'exchange_bound': case 'view_delivered': case 'input_state_changed':
        Object.assign(s, { action: 'observe', label: pretty(type) })
        break
      default: throw new Error('Unknown DeskDive session fact. Check the schema version.')
    }
    group.steps.push(s)
  }
  return Array.from(groups.values(), (g, i) => trace('DeskDive Events', i, g.steps))
}

export function fromDesktop(records) {
  const first = records[0]
  if (first.stamp && first.fact) return deskEvents(records)
  if (first.turn_id != null && first.session_id != null && first.timestamp_ms != null) return deskHistory(records)
  if (Array.isArray(first.steps) && first.state && (first.id || first.title)) return freefallHistory(records)
  if (first.type && records.some(r => ['timing', 'run_done'].includes(r.type))) return freefallRun(records)
  return null
}
