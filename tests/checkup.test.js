import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCheckup } from '../src/checkup.js'
import { normalize } from '../src/parse.js'
import { analyze, markdown } from '../src/analyze.js'
const target = {x:100,y:100,width:44,height:44}
const press = (check,recipient,x = 122) => check.click({target,recipient,landed:[x,122],elapsed:42})

test('the local test preserves a miss even after recovery', () => {
  const c = createCheckup(820,420)
  press(c,'Background',10)
  assert.equal(c.summary().next,'A')
  press(c,'A')
  press(c,'B',125)
  press(c,'C',121)
  c.finish({matches:true})
  const run = normalize(c.trace())[0]
  assert.deepEqual(analyze(run).rows.map(r=>r.status),['failed','verified','verified','verified','verified'])
  assert.equal(c.summary().median,2)
  assert.equal(c.summary().misses,1)
  assert.equal(analyze(run).rows[0].delta.dx,-112)
})
test('keyboard invocations never get invented click positions', () => {
  const c = createCheckup(400,400)
  for(const recipient of ['A','B','C']) c.click({target,recipient})
  c.finish({matches:true})
  assert.equal(c.summary().measured,0)
  assert.equal(c.summary().median,null)
  assert.equal(analyze(c.trace()).counts.verified,4)
  assert.doesNotMatch(markdown(c.trace()),/px from center/)
})
test('ending early records incomplete sequence and input check. Only booleans are accepted', () => {
  const c = createCheckup(400,400)
  assert.throws(()=>c.finish({matches:'private'}))
  c.finish({matches:false,value:'private'})
  press(c,'A')
  c.finish({matches:true})
  assert.equal(analyze(c.trace()).counts.failed,2)
  assert.doesNotMatch(JSON.stringify(c.trace()),/private/)
})
