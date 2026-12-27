import { VERSION, offset } from './analyze.js'

const ids = ['A', 'B', 'C']
export const testValue = 'ORBIT-42'

// The test surface knows which control it requested. Keep even missed attempts
// so a successful retry can't hide a spatial error. Never accept a field value.
export function createCheckup(width, height) {
  if (![width, height].every(v => Number.isFinite(v) && v > 0 && v <= 1e6))
    throw new TypeError('Invalid test area.')
  const steps = []
  let current = 0
  let finished = false
  let verdict
  function click({ target, landed, recipient, elapsed }) {
    if (finished || current >= ids.length) return
    const name = ids[current]
    const hit = ids.includes(recipient) ? recipient : 'Background'
    const step = {
      action: 'click', label: 'Target ' + name, hit, atMs: elapsed,
      target: { x:target.x, y:target.y, width:target.width, height:target.height, name },
      onTarget: hit === name
    }
    if (landed) {
      if (!Array.isArray(landed) || landed.length !== 2 || !landed.every(Number.isFinite))
        throw new TypeError('Invalid event coordinates.')
      step.landed = landed.slice()
    }
    const delta = offset(step)
    const pass = step.onTarget && !delta?.outside
    step.check = { name:'Target ' + name + ' activated', pass }
    steps.push(step)
    if (pass) current++
    return step
  }
  function finish({ matches, elapsed } = {}) {
    if (finished) return
    if (typeof matches !== 'boolean') throw new TypeError('Expected only the input comparison result.')
    if (current < ids.length) {
      steps.push({ action:'verify', label:'Click sequence', atMs:elapsed,
        check:{name:'All three targets activated',pass:false} })
    }
    steps.push({ action:'type', label:'Test field', atMs:elapsed, check:{name:'Input matches test value',pass:matches} })
    verdict = matches
    finished = true
  }
  function trace() {
    return {
      format: VERSION, title: 'Pointer and typing check', source: 'Agent check',
      screen: { width, height }, steps: structuredClone(steps)
    }
  }
  function summary() {
    const clicks = steps.filter(s => s.action === 'click')
    const deltas = clicks.map(offset).filter(Boolean)
    const distances = deltas.map(d => d.distance).sort((a, b) => a-b)
    const n = distances.length
    const median = n ? (distances[Math.floor((n-1)/2)] + distances[Math.floor(n/2)]) / 2 : null
    return { current, finished, matches:verdict, attempts:clicks.length, misses:clicks.length-current,
      next:ids[current], median, measured:n, offsets:deltas }
  }
  return { click, finish, trace, summary }
}
