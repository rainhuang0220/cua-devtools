import { analyze, actionOf } from './analyze.js'

// r1 is an append-only wire dictionary. Keep order stable across versions.
// No strings from a trace can become URL tokens. All text is reconstructed
// from the enums below. This is an encoding, not encryption or attestation.
const actions = ['observe', 'open', 'click', 'double_click', 'right_click', 'move', 'drag',
  'scroll', 'type', 'key', 'wait', 'focus', 'verify', 'done', 'review', 'pause', 'resume',
  'policy', 'gap', 'stop', 'action']
const states = ['info', 'failed', 'verified', 'unverified', 'warning']
const findings = ['missed', 'covered', 'mismatch', 'rejected', 'blocked', 'gap',
  'repeat', 'claim', 'unchecked', 'paused', 'dry', 'check_error']
const choices = [undefined, false, true]
const max = 1800
const prefix = 'r1.'
function valid(ok) {
  if (!ok) throw new Error('Invalid or unsupported report link.')
}
function short(n) {
  valid(Number.isSafeInteger(n) && Math.abs(n) < 1e12)
  return n.toString(36)
}
function integer(s) {
  valid(typeof s === 'string' && /^-?[0-9a-z]{1,8}$/.test(s))
  const n = Number.parseInt(s,36)
  valid(short(n) === s)
  return n
}
function choice(list,index) {
  valid(index >= 0 && index < list.length)
  return list[index]
}

export function encodeReport(trace, analysis = analyze(trace)) {
  if (!analysis.rows.length || analysis.rows.length > 150) return null
  const parts = []
  for (const {step,delta,codes,status} of analysis.rows) {
    const flag = codes.reduce((value,code) => value | (1 << findings.indexOf(code)),0)
    const result = choices.indexOf(step.ok) * 3 + choices.indexOf(step.check?.pass)
    if (result < 0 || result > 8 || step.ms >= 1e12 || Math.round(step.ms) >= 1e12) return null
    const fields = [actions.indexOf(actionOf(step.action)), states.indexOf(status), result, flag,
      step.ms == null ? -1 : Math.round(step.ms)]
    if (delta) fields.push(Math.round(delta.dx), Math.round(delta.dy), Math.round(delta.distance))
    parts.push(fields.map(short).join('.'))
  }
  const encoded = prefix + parts.join('_')
  return encoded.length > max ? null : encoded
}

export function decodeReport(payload) {
  valid(typeof payload === 'string' && payload.length <= max && payload.startsWith(prefix))
  const parts = payload.slice(prefix.length).split('_')
  valid(parts.length > 0 && parts.length <= 150)
  const counts = { failed:0, verified:0, unverified:0, warning:0, info:0 }
  const rows = parts.map((part,index) => {
    const fields = part.split('.')
    valid(fields.length === 5 || fields.length === 8)
    const [a,b,flags,mask,ms,dx,dy,distance] = fields.map(integer)
    const step = {action:choice(actions,a)}
    const status = choice(states,b)
    valid(flags >= 0 && flags < 9 && mask >= 0 && mask < 2 ** findings.length && ms >= -1)
    const codes = findings.filter((_, i) => Boolean(mask & (1 << i)))
    const ok = choices[Math.floor(flags / 3)]
    if (ok != null) step.ok = ok
    const pass = choices[flags % 3]
    if (codes.includes('check_error')) {
      valid(pass == null && status === 'failed')
      step.checkError = true
    }
    if (pass != null) step.check = {name:'State check',pass}
    if (ms >= 0) step.ms = ms
    let delta = null
    if (distance != null) {
      valid(distance >= 0 && distance <= 4e6 && Math.abs(Math.hypot(dx,dy)-distance) < 1.3)
      delta = { dx, dy, distance, outside:codes.includes('missed') }
    }
    valid(!codes.includes('missed') || delta)
    counts[status]++
    return { step, index, status, delta, codes }
  })
  const focus = rows.find(r=>r.status === 'failed')?.index ??
    rows.find(r=>r.status === 'warning' || r.status === 'unverified')?.index ?? 0
  const trace = { title:'Shared report', source:'Shared report', frames:Object.create(null), steps:rows.map(r=>r.step) }
  return { trace, analysis:{ counts, rows, focus } }
}

export function reportLink(trace) {
  return analysisLink(analyze(trace))
}

export function analysisLink(analysis) {
  const token = encodeReport(null, analysis)
  return token ? 'https://rainhuang0220.github.io/cua-devtools/#report=' + token : null
}
