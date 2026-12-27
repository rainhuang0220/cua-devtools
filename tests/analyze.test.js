import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, VERSION, safeSummary, markdown, analyze, offset } from '../src/index.js'

const read = file => parse(readFileSync(new URL('../examples/' + file,import.meta.url),'utf8'))[0]
const run = (...steps) => parse(JSON.stringify({ format: VERSION, steps }))[0]
const click = { action:'click', target:{x:100,y:100,width:40,height:40}, ok:true }
const result = (...steps) => analyze(run(...steps)).rows.at(-1)

test('a normal tool response alone does not establish success', () => {
  assert.equal(result({ action:'type',ok:true }).status, 'unverified')
  assert.equal(result({ action:'type',ok:true,check:{pass:false} }).status,'failed')
  assert.equal(result({ action:'type',ok:false,check:{pass:true} }).status,'failed')
  assert.equal(result({ action:'type',check:{pass:true} }).status,'verified')
})

test('a requested point is never presented as the observed click', () => {
  assert.equal(result({...click,point:[0,0]}).delta,null)
  assert.equal(result({...click,point:[0,0]}).status,'unverified')
  assert.equal(result({...click,landed:[0,0]}).status,'failed')
  assert.equal(result({...click,landed:[120,120],onTarget:false}).codes[0],'covered')
})

test('hit tests are half open and measure from the center', () => {
  assert.deepEqual(offset({...click, landed:[100,100]}),{dx:-20,dy:-20,distance:Math.hypot(20,20),outside:false})
  assert.equal(offset({...click, landed:[140,120]}).outside,true)
  assert.equal(offset({...click, landed:[139.999,120]}).outside,false)
  assert.equal(offset({...click, landed:[120,140]}).outside,true)
  assert.equal(safeSummary(read('minimal.json')).steps[0].fromCenterPx,112)
})

test('an explicit check overrides a tool-only success and informs completion', () => {
  const done = {action:'done'}
  assert.deepEqual(result(click,done).codes,['claim'])
  assert.deepEqual(result({...click,check:{pass:true}},done).codes,[])
  assert.deepEqual(result({...click,check:{pass:false}},done).codes,['claim'])
})

test('repeated coordinates are a clue, not a proven failure', () => {
  const step = {...click,point:[40,40]}
  assert.deepEqual(result(step,{action:'wait'},step).codes,['repeat'])
  assert.deepEqual(result({...step,check:{pass:true}},step).codes,['unchecked'])
  assert.equal(result(step,step).status,'unverified')
  assert.deepEqual(result(step,{...step,display:1}).codes,['unchecked'])
})

test('Freefall history strips titles, arguments, notes and check duration semantics', () => {
  const t = read('freefall.json')
  assert.equal(t.source,'Freefall History')
  assert.equal(t.steps[1].clocks.feedback,32)
  assert.equal(t.steps[1].check,undefined)
  assert.deepEqual(t.steps[1].point,[148,278])
  assert.equal(t.steps[1].landed,undefined)
  assert.equal(analyze(t).focus,3)
  assert.equal(analyze(t).counts.failed,0)
  assert.doesNotMatch(JSON.stringify(t),/Synthetic settings|Opened|Settings/)
})

test('Freefall JSONL groups runs, accepts BOM, ignores command arguments', () => {
  const input = readFileSync(new URL('../examples/freefall-run.jsonl',import.meta.url),'utf8')
  const ts = parse('\uFEFF'+input+input.replace('"command":"type"','"command":"type SECRET"'))
  assert.equal(ts.length,2)
  assert.equal(ts[0].steps[0].atMs,237)
  assert.equal(ts[0].steps[0].ms,212)
  assert.doesNotMatch(JSON.stringify(ts),/SECRET|Synthetic/)
  assert.throws(()=>parse(input+'{"type":'),/line 4/)
})

test('DeskDive approval is distinct from state verification and execution', () => {
  const t = read('deskdive.jsonl')
  assert.equal(t.steps[0].normalized,true)
  assert.deepEqual(analyze(t).rows.map(r=>r.status),['verified','unverified','warning','warning'])
  const [dry] = parse(JSON.stringify({session_id:'test',timestamp_ms:1,turn_id:1,state:'running',
    steps:[{version:1,action:'click',disposition:'verified',dry_run:true}]}))
  assert.deepEqual(analyze(dry).rows[0].codes,['dry'])
})

test('DeskDive events retain ordering, separate sessions and handle decimal u64', () => {
  const make = (id, fact, seq) => ({ session_id:id, stamp:{schema:1,instance_id:'host',
    sequence:String(seq),mono_us:String(18000000000000000000n + BigInt(seq)*500n)}, fact })
  const records = [make('a',{gap:{first_missing:'1',last_missing:'10'}},10),
    make('a',{review_settled:{disposition:'accepted'}},11),
    make('b',{intervention:{kind:{paused:{origin:'physical_takeover'}}}},12),
    make('a',{actuation_settled:{dispatch:'dispatched',adapter_received:true,application:'applied'}},13),
    make('a',{verification_settled:{disposition:'contradicted'}},14)]
  const [a,b] = parse(records.map(v=>JSON.stringify(v)).join('\n'))
  assert.equal(a.steps[3].atMs,2)
  assert.equal(analyze(a).counts.failed,1)
  assert.deepEqual(analyze(a).rows[0].codes,['gap'])
  assert.equal(b.steps[0].detail,'physical takeover')
  records[0].stamp.schema = 2
  assert.throws(()=>parse(JSON.stringify(records)),/schema version/)
})

test('exports use an allowlist. No paths, labels, images, text or absolute coordinates', () => {
  const secret = 'PRIVATE_canary <script> abc@example.invalid'
  const t = run({...click,label:secret,hit:secret,via:secret,detail:secret,point:[9812,7764],
    target:{...click.target,name:secret},check:{name:secret,pass:false}})
  t.title = secret
  t.frames.frame = secret
  for (const output of [markdown(t), JSON.stringify(safeSummary(t))]) {
    assert.doesNotMatch(output,/PRIVATE|script|example\.invalid|9812|7764/)
    assert.match(output,/failed/)
  }
})

test('malformed steps, external screenshots and missing frames cannot be rendered', () => {
  for(const s of [{action:'toString'},{action:'click',point:['2',3]},{...click,ok:'yes'},
    {...click,check:{pass:1}},{...click,before:'missing'},{...click,target:{x:0,y:0,width:1,height:0}}])
    assert.throws(()=>run(s),/invalid/)
  for(const frame of ['https://example.test/secret','file:///etc/hosts','data:image/svg+xml;base64,AAAA']){
    assert.throws(()=>parse(JSON.stringify({format:VERSION,frames:{x:frame},steps:[click]})),/embedded/)
  }
  assert.throws(()=>parse('{"format":"cua-devtools/v1","steps":[]}'))
  assert.throws(()=>parse('{"steps":["hi"]}'))
  assert.throws(()=>parse('{"kind":"raw"}\ninvalid'),/line 2/)
})
