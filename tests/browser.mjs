import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { record, parse } from 'cua-devtools'
import { mkdtemp, readFile, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const browser = await chromium.launch({ channel:process.env.CUA_BROWSER || undefined })
const errors = []
const calls = []
const p = await browser.newPage({ viewport:{width:1280,height:800},locale:'en-US' })
p.setDefaultTimeout(5000)
p.on('pageerror', e=>errors.push(e.message))
p.on('request',r=>{if(/^https?:/.test(r.url())) calls.push(r.url().split('?')[0])})
const url = new URL('../docs/index.html',import.meta.url).href
const click = selector => p.locator(selector).click()
const displayed = n => p.waitForSelector('#frame[data-step="' + n + '"] img')
const text = selector => p.locator(selector).innerText()
const dir = await mkdtemp(join(tmpdir(),'cua-browser-test-'))
try {
  await p.goto(url)
  await displayed(6)
  assert.ok(await p.locator('#frame img').evaluate(img=>img.complete && img.naturalWidth===1080))
  assert.match(await text('#inspection'),/112 px left/)
  assert.match(await text('#inspection'),/Save draft/)
  assert.match(await text('#inspection'),/Fail/)
  await click('[data-mode=diff]')
  await p.waitForSelector('#frame canvas')
  assert.match(await text('.frameNote'),/pixels changed/)
  await p.keyboard.press('1')
  await displayed(6)
  await click('#swap')
  await p.waitForSelector('#frame[data-step="6"] img')
  assert.match(await text('#inspection'),/Right on target/)
  assert.match(await text('#inspection'),/Pass/)
  await click('#choose')
  await click('[data-demo=empty]')
  await displayed(2)
  assert.match(await text('#inspection'),/stayed empty/)
  await click('#next')
  assert.match(await text('#inspection'),/Unverified completion/)
  await click('#play')
  await p.waitForSelector('#frame[data-step="1"] img')
  await click('#play')
  await click('#lang')
  assert.match(await text('#open'),/打开记录/)
  await click('#lang')
  await click('#expand')
  assert.ok(await p.locator('body').evaluate(el=>el.classList.contains('focus')))
  await p.keyboard.press('Escape')
  await p.locator('#file').setInputFiles('examples/freefall.json')
  await p.waitForSelector('.clockChart')
  assert.match(await text('#inspection'),/Repeated click/)
  await p.locator('#file').setInputFiles('examples/deskdive.jsonl')
  await p.waitForSelector('#frame[data-step="3"] .empty')
  assert.match(await text('#inspection'),/blocked/i)
  await p.setViewportSize({width:390,height:844})
  await click('#brand')
  await displayed(6)
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await click('#report')
  assert.doesNotMatch(await p.locator('#preview').inputValue(),/mira|Send|launch|856|968|save draft|image\/jpeg/i)
  const download = p.waitForEvent('download')
  await click('#download')
  assert.equal((await download).suggestedFilename(),'cua-report.md')
  await p.keyboard.press('Escape')
  await p.locator('#file').setInputFiles({name:'untrusted.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({
    format:'cua-devtools/v1', title:'</script><img src="https://example.invalid/escaped">',
    steps:[{action:'type',label:'<svg onload="window.injected=true">',check:{name:'secret-test',pass:false}}]
  }))})
  await p.waitForFunction(()=>document.querySelector('#choose').innerText.includes('example.invalid'))
  assert.equal(await p.locator('#choose img').count(),0)
  assert.equal(await p.evaluate(()=>window.injected),undefined)
  await click('#report')
  assert.doesNotMatch(await p.locator('#preview').inputValue(),/example.invalid|injected|secret-test/)
  assert.deepEqual(calls,[])
  assert.deepEqual(errors,[])
  console.log('PASS viewer · frames, diff, compare, timeline, i18n, imports, mobile, export, no HTTP requests')

  const page = await browser.newPage({viewport:{width:700,height:450}})
  await page.setContent('<button style="position:absolute;left:50px;top:200px;width:100px;height:40px" data-cua-label="Left">Left</button>' +
    '<button id="right" style="position:absolute;left:162px;top:200px;width:100px;height:40px" onclick="this.disabled=true">Right</button>')
  const r = record(page)
  const check = {name:'button disabled',test:()=>page.isDisabled('#right')}
  await r.click({target:'#right',at:[100,220],label:'Right',check})
  await r.click({target:'#right',label:'Right',check})
  const [miss, fixed] = r.result().rows
  assert.equal(miss.delta.distance,112)
  assert.equal(miss.step.ok,true)
  assert.equal(miss.step.check.pass,false)
  assert.equal(miss.step.hit,'Left')
  assert.equal(fixed.status,'verified')
  assert.equal(Object.keys(r.trace().frames).length,0)
  const file = join(dir,'saved.json')
  await r.save(file)
  await assert.rejects(r.save(file),{code:'EEXIST'})
  assert.equal(parse(await readFile(file,'utf8'))[0].steps.length,2)
  const error = new Error('never include this text')
  await assert.rejects(r.step({action:'type'},()=>{throw error}), e=>e===error)
  assert.equal(r.result().rows.at(-1).status,'failed')
  assert.doesNotMatch(JSON.stringify(r.trace()),/never include/)
  console.log('PASS Playwright · trusted click, 112 px miss, successful retry, no screenshots by default, raised errors')

  execFileSync(process.execPath,[fileURLToPath(new URL('../examples/mail.mjs',import.meta.url)),'all'],{cwd:dir})
  for (const [name,n] of [['miss',6],['fixed',6],['empty',2]]) {
    const file = join(dir,name+'.trace.json')
    const html = join(dir,name+'.html')
    assert.ok((await stat(file)).size>10_000)
    execFileSync(process.execPath,['bin/cua-devtools.js','view',file,'--out',html,'--no-open'],{stdio:'pipe'})
    await p.goto(new URL('file://' + (process.platform==='win32'?'/':'') + html.replaceAll('\\','/')).href)
    await p.waitForSelector('#frame img')
    const t = parse(await readFile(file,'utf8'))[0]
    assert.equal(t.steps[n-1].check.pass, name==='fixed')
    if(name==='miss') assert.equal(t.steps[5].hit,'Save draft')
  }
  assert.deepEqual(calls,[])
  assert.deepEqual(errors,[])
  console.log('PASS real scripted recordings → CLI → standalone HTML · missed click, corrected click, lost input')
} finally { await browser.close() }
