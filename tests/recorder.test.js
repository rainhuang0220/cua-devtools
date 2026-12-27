import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { record, parse, safeSummary, markdown } from '../src/index.js'
import { encodeReport, decodeReport } from '../src/share.js'

function example() {
  return record({ viewportSize: () => ({ width: 100, height: 50 }) })
}

test('a thrown check preserves the successful tool return and fails CI without leaking the error', async () => {
  const r = example()
  const secret = 'private failure detail'
  const error = new Error(secret)
  let executions = 0
  await assert.rejects(r.step({action:'type'}, () => ++executions, {
    test: async () => { throw error }
  }), e => e === error)
  assert.equal(executions,1)
  r.done()
  const trace = r.trace()
  assert.equal(trace.steps[0].ok,true)
  assert.equal(trace.steps[0].check,undefined)
  assert.equal(trace.steps[0].checkError,true)
  assert.doesNotMatch(JSON.stringify(trace),new RegExp(secret))
  const summary = safeSummary(trace)
  assert.equal(summary.counts.failed,1)
  assert.equal(summary.counts.unverified,1)
  assert.deepEqual(summary.steps[0].codes,['check_error'])
  assert.match(markdown(trace),/State check errored/)
  const decoded = decodeReport(encodeReport(trace))
  assert.deepEqual(decoded.analysis.rows[0].codes,['check_error'])
  assert.equal(decoded.trace.steps[0].checkError,true)
  const cli = spawnSync(process.execPath,['bin/cua-devtools.js','check','-'],{
    input:JSON.stringify(trace),encoding:'utf8'
  })
  assert.equal(cli.status,1)
  assert.match(cli.stdout,/check_error/)
})

test('invalid check results are errors, distinct from an explicit false result', async () => {
  const r = example()
  await assert.rejects(r.step({action:'type'}, () => {}, {test: () => 'yes'}), /true or false/)
  await r.step({action:'type'}, () => 0, {test: value => !!value})
  assert.deepEqual(r.result().rows.map(row => row.codes),[['check_error'],['mismatch']])
  const invalid = {format:'cua-devtools/v1',steps:[{action:'type',checkError:true,check:{pass:true}}]}
  assert.throws(() => parse(JSON.stringify(invalid)),/check/)
})
