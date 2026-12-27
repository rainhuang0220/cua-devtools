// A resolved tool call, a delivered click and an application check are distinct facts.
export const VERSION = 'cua-devtools/v1'
export const ACTIONS = [
  'observe', 'open', 'click', 'double_click', 'right_click', 'move', 'drag', 'scroll',
  'type', 'key', 'wait', 'focus', 'verify', 'done', 'review', 'pause', 'resume',
  'policy', 'gap', 'stop', 'action'
]
export const active = action => !['observe', 'wait', 'pause', 'resume', 'review', 'policy', 'stop', 'gap', 'done'].includes(action)
export const isClick = action => ['click', 'right_click', 'double_click'].includes(action)
export const actionOf = value => ACTIONS.includes(value) ? value : 'action'

export function offset(step) {
  const { target: t, landed: p } = step
  if (!t || !p || !isClick(step.action)) return null
  const dx = p[0] - (t.x + t.width / 2)
  const dy = p[1] - (t.y + t.height / 2)
  const outside = p[0] < t.x || p[0] >= t.x + t.width || p[1] < t.y || p[1] >= t.y + t.height
  return { dx, dy, distance: Math.hypot(dx, dy), outside }
}

export const issues = {
  missed: ['Click outside target', 'Compare the screenshot scale and viewport size. Re-read the target bounds just before clicking.'],
  covered: ['Another element received the click', 'Inspect overlays, stacking order and changes between observation and dispatch.'],
  mismatch: ['State check failed', 'Inspect the application state and wait for the expected result before reporting success.'],
  check_error: ['State check errored', 'The test did not return a boolean. Inspect the test and its timeout before drawing conclusions about the app.'],
  rejected: ['Action failed', 'Check the adapter result, focus and permissions. A later retry may have recovered.'],
  blocked: ['Action blocked', 'Review the policy or approval record. Keep the existing safeguards in place.'],
  gap: ['Missing events', 'Part of the record is missing. Capture a fresh session before drawing conclusions.'],
  repeat: ['Repeated click', 'The same coordinates recur without an intervening verified result. Check for a retry loop.'],
  claim: ['Unverified completion', 'A completion was reported without a successful outcome check on the last action.'],
  unchecked: ['No state check', 'The log contains no conclusive outcome check for this action.'],
  paused: ['Session paused', 'Look at the approval and intervention events. This record may omit the cause.'],
  dry: ['Dry run', 'This step was simulated. It cannot confirm a real application change.']
}

function repeated(steps, i, source) {
  const s = steps[i]
  const p = s.landed || s.point
  if (!isClick(s.action) || !p || s.check?.pass === true || s.dryRun || s.blocked) return false
  for (let j = i - 1; j >= 0 && i - j <= 5; --j) {
    const other = steps[j]
    if (other.check?.pass === true || ['gap', 'stop', 'pause'].includes(other.action)) break
    if (['observe', 'wait', 'done'].includes(other.action)) continue
    if (source==='Playwright trace' && s.via!==other.via) return false
    const q = other.landed || other.point
    return !!q && other.action === s.action && other.display === s.display &&
      other.normalized === s.normalized && !other.dryRun && !other.blocked &&
      p[0] === q[0] && p[1] === q[1]
  }
  return false
}

export function analyze(trace) {
  let last = null
  const rows = trace.steps.map((s, i, steps) => {
    const delta = offset(s)
    const codes = []
    if (s.blocked) codes.push('blocked')
    if (s.dryRun) codes.push('dry')
    if (!s.dryRun && !s.blocked) {
      if (delta?.outside) codes.push('missed')
      else if (s.onTarget === false) codes.push('covered')
      if (s.check?.pass === false) codes.push('mismatch')
      if (s.checkError) codes.push('check_error')
      if (s.ok === false) codes.push('rejected')
    }
    if (s.action === 'gap') codes.push('gap')
    if (s.action === 'pause') codes.push('paused')
    if (repeated(steps, i, trace.source)) codes.push('repeat')
    if (s.action === 'done' && s.ok !== false && !s.check && last !== 'verified') codes.push('claim')

    let status = 'info'
    if (codes.some(c => ['missed', 'covered', 'mismatch', 'rejected', 'check_error'].includes(c))) status = 'failed'
    else if (s.blocked || s.dryRun || ['gap', 'pause'].includes(s.action)) status = 'warning'
    else if (s.check?.pass === true) status = 'verified'
    else if (active(s.action) || codes.includes('claim')) {
      status = 'unverified'
      if (codes.length === 0) codes.push('unchecked')
    }
    if (active(s.action) || s.action === 'gap') last = status
    return { step: s, index: i, delta, codes, status }
  })
  const counts = { failed: 0, verified: 0, unverified: 0, warning: 0, info: 0 }
  for (const row of rows) counts[row.status]++
  const selected = rows.find(r => r.status === 'failed') ||
    rows.find(r => r.codes.some(c => c !== 'unchecked')) ||
    rows.find(r => r.status === 'unverified') || rows[0]
  return { rows, counts, focus: selected?.index ?? 0 }
}

// This projection is also used by the CLI. Never interpolate source strings in shared output.
export function safeSummary(trace) {
  return project(analyze(trace))
}

function project({counts, rows}) {
  return {
    counts,
    steps: rows.map(({ step: s, index, status, codes, delta }) => ({
      step: index + 1, action: actionOf(s.action), status, codes,
      ...(typeof s.ok === 'boolean' && { toolOk: s.ok }),
      ...(typeof s.check?.pass === 'boolean' && { checkPassed: s.check.pass }),
      ...(Number.isFinite(s.ms) && { ms: Math.round(s.ms) }),
      ...(delta && !s.normalized && { fromCenterPx: Math.round(delta.distance) })
    }))
  }
}

export function markdown(trace) {
  return renderReport(analyze(trace))
}

export function renderReport(analysis) {
  const { steps, counts } = project(analysis)
  const result = [
    '## Computer-use trace',
    '',
    '**' + counts.failed + ' failed · ' + counts.verified + ' verified · ' + counts.unverified +
      ' unverified · ' + counts.warning + ' warnings · ' + counts.info + ' informational**',
    '',
    '| # | Action | Tool | Check | Result | Evidence | Time |',
    '|---:|:---|:---|:---|:---|:---|---:|',
  ]
  for (const r of steps) {
    const info = r.codes.map(c => issues[c][0])
    if (r.fromCenterPx != null) info.push(r.fromCenterPx + ' px from center')
    result.push('| ' + [r.step, r.action, r.toolOk == null ? '—' : r.toolOk ? 'ok' : 'error',
      r.codes.includes('check_error') ? 'error' : r.checkPassed == null ? '—' : r.checkPassed ? 'pass' : 'fail', r.status,
      info.join(' · ') || '—', r.ms == null ? '—' : r.ms + ' ms'].join(' | ') + ' |')
  }
  return result.concat('', 'Unverified means insufficient evidence. Counts describe individual steps, including retries.',
    '', '[CUA DevTools](https://github.com/rainhuang0220/cua-devtools) · Structural report. Screenshots, text, absolute coordinates and identifiers omitted.', '').join('\n')
}
