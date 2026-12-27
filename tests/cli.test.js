import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
const exec = (args,input) => spawnSync(process.execPath,['bin/cua-devtools.js',...args],{
  encoding:'utf8', cwd:fileURLToPath(new URL('..',import.meta.url)), input
})
test('invalid input is distinguishable from a failed check', () => {
  assert.equal(exec(['check','-'],'not a trace').status,2)
  assert.equal(exec(['check','examples/minimal.json']).status,1)
  assert.equal(exec(['check','examples/freefall.json']).status,0)
  assert.equal(exec(['check','examples/freefall.json','--strict']).status,1)
  assert.equal(exec(['check','--bogus']).status,2)
})
test('stdin, machine output and Markdown', () => {
  const s = readFileSync(new URL('../examples/minimal.json',import.meta.url),'utf8')
  const result = exec(['check','-','--json'],s)
  assert.equal(result.status,1)
  assert.equal(JSON.parse(result.stdout)[0].counts.failed,1)
  assert.match(exec(['report','-'],s).stdout,/112 px from center/)
})
test('private HTML is non-overwriting and embedded JSON cannot break out of its script tag', () => {
  const path = join(mkdtempSync(join(tmpdir(),'cua-test-')),'out.html')
  const input = JSON.stringify({format:'cua-devtools/v1',title:'</script><img src=x> $&',
    steps:[{action:'type',label:"$'"}]})
  const args = ['view','-','--no-open','--out',path]
  assert.equal(exec(args,input).status,0)
  assert.equal(exec(args,input).status,2)
  const html = readFileSync(path,'utf8')
  if(process.platform!=='win32') assert.equal(statSync(path).mode & 0o777,0o600)
  assert.ok(!html.includes('</script><img src=x>'))
  const json = html.split('id="embedded">')[1].split('</script>')[0]
  assert.equal(JSON.parse(json)[0].title,JSON.parse(input).title)
})

test('doctor opens the local test without starting a server', () => {
  const result = exec(['doctor','--no-open'])
  assert.equal(result.status,0)
  assert.match(result.stdout.trim(),/^file:.*index\.html#check$/)
})

test('a two-run report never confuses array indexes with analysis, and link export is explicit', () => {
  const sample = JSON.parse(readFileSync(new URL('../examples/minimal.json',import.meta.url),'utf8'))
  const both = JSON.stringify([sample,sample])
  const report = exec(['report','-'],both)
  assert.equal(report.status,0)
  assert.equal(report.stdout.split('## Computer-use trace').length,3)
  const result = exec(['report','-','--link'],both)
  assert.equal(result.status,0)
  assert.equal(result.stdout.trim().split('\n').length,2)
  assert.match(result.stdout,/#report=r1\./)
  assert.doesNotMatch(result.stdout,/Keep shopping|Checkout/)
  assert.match(result.stderr,/Anyone/)
})
