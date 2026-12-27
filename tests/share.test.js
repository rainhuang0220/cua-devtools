import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parse, analyze, markdown } from '../src/index.js'
import { stepCard } from '../src/card.js'
import { renderReport } from '../src/analyze.js'
import { encodeReport, decodeReport } from '../src/share.js'
import { readFileSync } from 'node:fs'
const minimal = parse(readFileSync('examples/minimal.json','utf8'))[0]

test('a report only transfers typed fields, rounded times and relative distances', () => {
  const trace = structuredClone(minimal)
  const s = trace.steps[0]
  const canary = 'private_name<script src="https://example.invalid">'
  s.hit = s.via = s.label = trace.title = s.target.name = s.check.name = canary
  s.ms = 19.123456
  trace.frames.f = 'data:image/png;base64,PRIVATE'
  const id = encodeReport(trace)
  const copy = decodeReport(id)
  assert.equal(id,encodeReport(minimal))
  assert.doesNotMatch(JSON.stringify(copy),/PRIVATE|private_name|script|https:|123456|768|548|800|520/)
  assert.deepEqual(copy.analysis.rows[0].delta,{dx:-112,dy:0,distance:112,outside:true})
  assert.deepEqual(copy.analysis.counts,analyze(trace).counts)
  assert.equal(copy.analysis.rows[0].step.ms,19)
  assert.equal(encodeReport(copy.trace,copy.analysis),id)
  assert.equal(renderReport(copy.analysis),markdown(trace))
})

test('translating all coordinates never changes the shared link', () => {
  const t = structuredClone(minimal)
  t.steps[0].target.x += 450
  t.steps[0].target.y += 550
  t.steps[0].landed[0] += 450
  t.steps[0].landed[1] += 550
  assert.equal(encodeReport(t),encodeReport(minimal))
})

test('the PNG model has no labels, frames, dimensions, times, raw coordinates or file identifiers',()=>{
  const t=structuredClone(minimal)
  const step=t.steps[0]
  t.frames.private='data:image/png;base64,PRIVATE'
  step.before='private'
  step.label=step.hit=step.via=step.detail=step.target.name=step.check.name=t.title='DO_NOT_EXPORT'
  t.screen={width:1792,height:1200}
  step.landmark='DO_NOT_EXPORT'
  step.ms=652
  step.target.x+=419
  step.landed[0]+=419
  const data=stepCard(analyze(t),0,'DO_NOT_EXPORT')
  assert.deepEqual(data,stepCard(analyze(minimal),0))
  assert.deepEqual(data.delta,{x:-112,y:0,distance:112})
  assert.doesNotMatch(JSON.stringify(data),/export|private|1792|1200|652|768|548|base64/i)
})

test('a step image distinguishes an errored check, an absent check and a failed check',()=>{
  const [trace]=parse(JSON.stringify({format:'cua-devtools/v1',steps:[
    {action:'click',point:[14,20],ok:true,checkError:true},
    {action:'type',ok:true},
    {action:'type',ok:true,check:{pass:false}}
  ]}))
  const result=analyze(trace)
  assert.deepEqual([0,1,2].map(i=>stepCard(result,i).check),['error',null,false])
  assert.equal(stepCard(result,0).delta,undefined)
  assert.equal(stepCard(result,2,'shared').origin,'shared')
  assert.deepEqual(stepCard(result,0).counts,result.counts)
})

test('invalid or oversized fragments are rejected without rendering attacker input', () => {
  for(const id of ['','old.','r1.','r1.5.4.0.1.-1','r1.z.0.0.0.0','r1.1.0.0.0.0</script>', 'r1.1.0.a.0.0','r1.1.0.0.0.0.1.1.30','r1.'+'x'.repeat(2000)])
    assert.throws(()=>decodeReport(id),/Invalid/)
  assert.equal(encodeReport({steps:Array(151).fill({action:'type'})}),null)
})
test('reconstructed reports retain counts and issue types for each adapter',()=>{
  for (const file of ['freefall.json','deskdive.jsonl','minimal.json','freefall-run.jsonl']) {
    const [t] = parse(readFileSync('examples/'+file,'utf8'))
    const {trace,analysis} = decodeReport(encodeReport(t))
    assert.deepEqual(analysis.counts,analyze(t).counts)
    assert.equal(renderReport(analysis),markdown(t))
  }
})
