import { chromium } from 'playwright'

const browser = await chromium.launch({channel:process.env.CUA_BROWSER || undefined})
try {
  const page = await browser.newPage({viewport:{width:1280,height:835},locale:'en-US'})
  await page.goto(new URL('../docs/coordinates/index.html',import.meta.url).href)
  await page.evaluate(()=>document.fonts.ready)
  await page.waitForSelector('#answer')
  await page.screenshot({path:'docs/coordinates/preview.png'})
} finally { await browser.close() }
