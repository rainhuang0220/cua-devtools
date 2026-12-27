import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, analyze, safeSummary, reportLink, markdown } from '../src/index.js'

const sample = name => parse(readFileSync('examples/' + name, 'utf8'))[0]
const load = data => parse(JSON.stringify(data))[0]
const click = {type:'click',button:'left',x:12,y:24}
const request = (id, actions) => ({type:'computer_call', call_id:id, status:'completed', actions})
const result = (id,url) => ({type:'computer_call_output',call_id:id,
  output:{type:'computer_screenshot',image_url:url}})
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const privateText = 'should-stay-private'
const legacy = (action,params={}) => ({type:'tool_use',name:'computer',input:{action,...params},id:'call-1'})

test('Responses completed describes generation, and a requested coordinate is not a click receipt', () => {
  const t = sample('responses.jsonl')
  assert.equal(t.source,'OpenAI Responses')
  assert.deepEqual(t.steps.map(s=>s.action),['click','type','click','click'])
  assert.deepEqual(t.steps[0].point,[216,160])
  assert.ok(t.steps.every(s => !s.landed && !s.check && s.ok == null))
  assert.equal(analyze(t).counts.unverified,4)
  assert.ok(analyze(t).rows[3].codes.includes('repeat'))
  assert.doesNotMatch(JSON.stringify(t),/sample-1|example|offline-only/)
})

test('Responses batches keep the image at the boundary and never fetch a file ID or URL', () => {
  const t = load([
    request('a',[{type:'screenshot'}]), result('a',png),
    request('b',[click,{type:'type',text:privateText}]), result('b',png),
    request('c',[click]), result('c','https://example.invalid/' + privateText),
    request('d',[click])
  ])
  const [shot,point,type,later,final] = t.steps
  assert.equal(t.frames[shot.after],png)
  assert.equal(point.before,shot.after)
  assert.equal(point.after,undefined)
  assert.equal(type.before,undefined)
  assert.equal(t.frames[type.after],png)
  assert.equal(later.before,type.after)
  assert.equal(later.after,undefined)
  assert.equal(final.before,undefined)
  assert.doesNotMatch(JSON.stringify(t),/should-stay-private|https:/)
  for (const v of [safeSummary(t),reportLink(t),markdown(t)]) {
    assert.doesNotMatch(JSON.stringify(v),/should-stay-private|image|base64|iVBORw0/)
  }
})

test('a single legacy action and flat computer call inputs are supported', () => {
  const t = load({type:'computer_call',action:{...click,button:'right'},call_id:'c'})
  assert.equal(t.steps[0].action,'right_click')
  assert.deepEqual(t.steps[0].point,[12,24])
})

test('Claude toolset results are bound by ID. Text, tool IDs and errors stay out of the trace', () => {
  const t = sample('messages.json')
  assert.equal(t.source,'Claude Messages')
  assert.deepEqual(t.steps.map(s=>s.action),['click','type'])
  assert.equal(t.steps[0].ok,true)
  assert.equal(t.steps[1].ok,false)
  assert.deepEqual(analyze(t).rows.map(r=>r.status),['unverified','failed'])
  assert.doesNotMatch(JSON.stringify(t),/example|focus|OK/)
})

test('classic Claude computer tool results and interleaved unrelated tools', () => {
  const t = load([
    {role:'assistant',content:[legacy('left_click',{coordinate:[7,23]}),{type:'tool_use',name:'other',input:{text:privateText},id:'other'}]},
    {role:'user',content:[
      {type:'tool_result',tool_use_id:'other',content:privateText},
      {type:'tool_result',tool_use_id:'call-1',content:[{type:'image',source:{type:'base64',media_type:'image/png',data:png.split(',')[1]}}]}
    ]}
  ])
  assert.equal(t.steps.length,1)
  assert.deepEqual(t.steps[0].point,[7,23])
  assert.equal(t.steps[0].ok,true)
  assert.equal(t.frames[t.steps[0].after],png)
  assert.doesNotMatch(JSON.stringify(t),/should-stay-private|call-1/)
})

test('ambiguous tool calls and misidentified records are rejected', () => {
  assert.throws(()=>load([request('a',[click]),request('a',[click])]),/uplicate/)
  assert.throws(()=>load([request('a',[click]),result('a',png),result('a',png)]),/uplicate/)
  assert.throws(()=>load({type:'tool_use',name:'left_click',input:{coordinate:[0,0]}}),/Unsupported/)
  assert.throws(()=>load({role:'user',content:privateText}),/Unsupported/)
})
