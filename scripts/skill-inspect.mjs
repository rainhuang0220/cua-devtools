// Source of the standalone Agent Skill reader. Rebuild with npm run build.
import { open, lstat } from 'node:fs/promises'
import { constants } from 'node:fs'
import { parseFileBytes } from '../src/node-input.js'
import { MAX_BYTES } from '../src/parse.js'
import { analyze, isClick } from '../src/analyze.js'
import { diagnose } from '../src/calibration.js'

// Construct the answer from a closed vocabulary and numeric evidence. Output
// size is independent of the number of screenshots, events and sessions.
function evidence(row) {
  if (!row) return null
  const { index, status, codes, step, delta } = row
  const result = { step:index+1, action:step.action, status, codes }
  if (step.ok != null) result.toolOk = step.ok
  if (step.check) result.checkPassed = step.check.pass
  if (isClick(step.action)) {
    result.requestRecorded = !!step.point
    result.landingRecorded = !!step.landed
    if (step.onTarget != null) result.receivedByTarget = step.onTarget
    if (delta) {
      const one = v => Number(v.toFixed(1))
      result.fromCenterPx = { x:one(delta.dx), y:one(delta.dy), distance:one(delta.distance) }
    }
  }
  return result
}

function inspect(runs, choice) {
  const all = runs.map(analyze)
  const byPriority = all.find(r=>r.counts.failed) ||
    all.find(r=>r.counts.warning || r.counts.unverified) || all[0]
  const selected = choice ? all[Number(choice)-1] : byPriority
  if (!selected) throw new Error()
  const i = all.indexOf(selected)
  const trace = runs[i]
  const { counts, rows, focus } = selected
  const check = rows.findLast(r=>r.step.check || r.step.checkError)
  const answer = {
    runs:runs.length, runsWithFailures:all.filter(r=>r.counts.failed).length,
    selectedRun:i+1, source:trace.source, steps:rows.length, counts,
    focus:evidence(rows[focus]), lastCheck:evidence(check), lastStep:evidence(rows.at(-1))
  }
  if (['Pointer calibration','Calibration example'].includes(trace.source)) {
    answer.calibration = diagnose(trace)
  }
  return answer
}

async function readTrace(file) {
  const info = await lstat(file)
  if (!info.isFile() || info.size > MAX_BYTES) throw new Error()
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0))
  try {
    const { size } = info
    const current = await handle.stat()
    if (!current.isFile() || current.size !== size || current.ino !== info.ino || current.dev !== info.dev)
      throw new Error()
    const data = Buffer.alloc(size)
    let pos = 0
    while (pos < size) {
      const { bytesRead } = await handle.read(data, pos, size-pos, pos)
      if (!bytesRead) throw new Error()
      pos += bytesRead
    }
    if ((await handle.stat()).size !== size) throw new Error()
    return await parseFileBytes(data)
  } finally {
    await handle.close()
  }
}

const [file, choice, ...rest] = process.argv.slice(2)
if (!file || rest.length || (choice !== undefined && !/^[1-9]\d{0,3}$/.test(choice))) {
  console.error('Usage: node inspect.mjs <local-trace-file> [run-number]')
  process.exitCode = 2
} else {
  try {
    console.log(JSON.stringify(inspect(await readTrace(file), choice), null, 2))
  } catch {
    // Neither parser messages nor filesystem exceptions belong in model input.
    console.error('Cannot inspect this run. Check the local file, format, size and run number.')
    process.exitCode = 2
  }
}
