import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { calibrationTrace, targets, diagnose } from '../src/calibration.js'
import { analyze, parse, reportLink } from '../src/index.js'

const screen = {width:900,height:480}
function run(transform) {
  const hits = targets(screen).map(([x,y],i) => transform(x,y,i))
  return calibrationTrace(screen,hits)
}
const reload = trace => parse(JSON.stringify(trace))[0]
const cli = (trace,...args) => spawnSync(process.execPath,['bin/cua-devtools.js','calibrate','-',...args],
  {input:JSON.stringify(trace),encoding:'utf8'})

test('subpixel rounding does not trigger a correction', () => {
  const t = reload(run((x,y) => [Math.floor(x),Math.floor(y)]))
  const report = diagnose(t)
  assert.equal(report.kind,'aligned')
  assert.equal(report.samples,8)
  assert.ok(report.maxError < 1.5)
  assert.equal(analyze(t).counts.verified,8)
  assert.equal(cli(t).status,0)
})

test('fixed offsets are measured in the grid coordinate space', () => {
  const t = reload(run((x,y) => [x-87,y+17.5]))
  const result = diagnose(t)
  assert.equal(result.kind,'shift')
  assert.deepEqual(result.scale,[1,1])
  assert.deepEqual(result.offset,[-87,17.5])
  assert.equal(result.holdoutMax,0)
  assert.equal(analyze(t).counts.failed,8)
  assert.ok(reportLink(t))
  const summary = cli(t,'--json')
  assert.equal(summary.status,1)
  assert.deepEqual(JSON.parse(summary.stdout),result)
  assert.doesNotMatch(summary.stdout,/target|landed|screen|900|480/)
})

test('scale is fit only on the first five targets and checked on the last three', () => {
  const t = run((x,y,i) => [1.2*x-84,.85*y+42+(i>=5?2:0)])
  const result = diagnose(reload(t))
  assert.equal(result.kind,'scale')
  assert.deepEqual(result.scale,[1.2,.85])
  assert.deepEqual(result.offset,[-84,42])
  assert.equal(result.fitMax,0)
  assert.equal(result.holdoutMax,2)
  assert.equal(result.training,5)
  assert.equal(result.validation,3)
})

test('a large held-out error withholds a misleading correction', () => {
  for (const f of [
    (x,y,i)=>[x+42,y+(i===7?35:0)],
    (x,y,i)=>[x+((i%2)?21:-21),y-6],
    (x,y,i)=>[x+(i===0?64:0),y],
    (x,y)=>[420,215]
  ]) {
    const r = diagnose(run(f))
    assert.equal(r.kind,'inconsistent')
    assert.equal(r.scale,undefined)
    assert.equal(r.offset,undefined)
  }
})

test('incomplete, unmeasured, altered and unrelated runs cannot be calibrated', () => {
  for (const mutate of [
    t=>t.steps.pop(), t=>delete t.steps[1].landed, t=>t.steps.reverse(),
    t=>t.steps[0].landed[0]=-1, t=>t.screen.width++, t=>t.source='Playwright',
    t=>t.steps[0].dryRun=true, t=>t.steps[0].blocked=true
  ]) {
    const t = run((x,y)=>[x,y])
    mutate(t)
    assert.throws(()=>diagnose(t),/calibration/i)
    assert.equal(cli(t).status,2)
  }
  assert.throws(()=>calibrationTrace(screen,Array(8).fill([921,1])),/calibration/i)
})
