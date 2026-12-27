import { writeFile } from 'node:fs/promises'
import { VERSION, analyze } from './analyze.js'
import { normalize } from './parse.js'

// Wrap one explicit action at a time. No global patches, persistent listeners,
// new browser connections, network interception, or collection of input values.
export function record(page, { title = 'Playwright run', screenshots = false, timeout = 3000 } = {}) {
  const frames = Object.create(null)
  const frameIds = new Map()
  const steps = []
  const start = performance.now()
  const trace = { format: VERSION, source: 'Playwright', title, steps, frames }
  let recording = false

  async function capture() {
    if (!screenshots) return
    const bytes = await page.screenshot({ type: 'jpeg', quality: 88, scale: 'css', timeout })
    const url = 'data:image/jpeg;base64,' + bytes.toString('base64')
    if (!frameIds.has(url)) {
      const id = 'frame' + (frameIds.size + 1)
      frames[id] = url
      frameIds.set(url, id)
    }
    return frameIds.get(url)
  }

  async function step(meta, execute, verify) {
    if (recording) throw new Error('Await the previous step before starting another.')
    if (typeof execute !== 'function') throw new TypeError('An action callback is required.')
    if (verify != null && typeof verify.test !== 'function') throw new TypeError('Expected a verification test function.')
    const view = page.viewportSize()
    if (view && !trace.screen) trace.screen = view
    if (view && (view.width !== trace.screen.width || view.height !== trace.screen.height))
      throw new Error('Viewport changed. Begin a new trace at the new dimensions.')
    recording = true
    const data = { action: meta.action, label: meta.label, tokens: meta.tokens, costUsd: meta.costUsd }
    try {
      data.before = await capture()
      data.atMs = performance.now() - start
      let value
      try {
        value = await execute(data)
        data.ok = true
      } catch (error) {
        data.ok = false
        throw error
      } finally {
        data.ms = performance.now() - start - data.atMs
      }
      if (verify) {
        try {
          const pass = await verify.test(value)
          if (typeof pass !== 'boolean') throw new TypeError('A check must return true or false.')
          data.check = { name: verify.name, pass }
        } catch (error) {
          // The action succeeded but the test could not determine the outcome.
          data.checkError = true
          throw error
        }
      }
      return value
    } finally {
      try {
        if (data.atMs != null) {
          // Failure to capture an after-frame must never hide the original exception.
          data.after = await capture().catch(() => undefined)
          steps.push(data)
        }
      } finally {
        recording = false
      }
    }
  }

  async function click({ target, label, at, check }) {
    return step({ action: 'click', label }, async data => {
      const locator = typeof target === 'string' ? page.locator(target) : target
      const box = await locator.boundingBox({ timeout })
      if (!box) throw new Error('Expected a visible target with a bounding box.')
      data.target = { ...box, name: label }
      const point = typeof at === 'function' ? at({ ...box }) : at
      data.point = point ?? [box.x + box.width / 2, box.y + box.height / 2]
      if (!Array.isArray(data.point) || data.point.length !== 2 || !data.point.every(Number.isFinite))
        throw new TypeError('Expected at: [clientX, clientY] in CSS pixels.')
      // Keep the event record in a short-lived handle on the target document.
      // Never read arbitrary DOM text. Labels require explicit data-cua-label markup.
      const observer = await locator.evaluateHandle(el => {
        const win = el.ownerDocument.defaultView
        if (win !== win.top) return null
        let result = null
        function listen(e) {
          if (result || !e.isTrusted) return
          const hit = e.target instanceof Element ? e.target : null
          result = {
            landed: [e.clientX, e.clientY],
            onTarget: e.composedPath().includes(el),
            hit: hit?.closest('[data-cua-label]')?.getAttribute('data-cua-label')?.slice(0, 100)
              || hit?.tagName.toLowerCase() || 'document'
          }
        }
        win.addEventListener('click', listen, true)
        return () => {
          win.removeEventListener('click', listen, true)
          return result
        }
      }, undefined, { timeout })
      try {
        await page.mouse.click(...data.point)
      } finally {
        // Navigation or an iframe can make the event unavailable. Keep it unknown.
        const event = await observer.evaluate(read => read?.()).catch(() => null)
        await observer.dispose().catch(() => {})
        if (event) Object.assign(data, event)
      }
    }, check)
  }

  function snapshot() {
    if (recording) throw new Error('A step is still running.')
    return normalize(trace)[0]
  }

  return {
    step, click,
    done(label = 'Agent reported done') {
      if (recording) throw new Error('A step is still running.')
      steps.push({ action: 'done', label, atMs: performance.now() - start })
    },
    trace: snapshot,
    result: () => analyze(snapshot()),
    async save(path) {
      await writeFile(path, JSON.stringify(snapshot()) + '\n', { flag: 'wx', mode: 0o600 })
    }
  }
}
