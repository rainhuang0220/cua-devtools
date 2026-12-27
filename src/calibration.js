import { VERSION } from './analyze.js'

// The last three points never participate in the fit. Any change to these
// positions requires a new trace source so saved calibrations stay reproducible.
const layout = [[.23,.25],[.76,.74],[.24,.77],[.75,.24],[.49,.49],
  [.34,.42],[.66,.61],[.56,.29]]
const training = 5
export const tolerance = 5
const round = n => Number(n.toFixed(4))
const valid = yes => {
  if (!yes) throw new Error('Expected a complete eight-point calibration from a single test grid.')
}
const vector = v => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite)
const inside = (p, s) => vector(p) && p[0] >= 0 && p[0] < s.width && p[1] >= 0 && p[1] < s.height

export function targets(screen) {
  valid(screen && [screen.width, screen.height].every(v => Number.isFinite(v) && v >= 100 && v <= 1e6))
  return layout.map(([x,y])=>[x * screen.width, y * screen.height])
}

export function calibrationTrace(screen, hits, example = false) {
  const points = targets(screen)
  valid(Array.isArray(hits) && hits.length === points.length)
  const steps = points.map(([x,y], i) => {
    const p = hits[i]
    valid(inside(p,screen))
    const pass = Math.hypot(p[0]-x,p[1]-y) <= tolerance
    return {
      action:'click', label:'Point ' + (i + 1), landed:p.slice(),
      target:{ x:x-10, y:y-10, width:20, height:20, name:'Point ' + (i + 1) },
      check:{ name:'Within 5 CSS px of center', pass }
    }
  })
  return {format:VERSION, title:example ? 'Simulated pointer calibration' : 'Pointer calibration',
    source:example ? 'Calibration example' : 'Pointer calibration',
    screen:{width:screen.width,height:screen.height}, steps}
}

function mean(list) {
  return list.reduce((a,b)=>a+b,0) / list.length
}

// Fit observed = scale * intended + offset on each axis, in local CSS pixels.
// Never infer an operating-system setting or modify the caller's coordinates.
function fit(points, hits, kind) {
  const offset = [0,0], scale = [1,1]
  for (const d of [0,1]) {
    if (kind === 'aligned') break
    const x = points.slice(0,training).map(p=>p[d])
    const y = hits.slice(0,training).map(p=>p[d])
    const mx = mean(x), my = mean(y)
    if (kind === 'scale') {
      const cov = mean(x.map((v,i)=>(v-mx)*(y[i]-my)))
      scale[d] = cov / mean(x.map(v=>(v-mx)**2))
    }
    offset[d] = my - mx*scale[d]
  }
  const errors = points.map(([x,y],i)=>Math.hypot(
    x*scale[0]+offset[0]-hits[i][0], y*scale[1]+offset[1]-hits[i][1]))
  const fitMax = Math.max(...errors.slice(0,training))
  const holdoutMax = Math.max(...errors.slice(training))
  const rms = Math.sqrt(mean(errors.map(e=>e*e)))
  return { kind, offset, scale, rms, fitMax, holdoutMax }
}

export function diagnose(trace) {
  valid(trace?.format === VERSION && ['Calibration example','Pointer calibration'].includes(trace.source))
  const points = targets(trace.screen)
  valid(trace.steps?.length === points.length)
  const hits = points.map(([x,y],i)=>{
    const step = trace.steps[i]
    const box = step?.target
    valid(step?.action === 'click' && !step.blocked && !step.dryRun && !step.normalized &&
      box?.width === 20 && box?.height === 20 && Math.abs(box.x+10-x) < 0.01 &&
      Math.abs(box.y+10-y) < 0.01 && inside(step.landed,trace.screen))
    return step.landed
  })
  const raw = fit(points,hits,'aligned')
  const shift = fit(points,hits,'shift')
  const scale = fit(points,hits,'scale')
  const stable = f => Math.max(f.fitMax, f.holdoutMax) <= tolerance + 1e-8
  const useful = f => stable(f) && f.rms <= raw.rms * 0.45
  let match
  if (stable(raw)) match = raw
  else if (useful(shift) && Math.hypot(...shift.offset) >= tolerance) match = shift
  else if (useful(scale) && scale.rms < shift.rms * 0.65 &&
    scale.scale.every(s=>s>=.35 && s<=2.5) &&
    scale.scale.some((s,i) => Math.abs(s-1)*(i ? trace.screen.height : trace.screen.width)*.5 >= tolerance))
    match = scale

  const summary = {
    kind:match?.kind || 'inconsistent', example:trace.source === 'Calibration example',
    samples:points.length, training, validation:points.length-training,
    maxError:round(Math.max(raw.fitMax,raw.holdoutMax)), rms:round(raw.rms)
  }
  if (match) Object.assign(summary,{
    offset:match.offset.map(round), scale:match.scale.map(round),
    fitMax:round(match.fitMax), holdoutMax:round(match.holdoutMax)
  })
  return summary
}

export function calibrationReport(summary) {
  const s = summary
  const label = {aligned:'Within tolerance',shift:'Consistent shift',scale:'Scale pattern',
    inconsistent:'Inconsistent offsets'}[s.kind]
  const num = v => Number(v.toFixed(2))
  const lines = [
    (s.example?'Simulated example · ':'') + 'CUA DevTools · ' + label,
    '8 points · maximum distance ' + num(s.maxError) + ' CSS px · RMS ' + num(s.rms) + ' CSS px'
  ]
  if (s.kind === 'inconsistent') lines.push('No reliable mapping. Repeat at one window size and zoom.')
  else if (s.kind !== 'aligned') {
    lines.push('Observed = intended × scale + offset, relative to this grid only.',
      'Scale (x, y) = (' + s.scale.join(', ') + ') · offset = (' + s.offset.map(num).join(', ') + ') CSS px',
      'Maximum residual on 5 fit points = ' + num(s.fitMax) + ' px, on 3 held-out points = ' + num(s.holdoutMax) + ' px.')
  }
  return lines.concat('This test cannot identify an OS setting or the cause of a miss.').join('\n')
}
