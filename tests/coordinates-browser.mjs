import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { presets, project } from '../web/coordinates/math.js'

const browser = await chromium.launch({channel:process.env.CUA_BROWSER || undefined})
const page = await browser.newPage({viewport:{width:1280,height:810}})
page.setDefaultTimeout(4500)
const errors=[],requests=[]
page.on('pageerror',e=>errors.push(e.message))
page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
// Keep the system clipboard untouched. Check the exact strings the app would write.
await page.addInitScript(() => Object.defineProperty(navigator,'clipboard',{
  value:{writeText:async text=>{window.testCopy=text}}
}))
const open = id => page.goto(new URL('../docs/coordinates/'+id+'index.html',import.meta.url).href)
const result = () => page.locator('#answer').innerText()
const copied = () => page.evaluate(()=>window.testCopy)
const widthOK = () => page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)
try {
  await open('')
  await page.waitForSelector('#surface')
  assert.equal(await result(),'(1584, 738)')
  await page.click('#copyPoint')
  assert.equal(await copied(),'1584, 738')
  for (const [key,p] of Object.entries(presets)) {
    await page.click('[data-preset="'+key+'"]')
    await page.click('[data-lang=python]')
    await page.click('#copyCode')
    const code=await copied()
    assert.equal(code,await page.locator('#resultCode').textContent())
    assert.doesNotMatch(code,/click\(|http:|https:|open\(/)
    const program=spawnSync(process.env.CUA_PYTHON||'python3',['-I','-'],{
      input:code+'\nimport json\nprint(json.dumps(point))\n',encoding:'utf8'
    })
    if (program.error?.code!=='ENOENT') {
      assert.equal(program.status,0,program.stderr)
      assert.deepEqual(JSON.parse(program.stdout),project(p).point)
    }
    await page.click('[data-lang=js]')
    assert.match(await page.locator('#resultCode').textContent(),/function mapPoint/)
  }
  await page.fill('#y','12')
  assert.equal(await result(),'—')
  assert.equal(await page.locator('#copyCode').isDisabled(),true)
  assert.ok(await page.locator('#path').isHidden())
  assert.match(await page.locator('#explanation').innerText(),/padding/)
  await page.click('#reset')
  await page.setInputFiles('#file','docs/preview.png')
  await page.waitForSelector('#clearImage')
  assert.ok(await page.locator('#surface .art svg').isHidden())
  assert.ok(await page.locator('#mapped img').isVisible())
  assert.equal(await result(),'(640, 400)')
  await page.fill('#ox','-1280')
  assert.equal(await result(),'(-640, 400)')
  const box = await page.locator('#surface').boundingBox()
  await page.mouse.click(box.x+box.width*.75,box.y+box.height*.25)
  assert.ok(Math.abs(Number(await page.inputValue('#x'))-960)<5)
  assert.ok(Math.abs(Number(await page.inputValue('#y'))-200)<5)
  const x=Number(await page.inputValue('#x'))
  await page.locator('#surface').press('ArrowLeft')
  assert.equal(Number(await page.inputValue('#x')),x-1)
  assert.ok(await page.locator('[data-preset=pad]').isHidden())
  await page.click('#reset')
  assert.equal(await result(),'(640, 400)')
  assert.ok(await page.locator('#mapped img').isVisible())
  await page.click('#clearImage')
  assert.ok(await page.locator('[data-preset=pad]').isVisible())
  assert.ok(await page.locator('#surface .art svg').isVisible())
  assert.equal(await page.locator('#surface img').getAttribute('src'),null)
  assert.equal(await page.locator('#file').inputValue(),'')
  for (const lang of ['', 'zh/']) {
    await open(lang)
    for (const width of [320,390,780,800,1024,1280]) {
      await page.setViewportSize({width,height:850})
      await page.click('[data-preset=pad]')
      assert.ok(await widthOK(),lang + ' page overflow at ' + width)
      if (width<=780) {
        assert.equal(await page.locator('#mobilePoint').innerText(),await result())
        assert.ok(await page.locator('#jump').isVisible())
      }
    }
  }
  assert.deepEqual(errors,[])
  assert.deepEqual(requests,[])
  console.log('PASS coordinate mapper · browser input, local image, copy, bounds, 5 presets, 2 languages, 6 widths, no network calls')
}finally{await browser.close()}
