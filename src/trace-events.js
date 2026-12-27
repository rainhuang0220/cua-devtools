import { VERSION, isClick } from './analyze.js'

// Different streams may describe the same assertion. Playwright's runner
// identifies an assertion result. A library API return only describes a call.
const methods = new Map([
  ['open', 'goto reload goBack goForward'],
  ['click', 'mouseClick click tap touchscreenTap'],
  ['double_click', 'dblclick mouseDblclick'],
  ['type', 'fill type pressSequentially keyboardType keyboardInsertText'],
  ['key', 'press keyboardPress keyboardDown keyboardUp'],
  ['focus', 'focus blur'], ['move', 'mouseMove'], ['drag', 'dragAndDrop dragTo'],
  ['scroll', 'mouseWheel scrollIntoViewIfNeeded'],
  ['wait', 'waitForTimeout waitForSelector waitForFunction waitForLoadState'],
  ['observe', 'screenshot isVisible isHidden isChecked inputValue innerText textContent'],
  ['action', 'check uncheck selectOption setInputFiles hover mouseUp mouseDown'],
  ['verify', 'expect']
].flatMap(([type,names])=>names.split(' ').map(name=>[name,type])))

// Expressions are compiler-defined method codes. Never import the matcher
// arguments, assertion title, selector, source location or expected value.
const checks = new Map([
  ['to.have.text','Text check'],['to.have.value','Value check'],
  ['to.have.count','Count check'],['to.be.visible','Visibility check'],
  ['to.be.hidden','Visibility check'],['to.be.checked','Checkbox check'],
  ['to.be.enabled','Enabled check'],['to.be.disabled','Enabled check'],
  ['to.have.url','URL check'],['to.have.title','Title check']
])

const validTime = n => Number.isFinite(n) && n>=0 && n<=Number.MAX_SAFE_INTEGER
const id = key=>typeof key==='string' && key.length>0 && key.length<=256
const valid = ok=>{ if(!ok) throw new Error('Malformed Playwright event stream.') }
const point = p=>p && Number.isFinite(p.x) && Number.isFinite(p.y) ? [p.x,p.y] : undefined
function start(e,runner,context) {
  valid(id(e.callId) && validTime(e.startTime) && typeof e.method==='string')
  const assertion=runner && e.class==='Test' && e.method==='expect'
  let action=runner ? (assertion?'verify':null) : methods.get(e.method)
  const params=e.params||{}
  if(action==='click') {
    if (params.button==='right') action='right_click'
    else if (params.clickCount===2) action='double_click'
  }
  const step = {action,atMs:e.startTime,via:runner?'Test runner':'Browser stream '+context}
  if (isClick(action) || action==='move') step.point=point(params)
  if (action==='verify' && !runner) step.label=checks.get(params.expression)
  if (params.trial===true) step.dryRun=true
  return {step,assertion,runner,ended:false,callId:e.callId}
}

function end(call,e) {
  const {step,assertion,runner}=call
  valid(!call.ended && validTime(e.endTime) && e.endTime>=step.atMs)
  call.ended=true
  step.ms=Number((e.endTime-step.atMs).toFixed(3))
  const failed=e.error!=null
  if (assertion) {
    step.label='Test assertion'
    step.check={name:'Playwright assertion',pass:!failed}
    return
  }
  if(runner) return
  if (!step.action && failed) {
    step.action='action'
    step.label='Other browser call'
  }
  if (failed) delete step.dryRun
  if (isClick(step.action) || step.action==='move') step.point=point(e.point)||step.point
  step.ok=!failed
}

export function playwrightTimeline() {
  let eventCount=0, contexts=0, runnerError=false, runners=0
  const calls=[]
  const runnerChecks=new Map()

  function add(records) {
    let runner
    let stream=0
    const active = new Map()
    for (const e of records) {
      if (++eventCount>100000) throw new Error('Too many events in Playwright trace.')
      valid(e && typeof e.type==='string')
      if (runner===undefined) {
        if(e.type!=='context-options' || ![8,9,10].includes(e.version) ||
          !['testRunner','library'].includes(e.origin))
          throw new Error('Expected a Playwright event stream from trace schema 8, 9 or 10.')
        runner=e.origin==='testRunner'
        if (runner) {
          if(++runners>1) throw new Error('Select a single Playwright test run.')
        } else stream=++contexts
        continue
      }
      valid(e.type!=='context-options')
      if (runner && e.type==='error') runnerError=true
      if (e.type==='before' || e.type==='action') {
        const call=start(e,runner,stream)
        valid(!active.has(e.callId))
        active.set(e.callId,call)
        if (call.assertion) runnerChecks.set(e.callId,call)
        calls.push(call)
        if (e.type==='action') end(call,e)
      }
      if (e.type==='after' || e.type==='input') {
        const call=active.get(e.callId)
        valid(call && !call.ended)
        if(e.type==='after') end(call,e)
        else if (isClick(call.step.action) || call.step.action==='move') {
          // This is Playwright's chosen point, never a DOM event receipt.
          call.step.point=point(e.point)||call.step.point
        }
      }
    }
  }

  function finish() {
    const steps=[]
    for (const {step,runner,assertion,callId,ended} of calls) {
      if (runner && !assertion) continue
      if (step.action==='verify' && !runner && runnerChecks.has(callId)) {
        const paired=runnerChecks.get(callId).step
        if (step.label && paired.check) paired.label=paired.check.name=step.label
        continue
      }
      if (!step.action) continue
      if (!ended) step.detail='Call result missing'
      if (step.action==='verify' && !runner) step.label ||= 'Library check request'
      if (step.point) step.detail=ended?'Requested point only':'Point requested, result missing'
      steps.push(step)
    }
    steps.sort((a,b)=>a.atMs-b.atMs)
    const start=steps[0]?.atMs||0
    for (const s of steps) s.atMs=Number((s.atMs-start).toFixed(3))
    if (runnerError && !steps.some(s=>s.ok===false || s.check?.pass===false))
      steps.push({action:'stop',label:'Test runner error',ok:false})
    if (!steps.length) throw new Error('No supported browser actions or test assertions in this Playwright trace.')
    return {format:VERSION,source:'Playwright trace',title:'Playwright · browser calls and assertions',steps}
  }
  return {add,finish}
}
