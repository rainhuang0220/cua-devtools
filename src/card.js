import { actionOf, issues } from './analyze.js'

const states = ['failed', 'verified', 'unverified', 'warning', 'info']
const statusOf = value => states.includes(value) ? value : 'info'
const flag = value => typeof value === 'boolean' ? value : null
const tenth = value => Number(value.toFixed(1))

// Project onto an allowlist before handing a step to the drawing code. The
// drawing code never has access to frame data, identifiers, labels or points.
export function stepCard({ rows }, index, source = 'local') {
  const { status, codes, delta, step } = rows[index]
  const card = {
    origin: ['example','shared'].includes(source) ? source : 'local',
    index:index+1, total:rows.length, status:statusOf(status), action:actionOf(step.action),
    issue:codes.find(code=>Object.hasOwn(issues,code)) || null,
    tool:flag(step.ok), check:step.checkError ? 'error' : flag(step.check?.pass),
    counts:Object.fromEntries(states.map(key=>[key,0]))
  }
  for (const row of rows) card.counts[statusOf(row.status)]++
  if (delta && [delta.dx,delta.dy,delta.distance].every(Number.isFinite)) {
    card.delta = { x:tenth(delta.dx), y:tenth(delta.dy), distance:tenth(delta.distance) }
  }
  return card
}
