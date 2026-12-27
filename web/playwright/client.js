import { openRecording } from '../input.js'
import { contextSize, excerpt, prepareReport, assessment, human } from '../../src/playwright-report.js'
import { MAX_BYTES } from '../../src/parse.js'
import { icon } from '../icons.js'
import { actionName, statusIcon, statusName } from '../inspector.js'

const $ = id=>document.getElementById(id)
const zh = document.documentElement.lang==='zh-CN'
const t = (en,cn)=>zh?cn:en
const demo = prepareReport([JSON.parse($('example').textContent)])
let report=demo, busy=false, asCode=false, seq=0, flash

function feedback(value) {
  clearTimeout(flash)
  $('feedback').textContent=value
  flash=setTimeout(()=>$('feedback').textContent='',4000)
}

function rowLine(s) {
  const en=assessment(s)
  const evidence=t(en,({
    'Assertion passed':'断言通过','Assertion failed':'断言失败','Repeated point':'重复请求坐标',
    'Trial only':'试运行','Call error':'调用报错','Call returned':'调用已返回',
    'No outcome recorded':'未记录结果','No state check':'缺少检查'
  })[en]||'未验证')
  const timing=$('times').checked ? '<td class="mono">'+(s.ms==null?'—':s.ms+' ms')+'</td>' : ''
  return '<tr><td class="mono">'+String(s.step).padStart(2,'0')+'</td><td>'+actionName(s.action,t)+'</td><td>'+evidence+
    '</td>'+timing+'<td class="'+s.status+'"><span>'+icon(statusIcon(s.status),15)+statusName(s.status,t)+'</span></td></tr>'
}

function draw() {
  $('save').disabled=$('copy').disabled=busy||!report
  $('asCode').disabled=$('asTable').disabled=$('times').disabled=busy||!report
  const short=report && report.steps.length<=contextSize
  $('all').disabled=busy||!report || short
  if (short) $('all').checked=true
  $('allHint').textContent=short?t('All recorded steps fit in this report','记录中的全部步骤均已展示'):
    t('Up to 7 near the first failure by default','默认取首次失败附近的 7 步')
  $('asCode').setAttribute('aria-pressed',String(asCode))
  $('asTable').setAttribute('aria-pressed',String(!asCode))
  $('reset').hidden=report===demo && !busy
  $('panel').hidden=busy||!report
  $('placeholder').hidden=!$('panel').hidden
  $('exampleLabel').hidden=report!==demo
  $('code').value=''
  $('sizes').textContent=''
  $('headline').textContent=$('summary').textContent=$('visibleRange').textContent=''
  $('rows').replaceChildren()
  if (busy || !report) {
    $('placeholder').textContent=busy?t('Reading event streams…','正在读取事件流…'):t('Choose a trace or restore the example.','请重新选择文件，或恢复示例。')
    return
  }
  const {firstFailure}=report
  const view=excerpt(report,{all:$('all').checked,times:$('times').checked,example:report===demo})
  $('visibleRange').textContent=view.range
  $('headline').textContent=firstFailure===null?t('No recorded failure','未发现明确失败'):
    t('First failure at step ','首次失败在第 ')+firstFailure+t('',' 步')
  $('summary').textContent=firstFailure===null ? t('Unverified steps may still need a check.','未验证的步骤可能仍需复核。') :
    t(human(report.steps[firstFailure-1].action)+' · '+assessment(report.steps[firstFailure-1]),
      actionName(report.steps[firstFailure-1].action,t)+' · '+statusName('failed',t))
  $('table').hidden=asCode
  $('code').hidden=!asCode
  $('code').value=view.markdown
  $('timeLabel').hidden=!$('times').checked
  if (!asCode) {
    // Limit DOM size on very large traces. Markdown always contains the selected range.
    $('rows').innerHTML=view.rows.slice(0,100).map(rowLine).join('')
    $('more').hidden=view.rows.length<=100
  }
  $('sizes').textContent=view.markdown.length.toLocaleString(zh?'zh-CN':'en')+t(' characters',' 个字符')
}

async function load(file) {
  if (!file) return
  const own=++seq
  $('problem').hidden=true
  $('feedback').textContent=''
  report=null
  busy=true
  $('all').checked=$('times').checked=false
  asCode=false
  draw()
  try {
    if (file.size>MAX_BYTES) throw new Error('large')
    const buffer=await file.arrayBuffer()
    if (own!==seq) return
    const incoming=await openRecording(buffer)
    if (own!==seq) return
    report=prepareReport(incoming)
  } catch (e) {
    if (own!==seq) return
    $('problem').hidden=false
    $('problem').textContent=e.message==='large' ? t('Choose a file up to 64 MiB.','文件大小不能超过 64 MiB。') :
      t('Could not read this trace. Use an original Playwright trace.zip or .trace from schema 8, 9 or 10.','无法读取。请使用 Playwright 版本格式为 8、9 或 10 的原始 trace.zip 或 .trace。')
  } finally {
    if (own===seq) {busy=false;draw()}
  }
}
$('asTable').onclick=()=>{asCode=false;draw()}
$('asCode').onclick=()=>{asCode=true;draw()}
$('times').onchange=$('all').onchange=draw
$('pick').onclick=()=>$('file').click()
$('file').onchange=e=>{load(e.target.files[0]);e.target.value=''}
$('reset').onclick=()=>{
  ++seq
  report=demo
  busy=asCode=false
  $('all').checked=$('times').checked=false
  $('problem').hidden=true
  $('feedback').textContent=''
  draw()
}
$('copy').onclick=async()=>{
  const current=seq
  try {
    await navigator.clipboard.writeText($('code').value)
    if(current===seq) feedback(t('Markdown copied','已复制 Markdown'))
  } catch {
    if(current!==seq) return
    asCode=true
    draw()
    $('code').focus()
    $('code').select()
    feedback(t('Use Ctrl/Cmd + C','请按 Ctrl/Cmd + C'))
  }
}
$('save').onclick=()=>{
  const url=URL.createObjectURL(new Blob([$('code').value],{type:'text/markdown;charset=utf-8'}))
  const link=document.createElement('a')
  link.download=report===demo?'playwright-example.md':'playwright-report.md'
  link.href=url
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),5000)
}
document.addEventListener('dragover',e=>{
  e.preventDefault()
  if(e.dataTransfer.types.includes('Files')) $('pick').classList.add('drag')
})
document.addEventListener('dragleave',e=>{if(!e.relatedTarget) $('pick').classList.remove('drag')})
document.addEventListener('drop',e=>{
  e.preventDefault()
  $('pick').classList.remove('drag')
  if(e.dataTransfer.files.length!==1) return feedback(t('Drop one file at a time','请一次放入一份记录'))
  load(e.dataTransfer.files[0])
})
draw()
