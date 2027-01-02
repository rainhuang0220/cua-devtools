// Keep raw paths, archive data and exception text off the runner's output streams.
import { appendFile, lstat, open, opendir } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import { parseFileBytes } from '../src/node-input.js'
import { MAX_BYTES } from '../src/parse.js'
import { excerpt, prepareReport } from '../src/playwright-report.js'

const maxEntries = 4096, maxArchives = 20, maxTables = 3
const counts = {traces:0, failures:0, skipped:0, limited:false}

async function discover(root, input) {
  const parts = input.split(/[\\/]/)
  if (!root || isAbsolute(input) || parts.includes('..')) return []
  let path = resolve(root)
  for (const name of parts) {
    if (!name || name === '.') continue
    path = join(path, name)
    try {
      if ((await lstat(path)).isSymbolicLink()) return []
    } catch (e) {
      if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return []
      throw e
    }
  }
  const info = await lstat(path)
  if (info.isFile()) return /\.zip$/i.test(path) ? [path] : []
  if (!info.isDirectory()) return []

  const directories = [path], files = []
  let entries = 0
  while (directories.length) {
    const dir = directories.pop()
    for await (const item of await opendir(dir)) {
      if (++entries > maxEntries) {
        counts.limited = true
        return files.sort()
      }
      if (item.isDirectory()) directories.push(join(dir,item.name))
      if (item.isFile() && item.name === 'trace.zip') files.push(join(dir,item.name))
    }
  }
  return files.sort()
}

let remaining = 128 * 1024 * 1024
async function readTrace(path) {
  const file = await open(path,'r')
  try {
    const {size} = await file.stat()
    if (size > MAX_BYTES || size < 4) throw new Error('Invalid size')
    if (size > remaining) {
      counts.limited = true
      throw new Error('Input budget reached')
    }
    remaining -= size
    const data = await file.readFile()
    // parseFileBytes also accepts JSON. Only allow real ZIPs here.
    if (data.readUInt32LE(0) !== 0x04034b50) throw new Error('Expected a ZIP')
    return prepareReport(await parseFileBytes(data))
  } finally {
    await file.close()
  }
}

async function main() {
  const {GITHUB_WORKSPACE, INPUT_PATH, GITHUB_STEP_SUMMARY, GITHUB_OUTPUT} = process.env
  const files = await discover(GITHUB_WORKSPACE, INPUT_PATH || 'test-results')
  if (files.length > maxArchives) counts.limited = true

  const tables = []
  let first
  for (const [i,path] of files.slice(0,maxArchives).entries()) {
    let report
    try { report = await readTrace(path) }
    catch { counts.skipped++; continue }
    counts.traces++
    const failed = report.firstFailure !== null
    if (failed) counts.failures++
    if (tables.length >= maxTables || (!failed && first)) continue
    const {lead, range, table:steps} = excerpt(report)
    const table = ['### Trace '+(i+1),'',lead+' Steps shown **'+range+'**.','',steps,''].join('\n')
    first ??= table
    if (failed) tables.push(table)
  }

  const lines = ['## Playwright trace summary','',
    '**'+counts.traces+' parsed · '+counts.failures+' with recorded failures · '+counts.skipped+' skipped**','']
  if (counts.limited) lines.push('Scan limit reached. These results are partial. Narrow the input path.','')
  if (!files.length) lines.push('No trace found. Check the path and enable `--trace retain-on-failure`.','')
  else if (!counts.traces) lines.push('No readable Playwright trace. Check the ZIP format and file size.','')
  if (counts.failures > tables.length)
    lines.push('Showing the first '+tables.length+' traces with failures in path order.','')
  if (!tables.length && first) tables.push(first)
  lines.push(...tables)
  if (tables.length) lines.push('A returned call does not prove the app changed. The test runner determines the suite result.','')
  await appendFile(GITHUB_STEP_SUMMARY,lines.join('\n')+'\n')
  await appendFile(GITHUB_OUTPUT,Object.entries(counts).map(([k,v])=>k+'='+v+'\n').join(''))
}

main().catch(()=>{
  console.error('CUA DevTools could not read the results directory or write the job summary.')
  process.exitCode = 1
})
