import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, symlinkSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { calibrationTrace, targets } from '../src/calibration.js'
import { parse } from '../src/parse.js'
import { analyze, VERSION } from '../src/analyze.js'

const script = resolve('skills/debug-computer-use/scripts/inspect.mjs')
const call = (...args) => spawnSync(process.execPath,[script,...args],{encoding:'utf8',timeout:6000})
function inspect(...args) {
  const proc = call(...args)
  assert.equal(proc.status,0,proc.stderr)
  assert.equal(proc.stderr,'')
  return JSON.parse(proc.stdout)
}

function file(t, data) {
  const dir = mkdtempSync(join(tmpdir(),'cua skill-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const trace = join(dir,'private-run.json')
  writeFileSync(trace,typeof data==='string'?data:JSON.stringify(data),{flag:'wx',mode:0o600})
  return {trace,dir}
}

test('the standalone skill reader agrees with the analyzer across adapters',()=>{
  for (const name of ['minimal.json','freefall.json','freefall-run.jsonl','deskdive.jsonl','responses.jsonl','messages.json']) {
    const filename = 'examples/'+name
    const [trace] = parse(readFileSync(filename,'utf8'))
    const {counts,focus} = analyze(trace)
    const result = inspect(filename)
    assert.equal(result.source,trace.source)
    assert.deepEqual(result.counts,counts)
    assert.equal(result.focus.step,focus+1)
    if (name==='minimal.json') {
      assert.deepEqual(result.focus.fromCenterPx,{x:-112,y:0,distance:112})
      assert.equal(result.focus.toolOk,true)
      assert.equal(result.focus.checkPassed,false)
      assert.deepEqual(result.lastStep.codes,['claim'])
    }
    if (name==='responses.jsonl') {
      assert.equal(result.focus.requestRecorded,true)
      assert.equal(result.focus.landingRecorded,false)
      assert.equal(result.focus.fromCenterPx,undefined)
    }
  }
})

test('failure, last check and most recent action remain separate across retries and sessions',t=>{
  const run = steps => ({format:VERSION,steps})
  const {trace} = file(t,[
    run([{action:'observe'}]),
    run([{action:'click',point:[10,20]}]),
    run([{action:'click',onTarget:false,ok:true},{action:'click',check:{pass:true}},{action:'done'}])
  ])
  const summary = inspect(trace)
  assert.equal(summary.runs,3)
  assert.equal(summary.runsWithFailures,1)
  assert.equal(summary.selectedRun,3)
  assert.deepEqual(summary.focus.codes,['covered'])
  assert.equal(summary.lastCheck.step,2)
  assert.equal(summary.lastCheck.status,'verified')
  assert.equal(summary.lastStep.action,'done')
  assert.equal(inspect(trace,'2').focus.status,'unverified')
  assert.equal(inspect(trace,'1').lastCheck,null)
  for (const choice of ['0','4','2.5','1e0']) assert.equal(call(trace,choice).status,2)
})

test('the skill emits bounded structural data, even for large traces and untrusted labels',t=>{
  const secret = 'PRIVATE_do_not_echo'
  const run = {format:VERSION,title:secret,source:secret,frames:{s:'data:image/png;base64,SEVMTE8='},
    steps:Array.from({length:700},()=>({action:'type',before:'s',label:secret,detail:secret,hit:secret,
      landed:[819203,74219],point:[819203,74219],check:{name:secret,pass:false}}))}
  const {dir,trace} = file(t,run)
  const before = readFileSync(trace)
  const result = call(trace)
  assert.equal(result.status,0)
  assert.equal(JSON.parse(result.stdout).counts.failed,700)
  assert.doesNotMatch(result.stdout+result.stderr,/PRIVATE|private-run|SEVMTE8|819203|74219/)
  assert.ok(result.stdout.length<2000)
  assert.deepEqual(readFileSync(trace),before)
  assert.deepEqual(readdirSync(dir),['private-run.json'])
})

test('the reader rejects non-files, malformed data and extra arguments without echoing them',t=>{
  const {trace,dir} = file(t,'{"PRIVATE_EXAMPLE":invalid}')
  const requests = [[trace],[dir],[trace+'.missing'],[trace,'1','extra'],[]]
  if(process.platform!=='win32'){
    const link=join(dir,'symlink.json')
    symlinkSync(resolve('examples/minimal.json'),link)
    requests.push([link])
  }
  for(const args of requests){
    const result = call(...args)
    assert.equal(result.status,2)
    assert.equal(result.stdout,'')
    assert.doesNotMatch(result.stderr,/PRIVATE_EXAMPLE|private-run|symlink|missing|extra/)
  }
})

test('the skill preserves the calibration example flag and holdout residuals',t=>{
  const screen={width:800,height:400}
  const {trace} = file(t,calibrationTrace(screen,targets(screen).map(([x,y])=>[x+87,y-18]),true))
  const r = inspect(trace)
  assert.equal(r.calibration.kind,'shift')
  assert.equal(r.calibration.example,true)
  assert.equal(r.calibration.holdoutMax,0)
  assert.deepEqual(r.calibration.offset,[87,-18])
})
