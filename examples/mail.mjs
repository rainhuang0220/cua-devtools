// Reproduce the failure using only a local page. No account, API call or mail service.
import { readFile, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { record } from 'cua-devtools/playwright'
import { markdown } from 'cua-devtools'

const base = new URL('./', import.meta.url)
const file = await readFile(new URL('mail.html', base), 'utf8')
let html = file
try {
  const font = await readFile(new URL('../node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2', base))
  html = html.replace('/* DEMO_FONT */', '@font-face{font-family:Geist;src:url(data:font/woff2;base64,' + font.toString('base64') + ')}')
} catch { /* Examples also work without a custom font. */ }

const browser = await chromium.launch({ channel: process.env.CUA_BROWSER || undefined })
const page = await browser.newPage({ viewport: { width: 1080, height: 648 } })
const check = (name, test) => ({ name, test })
async function run(mode) {
  await page.setContent(html)
  await page.evaluate(() => document.fonts.ready)
  const rec = record(page, { title: { miss: 'Send the launch brief', fixed: 'Send the launch brief · fixed', empty: 'Enter a recipient' }[mode], screenshots: true })
  await rec.click({ target: '#compose', label: 'Compose',
    check: check('Editor opened', () => page.isVisible('#editor')) })
  const recipient = 'mira@example.test'
  await rec.step({ action: 'type', label: 'Recipient' }, async () => {
    if (mode === 'empty') {
      // Emulate focus loss before dispatch. The keyboard call itself succeeds.
      await page.locator('#to').focus()
      await page.locator('#to').blur()
      await page.keyboard.type(recipient)
    } else await page.fill('#to', recipient)
  }, check('Recipient matches input', async () => await page.inputValue('#to') === recipient))
  if (mode !== 'empty') {
    const subject = 'Friday launch brief'
    await rec.step({ action: 'type', label: 'Subject' }, () => page.fill('#subject', subject),
      check('Subject matches input', async () => await page.inputValue('#subject') === subject))
    const body = 'Hi Mira,\n\nHere’s the final launch brief. All set for Friday!'
    await rec.step({ action: 'type', label: 'Message' }, () => page.fill('#message', body),
      check('Message matches input', async () => await page.inputValue('#message') === body))
    await rec.step({ action: 'action', label: 'Attach PDF' },
      () => page.evaluate(() => { document.getElementById('file').hidden = false }),
      check('Attachment visible', () => page.isVisible('#file')))
    await rec.click({
      target: '#send', label: 'Send',
      // Reproduce a stale coordinate. Removing this line clicks the target center.
      at: mode === 'miss' ? box => [box.x + box.width / 2 - 112, box.y + box.height / 2] : undefined,
      check: check('“Message sent” appeared', () => page.isVisible('#receipt'))
    })
  }
  rec.done(mode === 'empty' ? 'Recipient entered' : 'Email sent')
  const t = rec.trace()
  const output = mode + '.trace.json'
  await writeFile(output, JSON.stringify(t) + '\n', { mode: 0o600, flag: 'wx' })
  console.log(output + '\n' + markdown(t))
}

try {
  const mode = process.argv[2] || 'miss'
  if (!['miss', 'fixed', 'empty', 'all'].includes(mode)) throw new Error('Use miss, fixed, empty or all')
  for (const name of mode === 'all' ? ['miss', 'fixed', 'empty'] : [mode]) {
    await page.goto('about:blank')
    await run(name)
  }
} finally { await browser.close() }
