import { safeSummary, issues } from './analyze.js'

export const contextSize = 7

// Keep only the structural projection in the page after import. The raw
// archive, paths, call IDs, text, selectors and absolute points never enter it.
export function prepareReport(runs) {
  if (runs.length!==1 || runs[0].source!=='Playwright trace')
    throw new Error('Expected one Playwright trace.')
  const {steps} = safeSummary(runs[0])
  const first = steps.findIndex(s=>s.status==='failed')
  const start = Math.max(0, Math.min(first-4, steps.length-contextSize))
  return {steps, start, firstFailure:first===-1 ? null : first+1}
}

export const human = text=>text[0].toUpperCase()+text.slice(1).replaceAll('_',' ')
export function assessment(s) {
  if (s.checkPassed===true) return 'Assertion passed'
  if (s.checkPassed===false) return 'Assertion failed'
  if (s.toolOk===false) return 'Call error'
  if (s.codes.includes('repeat')) return 'Repeated point'
  if (s.codes.includes('dry')) return 'Trial only'
  if (s.toolOk===true) return 'Call returned'
  return s.codes.length ? issues[s.codes[0]][0] : 'No outcome recorded'
}

export function excerpt(report,{all=false,times=false,example=false}={}) {
  const {steps,start,firstFailure}=report
  const rows=all ? steps : steps.slice(start,start+contextSize)
  const range=rows[0].step+'–'+rows.at(-1).step+' / '+steps.length
  const lead=firstFailure===null ? 'No failure identified in the imported steps.' :
    'First recorded failure at step **'+firstFailure+'**.'
  const notes=[
    '## Playwright trace'+(example?' (synthetic example)':''),
    '',lead+' Steps shown **'+range+'**.',''
  ]
  const table=[
    '| Step | Action | Evidence | Status |'+(times?' Duration |':''),
    '|---:|:---|:---|:---|'+(times?'---:|':'')
  ]
  for(const s of rows) {
    const values=[s.step,human(s.action),assessment(s),human(s.status)]
    if(times) values.push(s.ms==null?'—':s.ms+' ms')
    table.push('| '+values.join(' | ')+' |')
  }
  const footer='A returned call alone cannot confirm the application outcome. Assertions are separate steps.'
  const markdown=notes.concat(table,'',footer,'',
    '[CUA DevTools](https://github.com/rainhuang0220/cua-devtools) · Structural summary. No screenshots, URLs from the trace, source text or coordinates.','').join('\n')
  return {rows,range,lead,table:table.join('\n'),markdown}
}
