import { test } from 'node:test'
import assert from 'node:assert/strict'
import { copyFile, mkdir, mkdtemp, readFile, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const action = fileURLToPath(new URL('../action/report.mjs', import.meta.url))
const sample = new URL('../examples/playwright.zip', import.meta.url)

async function sandbox(t) {
  const dir = await mkdtemp(join(tmpdir(), 'cua-action-'))
  t.after(() => rm(dir, {recursive:true, force:true}))
  const workspace = join(dir,'workspace')
  await mkdir(workspace)
  async function fixture(name) {
    const path = join(workspace,name)
    await mkdir(dirname(path),{recursive:true})
    await copyFile(sample,path)
    return path
  }
  async function run(path='') {
    const summary = join(dir,'summary.md'), output = join(dir,'output')
    await writeFile(summary,'previous\n')
    await writeFile(output,'')
    // Like a remote action, launch outside its source directory.
    const p = spawnSync(process.execPath,[action],{
      cwd:workspace, timeout:10000, encoding:'utf8',
      env:{...process.env, GITHUB_WORKSPACE:workspace, INPUT_PATH:path,
        GITHUB_STEP_SUMMARY:summary, GITHUB_OUTPUT:output}
    })
    assert.equal(p.status,0,p.stdout + p.stderr)
    const markdown = await readFile(summary,'utf8')
    const values = await readFile(output,'utf8')
    assert.match(markdown,/^previous\n/)
    assert.doesNotMatch(markdown + values + p.stdout + p.stderr,
      /private_|#test|Synthetic check|856|555|Duration| ms\b|\.spec\.|::warning/)
    return {markdown, outputs:Object.fromEntries(values.trim().split('\n').map(s=>s.split('=')))}
  }
  return {dir,workspace,fixture,run}
}

test('the action locates nested traces, excludes unrelated ZIPs and isolates bad files',async t=>{
  const {fixture,workspace,run} = await sandbox(t)
  await fixture('test-results/private_title/trace.zip')
  await fixture('test-results/private_title/other.zip')
  await writeFile(join(workspace,'test-results/trace.zip'),'{"source":"Playwright trace","title":"private_data"}')
  const {markdown,outputs} = await run()
  assert.deepEqual(outputs,{traces:'1',failures:'1',skipped:'1',limited:'false'})
  assert.match(markdown,/First recorded failure at step \*\*5\*\*/)
  assert.match(markdown,/\| 5 \| Verify \| Assertion failed \| Failed \|/)
  assert.match(markdown,/\| 3 \| Click \| Call returned \| Unverified \|/)
  assert.equal((await run('test-results/private_title/other.zip')).outputs.traces,'1')
})

test('missing, oversized and unsupported archives cannot manufacture a passing result',async t=>{
  const {fixture,run} = await sandbox(t)
  const empty=await run()
  assert.equal(empty.outputs.traces,'0')
  assert.match(empty.markdown,/No .*trace/i)
  const zip=await fixture('private_oversize.zip')
  await truncate(zip,64*1024*1024+1)
  for(const data of [null,Buffer.from('PK\x03\x04private_bad'),Buffer.from('private_text')]){
    if(data) await writeFile(zip,data)
    const {outputs,markdown}=await run('private_oversize.zip')
    assert.equal(outputs.skipped,'1')
    assert.equal(outputs.traces,'0')
    assert.doesNotMatch(markdown,/passed|verified/i)
  }
})

test('the action does not follow links or accept paths outside the workspace',async t=>{
  const {workspace,dir,run,fixture} = await sandbox(t)
  const path=await fixture('private_inner/trace.zip')
  await copyFile(sample,join(dir,'private_outer.zip'))
  await mkdir(join(workspace,'test-results'))
  await symlink(dirname(path),join(workspace,'test-results/private_dir'),'junction')
  await symlink(path,join(workspace,'test-results/trace.zip'))
  for(const name of ['','test-results/trace.zip','test-results/private_dir/trace.zip',
    '../private_outer.zip',join(dir,'private_outer.zip')]) {
    const {outputs,markdown}=await run(name)
    assert.equal(outputs.traces,'0')
    assert.doesNotMatch(markdown,/Assertion failed/)
  }
})

test('large suites disclose truncation and cap the number of tables',async t=>{
  const {fixture,run} = await sandbox(t)
  for(let i=0;i<21;i++) await fixture('test-results/private_'+i+'/trace.zip')
  const {outputs,markdown}=await run()
  assert.equal(outputs.traces,'20')
  assert.equal(outputs.failures,'20')
  assert.equal(outputs.limited,'true')
  assert.match(markdown,/limit/i)
  assert.equal(markdown.match(/Assertion failed/g).length,3)
})

test('the documented summary is the exact output for the example',async t=>{
  const {fixture,run}=await sandbox(t)
  await fixture('examples/playwright.zip')
  const {markdown}=await run('examples/playwright.zip')
  const guide=await readFile(new URL('../docs/github-actions.md',import.meta.url),'utf8')
  const example=guide.split('<!-- example-start -->\n')[1].split('<!-- example-end -->')[0]
  assert.equal(markdown,'previous\n'+example)
})
