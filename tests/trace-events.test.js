import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { analyze, normalize, parseFileBytes, parse, reportLink, markdown } from '../src/index.js'
import { playwrightTimeline } from '../src/trace-events.js'
import { excerpt, prepareReport } from '../src/playwright-report.js'
import { readRecording } from '../src/trace-zip.js'

const archive=readFileSync('examples/playwright.zip')
const options=(origin='library',version=10)=>({type:'context-options',version,origin})
const before=(id,method='click',startTime=1,params={})=>({
  type:'before',class:'Frame',method,callId:String(id),startTime,params
})
const after=(id,endTime=2,error)=>({type:'after',callId:String(id),endTime,error})
const inspect = (...args)=>spawnSync(process.execPath,args,{encoding:'utf8',timeout:8000})

test('ZIP joins library actions and runner outcomes without double-counting', async()=>{
  const [trace]=await parseFileBytes(archive)
  assert.equal(trace.source,'Playwright trace')
  assert.deepEqual(trace.steps.map(s=>s.action),['type','verify','click','verify','verify'])
  assert.deepEqual(trace.steps[2].point,[856,555])
  assert.equal(trace.steps[2].landed,undefined)
  assert.equal(trace.steps[2].check,undefined)
  assert.equal(trace.steps[4].label,'Text check')
  assert.deepEqual(trace.steps.filter(s=>s.check).map(s=>s.check.pass),[true,true,false])
  assert.deepEqual(trace.steps.map(s=>s.ms),[33,21,80,46,304])
  assert.deepEqual(analyze(trace).counts,{failed:1,verified:2,unverified:2,warning:0,info:0})
  assert.doesNotMatch(markdown(trace)+reportLink(trace),/Synthetic|example|856|555|#test|Browser stream/)
  assert.deepEqual(await parseFileBytes(Buffer.from(JSON.stringify(trace))),[trace])
})

test('raw .trace events and library-only expectations preserve missing evidence in v8, v9 and v10',()=>{
  for (const version of [8,9,10]) {
    const events=[options('library',version),
      before(1,'mouseClick',110,{x:250,y:223}),after(1,119),
      before(2,'click',130,{selector:'PRIVATE'}),
      {type:'input',callId:'2',point:{x:250,y:223}},after(2,138),
      before(3,'expect',150,{expression:'arbitrary',expectedValue:'PRIVATE'}),after(3,153),
      before(4,'fill',172,{value:'PRIVATE'})]
    const [trace]=parse(events.map(e=>JSON.stringify(e)).join('\n'))
    assert.equal(trace.steps[3].ok,undefined)
    assert.equal(trace.steps[2].check,undefined)
    assert.equal(trace.steps[2].ok,true)
    assert.equal(analyze(trace).counts.verified,0)
    assert.ok(analyze(trace).rows[1].codes.includes('repeat'))
    assert.doesNotMatch(JSON.stringify(trace),/PRIVATE|arbitrary/)
  }
})

test('the event projection drops source text, DOM, messages, parameters, identifiers and error bodies',()=>{
  const secret='Private_session_token'
  const source=[options(),{type:'frame-snapshot',snapshot:{html:secret}},
    {type:'screencast-frame',file:secret},{type:'console',text:secret},
    {...before(secret,'click',1,{selector:secret}),title:secret,stack:[{file:secret}]},
    after(secret,2,{name:secret,message:secret}),before(2,'goto',4,{url:secret}),after(2,7)]
  const [trace]=normalize(source)
  assert.deepEqual(Object.keys(trace.frames),[])
  assert.equal(analyze(trace).counts.failed,1)
  assert.ok(!JSON.stringify(trace).includes(secret))
  assert.equal(trace.steps[0].landed,undefined)
})

test('errors do not disappear when a test includes no recorded failing browser action',()=>{
  const [trace]=normalize([options('testRunner'),{type:'error',message:'private'}])
  assert.equal(analyze(trace).counts.failed,1)
  const [other]=normalize([options(),before(1,'otherMethod'),after(1,2,{})])
  assert.equal(analyze(other).counts.failed,1)
  const [trial]=normalize([options(),before(1,'click',1,{trial:true}),after(1)])
  assert.equal(analyze(trial).counts.warning,1)
})

test('repeated input points in separate Playwright streams are independent',()=>{
  const both=playwrightTimeline()
  for (const id of [1,2]) both.add([options(),before(id,'mouseClick',id,{x:10,y:12}),after(id,id+1)])
  assert.equal(analyze(both.finish()).rows[1].codes.includes('repeat'),false)
})

test('unsupported schemas, duplicates and broken streams are rejected',()=>{
  for(const events of [
    [options('library',103),before(1)],[options(),after(2)],
    [options(),before(1),after(1),after(1)],[options(),before(1),before(1)],
    [options(),options()],[options(),before(1,'click',-1)],[options(),before(1,'click',12),after(1,2)]
  ]) assert.throws(()=>normalize(events),/Playwright/)
})

test('truncated, over-budget or invalid event members do not yield partial results',async()=>{
  const central = archive.readUInt32LE(archive.length-6)
  const changed=fn=>{const data=Buffer.from(archive);fn(data);return data}
  const samples=[
    archive.subarray(0,archive.length-2),
    changed(d=>d.writeUInt16LE(1,central+8)),
    changed(d=>d.writeUInt32LE(0xffffffff,central+24)),
    changed(d=>d.writeUInt32LE(0xffffffff,central+42)),
    changed(d=>d.writeUInt16LE(47,central+10)),
    changed(d=>d[central+46]=47),
    changed(d=>d[80]^=1),
    changed(d=>d.writeUInt32LE(0,archive.length-6))
  ]
  for (const data of samples) await assert.rejects(parseFileBytes(data),/Playwright/)
  await assert.rejects(readRecording(archive,()=>new Uint8Array(1)),/Playwright/)
})

test('the short Markdown excerpt encloses the first failure with stable step numbers and no timing by default',()=>{
  for(const first of [1,10,20,null]){
    const items=[options()]
    for(let i=1;i<=20;++i) items.push(
      before(i,'fill',i*10,{value:'PRIVATE'}),
      after(i,i*10+6,i===first?{message:'PRIVATE_ERROR'}:undefined))
    const safe=prepareReport(normalize(items))
    assert.equal(safe.firstFailure,first)
    const preview=excerpt(safe)
    assert.equal(preview.rows.length,7)
    assert.ok(first==null ? preview.rows[0].step===1 : preview.rows.some(r=>r.step===first))
    assert.doesNotMatch(preview.markdown,/PRIVATE|6 ms|Duration/)
    assert.match(excerpt(safe,{times:true}).markdown,/6 ms/)
    assert.equal(excerpt(safe,{all:true}).rows.length,20)
    assert.match(excerpt(safe,{example:true}).markdown,/synthetic example/)
  }
  assert.throws(()=>prepareReport([]))
  assert.throws(()=>prepareReport([{source:'Playwright'}]))
})

test('CLI checks and the bundled skill consume native ZIP input offline',()=>{
  const r=inspect('bin/cua-devtools.js','check','examples/playwright.zip','--json')
  assert.equal(r.status,1,r.stderr)
  assert.equal(JSON.parse(r.stdout)[0].steps[4].checkPassed,false)
  const s=inspect('skills/debug-computer-use/scripts/inspect.mjs','examples/playwright.zip')
  assert.equal(s.status,0,s.stderr)
  const summary=JSON.parse(s.stdout)
  assert.equal(summary.focus.step,5)
  assert.equal(summary.focus.status,'failed')
  assert.doesNotMatch(s.stdout,/856|555|#test|Playwright assertion/)
})

test('a failed repeated click reports the call error first',()=>{
  const trace=normalize([options(),
    before(1,'mouseClick',1,{x:10,y:20}),after(1,2),
    before(2,'mouseClick',3,{x:10,y:20}),after(2,4,{message:'private_error'})])
  const {markdown}=excerpt(prepareReport(trace))
  assert.match(markdown,/\| 2 \| Click \| Call error \| Failed \|/)
})
