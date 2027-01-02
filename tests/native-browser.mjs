import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { analyze, parseFileBytes } from '../src/index.js'

const dir = await mkdtemp(join(tmpdir(),'cua-native-'))
const local = new URL('../docs/index.html',import.meta.url).href
const fixture = await readFile('examples/playwright.zip')
const browser = await chromium.launch({channel: process.env.CUA_BROWSER||undefined})
const errors=[], requests=[]

// Generate an actual Playwright Test trace. All files and the expected failed
// assertion are confined to a new project with an explicit output directory.
async function testArchive() {
  const out=join(dir,'output')
  const config=join(dir,'playwright.config.mjs')
  await writeFile(join(dir,'package.json'),'{"name":"cua-native-test","private":true,"type":"module"}')
  await writeFile(config,'export default { testDir:".", use:{trace:"on",channel:process.env.CUA_BROWSER||undefined}, workers:1, retries:0 }')
  const spec = [
    'import { test, expect } from '+JSON.stringify(import.meta.resolve('playwright/test')),
    "test('private_test_title',async({page})=>{",
    "  await page.setContent('<input id=private_field><button onclick=this.textContent=1>Save</button>')",
    "  await page.fill('#private_field','private_text')",
    "  await page.getByRole('button').click()",
    "  await expect(page.getByRole('button')).toHaveText('1')",
    "  await expect(page.locator('#private_field')).toHaveValue('private_text')",
    "  await expect.soft(page.getByRole('button')).toHaveText('private_expected',{timeout:150})",
    "})"
  ].join('\n')
  await writeFile(join(dir,'test.spec.mjs'),spec)
  const cmd = fileURLToPath(new URL('./cli.js',import.meta.resolve('playwright/package.json')))
  const trial=spawnSync(process.execPath,[cmd,'test','--config',config,'--output',out,'--reporter=list'],{
    cwd:dir,timeout:40000,encoding:'utf8'
  })
  assert.equal(trial.status,1,trial.stderr+trial.stdout)
  assert.match(trial.stdout,/private_expected/)
  const traces=(await readdir(out,{recursive:true})).filter(f=>f.endsWith('trace.zip'))
  assert.equal(traces.length,1,trial.stderr+trial.stdout)
  return join(out,traces[0])
}

try {
  const file=await testArchive()
  // Exercise the Action against real archives in a workspace separate
  // from the action itself. A library trace without checks must not mask
  // the subsequent runner assertion or be counted as an extra failure.
  const results=join(dir,'output')
  const summary=join(dir,'summary.md'), outputs=join(dir,'counts.txt')
  const context=await browser.newContext()
  await context.tracing.start({screenshots:true,snapshots:true})
  const form=await context.newPage()
  await form.setContent('<input id="private_field">')
  await form.fill('#private_field','private_value')
  const standalone=join(results,'trace.zip')
  await context.tracing.stop({path:standalone})
  await context.close()
  async function runAction(path) {
    await writeFile(summary,'')
    await writeFile(outputs,'')
    execFileSync(process.execPath,['action/report.mjs'],{stdio:'pipe',env:{
      ...process.env, GITHUB_WORKSPACE:dir, INPUT_PATH:path,
      GITHUB_STEP_SUMMARY:summary, GITHUB_OUTPUT:outputs
    }})
    const text=await readFile(summary,'utf8')
    assert.doesNotMatch(text,/private_|test\.spec|Duration| ms|selector|trace\.zip|https?:/)
    return {text,counts:await readFile(outputs,'utf8')}
  }
  const only=await runAction('output/trace.zip')
  assert.match(only.text,/No failure identified/)
  assert.match(only.text,/Type \| Call returned \| Unverified/)
  const both=await runAction('output')
  assert.equal(both.counts,'traces=2\nfailures=1\nskipped=0\nlimited=false\n')
  assert.match(both.text,/First recorded failure at step \*\*5\*\*/)
  assert.equal((both.text.match(/### Trace /g)||[]).length,1)
  console.log('PASS Action · library-only and failing Playwright Test archives, failure selection, private data omitted')
  const [trace]=await parseFileBytes(await readFile(file))
  assert.deepEqual(trace.steps.map(s=>s.action),['type','click','verify','verify','verify'])
  assert.deepEqual(trace.steps.slice(2).map(s=>s.check.pass),[true,true,false])
  assert.ok(trace.steps[1].point)
  assert.equal(trace.steps[1].landed,undefined)
  assert.deepEqual(analyze(trace).counts,{failed:1,verified:2,unverified:2,warning:0,info:0})
  assert.doesNotMatch(JSON.stringify(trace),/private_|test\.spec|page@|\.jpeg|\.png|\.html|stack|attachments/)
  const html=join(dir,'output.html')
  execFileSync(process.execPath,['bin/cua-devtools.js','view',file,'--out',html,'--no-open'],{stdio:'pipe'})
  assert.doesNotMatch(await readFile(html,'utf8'),/private_test_title|private_field|private_text|private_expected|test\.spec\.mjs/)
  const page=await browser.newPage({viewport:{width:1280,height:810},locale:'en-US'})
  page.setDefaultTimeout(5000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
  await page.goto(local+'#playwright')
  await page.waitForSelector('.nativeRow')
  assert.match(await page.locator('#inspection').innerText(),/Assertion failed/)
  await page.click('#guide')
  const pick = await page.locator('#pick').boundingBox()
  assert.ok(pick && pick.y >= 0 && pick.y + pick.height <= 810, 'Open trace should be in view')
  const { version } = JSON.parse(await readFile('package.json','utf8'))
  const archiveName = 'cua-devtools-' + version + '.tgz'
  const downloads = 'https://github.com/rainhuang0220/cua-devtools/releases/download/v' + version
  assert.equal(await page.locator('#cliArchive').getAttribute('href'), downloads + '/' + archiveName)
  assert.equal(await page.innerText('#cliCommand'), 'npx --offline --yes --package=./' + archiveName + ' cua-devtools check run.json')
  const download = page.waitForEvent('download')
  await page.click('#example')
  const archive=await download
  assert.equal(archive.suggestedFilename(),'example-trace.zip')
  assert.ok(fixture.equals(await readFile(await archive.path())))
  // Follow the instruction in Quickstart without first dismissing the dialog.
  // The actual archive contains screenshots, source files and deflate-raw data.
  const buffer=await readFile(file)
  const transfer=await page.evaluateHandle(base64=>{
    const data=new DataTransfer()
    data.items.add(new File([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],'trace.zip',{type:'application/zip'}))
    return data
  },buffer.toString('base64'))
  await page.dispatchEvent('#modal .dialogBody','dragover',{dataTransfer:transfer})
  assert.ok(await page.locator('#modal.dropTarget').isVisible())
  await page.dispatchEvent('#modal .dialogBody','drop',{dataTransfer:transfer})
  assert.equal(await page.locator('#modal').isVisible(),false,'Quickstart should accept the trace')
  await page.waitForFunction(()=>document.querySelector('#choose').innerText.includes('Calls and assertions'))
  assert.equal(await page.locator('[data-call]').count(),5)
  assert.match(await page.locator('#inspection').innerText(),/Assertion failed/)
  await page.click('[data-call="1"]')
  assert.match(await page.locator('#inspection').innerText(),/Not recorded/)
  await page.click('#nextIssue')
  assert.equal(await page.locator('[data-call="4"]').getAttribute('aria-pressed'),'true')
  await page.click('#report')
  await page.dispatchEvent('#modal .dialogBody','drop',{dataTransfer:transfer})
  assert.ok(await page.locator('#preview').isVisible(),'Dropping a file must not replace a report')
  assert.doesNotMatch(await page.inputValue('#preview'),/private_|\.spec|selector|#private|https?:\/\/(?!github.com)/)
  await page.keyboard.press('Escape')
  await page.click('#brand')
  await page.dispatchEvent('body','dragover',{dataTransfer:transfer})
  assert.ok(await page.locator('#drop').isVisible())
  await page.dispatchEvent('body','drop',{dataTransfer:transfer})
  await page.waitForFunction(()=>document.querySelector('#choose').innerText.includes('Calls and assertions'))
  assert.ok(await page.locator('#drop').isHidden())
  await transfer.dispose()
  await page.click('#lang')
  assert.match(await page.locator('#inspection').innerText(),/断言失败/)
  for (const width of [320,390,768,1100,1280]) {
    await page.setViewportSize({width,height:800})
    assert.ok(await page.locator('.nativeInner').evaluate(el=>{
      const box=el.parentElement
      return el.scrollWidth<=box.clientWidth && el.scrollHeight<=box.clientHeight && document.documentElement.scrollWidth<=innerWidth
    }),'trace event list overflow at '+width)
  }
  await page.setInputFiles('#file',{name:'bad.zip',mimeType:'application/zip',buffer:buffer.subarray(0,40)})
  await page.waitForSelector('#toast')
  assert.match(await page.locator('#toast').innerText(),/Playwright/)
  assert.equal(await page.locator('[data-call]').count(),5)
  await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{
    value:{writeText:async value=>window.copied=value}
  }))
  for (const lang of ['','zh/']) {
    await page.goto(new URL('../docs/playwright/'+lang+'index.html',import.meta.url).href)
    await page.waitForSelector('#rows tr')
    assert.match(await page.inputValue('#code'),/synthetic example/)
    await page.setInputFiles('#file',file)
    await page.waitForSelector('#reset')
    await page.waitForSelector('#rows tr')
    await page.click('#asCode')
    const content=await page.inputValue('#code')
    const guide=page.getByRole('link',{name:lang?'用 GitHub Actions 自动生成报告':'Generate reports in GitHub Actions'})
    assert.equal(await guide.getAttribute('href'),'https://github.com/rainhuang0220/cua-devtools/blob/main/docs/github-actions.md')
    assert.equal(await guide.getAttribute('target'),'_blank')
    assert.doesNotMatch(content,/private_|test\.spec|synthetic|Duration| ms|github-actions\.md/)
    assert.match(content,/First recorded failure at step \*\*5\*\*/)
    await page.click('#times')
    const timed=await page.inputValue('#code')
    assert.match(timed,/Duration/)
    await page.click('#copy')
    assert.equal(await page.evaluate(()=>window.copied),timed)
    const wait=page.waitForEvent('download')
    await page.click('#save')
    const saved=await wait
    assert.equal(saved.suggestedFilename(),'playwright-report.md')
    assert.equal(await readFile(await saved.path(),'utf8'),timed)
    await page.click('#asTable')
    for(const width of [320,390,780,820,1280]){
      await page.setViewportSize({width,height:825})
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      assert.ok(await guide.isVisible())
    }
    const events=[{type:'context-options',origin:'library',version:9}]
    for(let i=1;i<=14;i++){
      events.push({type:'before',method:'click',callId:String(i),startTime:i},
        {type:'after',callId:String(i),endTime:i+.1,error:i===9?{message:'private_text'}:undefined})
    }
    await page.setInputFiles('#file',{name:'run.trace',mimeType:'text/plain',
      buffer:Buffer.from(events.map(e=>JSON.stringify(e)).join('\n'))})
    await page.waitForFunction(()=>document.querySelector('#rows').children.length===7)
    assert.match(await page.inputValue('#code'),/5–11 \/ 14/)
    assert.equal(await page.isChecked('#times'),false)
    await page.click('#all')
    assert.equal(await page.locator('#rows tr').count(),14)
    await page.setInputFiles('#file',{name:'bad.zip',mimeType:'application/zip',buffer:Buffer.from('PK broken')})
    await page.waitForSelector('#problem')
    assert.equal(await page.isDisabled('#copy'),true)
    assert.ok(await guide.isHidden())
    assert.equal(await page.inputValue('#code'),'')
    await page.click('#reset')
    assert.match(await page.inputValue('#code'),/synthetic example/)
  }
  console.log('PASS Playwright report · 2 languages, 5 widths, failure excerpt, whole run, timing opt-in, copy, save and reset')
  assert.deepEqual(errors,[])
  assert.deepEqual(requests,[])
  console.log('PASS Playwright Test trace.zip · drop, requests vs checks, no private strings, no network, standalone report')
} finally {
  await browser.close()
  await rm(dir,{recursive:true,force:true})
}
