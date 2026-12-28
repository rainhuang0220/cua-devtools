import { openRecording } from './input.js'
import { stepCard } from '../src/card.js'
import { drawCard } from './card.js'
import { encodeReport, decodeReport, analysisLink } from '../src/share.js'
import { mountCalibration } from './calibration.js'
import { mountCheckup } from './checkup.js'
import { parse, normalize, MAX_BYTES } from '../src/parse.js'
import { analyze, renderReport } from '../src/analyze.js'
import { icon } from './icons.js'
import { playwrightLog } from './playwright-log.js'
import { paintFrame } from './frame.js'
import { inspect, actionName, statusName, statusIcon, pad, glyph } from './inspector.js'
import messages from '../examples/messages.json'
import responses from '../examples/responses.jsonl' with { type: 'text' }
import freefall from '../examples/freefall.json'
import deskdive from '../examples/deskdive.jsonl' with { type: 'text' }

const $ = id => document.getElementById(id)
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c])
let zh = navigator.language.toLowerCase().startsWith('zh')
const t = (en, cn) => zh ? cn : en
const { frames, runs, playwrightZip } = JSON.parse($('demos').textContent)
for (const run of Object.values(runs)) {
  for (const key of Object.keys(run.frames)) run.frames[key] = frames[run.frames[key]]
}
runs.freefall = normalize(freefall)[0]
runs.deskdive = parse(deskdive)[0]
runs.responses = parse(responses)[0]
runs.messages = normalize(messages)[0]
const templates = Object.keys(runs)
let unmount = null
let local = []
let demo, trace, result, index, chosen = 0
let mode = 'after', marks = true, expanded = false
let timer = null, speed = 1, notice, fileId = 0
const modal = $('modal')
const repo = 'https://github.com/rainhuang0220/cua-devtools'
const archive = 'cua-devtools-' + __VERSION__ + '.tgz'
const archiveURL = repo + '/releases/download/v' + __VERSION__ + '/' + archive

function message(text) {
  $('toast').hidden = false
  $('toast').textContent = text
  clearTimeout(notice)
  notice = setTimeout(() => { $('toast').hidden = true }, 4100)
}

function button(id, svg, label, hide = false) {
  const node = $(id)
  node.innerHTML = (svg ? icon(svg) : '') + (!hide ? '<span>' + label + '</span>' : '')
  node.title = label
  node.setAttribute('aria-label', label)
}
function titleFor(key) {
  if (!key && trace.source==='Playwright trace') return t('Calls and assertions','调用与断言')
  if (!key) return trace.source === 'Shared report' ? t('Shared report', '分享报告') : trace.title
  return ({
    miss: t('Send the launch brief', '发送发布简报'),
    fixed: t('Send the launch brief · fixed', '发送发布简报 · 已修复'),
    empty: t('Enter a recipient', '输入收件人'),
    playwright: t('Failed assertion · Playwright', '断言失败 · Playwright'),
    freefall: t('Repeated click · Freefall', '重复点击 · Freefall'),
    deskdive: t('Paused action · DeskDive', '操作暂停 · DeskDive'),
    responses: t('Repeated request · Responses', '重复请求 · Responses'),
    messages: t('Tool error · Messages', '工具报错 · Messages')
  })[key]
}
function demoName(key) {
  return ({
    miss: t('Missed click', '点击偏移'), fixed: t('Fixed click', '修复后'), empty: t('Lost input', '输入丢失'),
    playwright: t('Failed assertion','断言失败'),
    freefall: t('Repeated click', '重复点击'), deskdive: t('Blocked key', '按键被拦截'),
    responses: t('Repeated request', '重复请求'), messages: t('Tool error', '工具报错')
  })[key]
}
function findIssues() {
  return result.rows.filter(r => r.codes.some(c => c !== 'unchecked')).map(r => r.index)
}
function refresh() {
  document.documentElement.lang = zh ? 'zh-CN' : 'en'
  $('privacy').innerHTML = icon('shield',15) + t('Local only', '仅在本地')
  $('privacy').title = t('Your file is processed on this device. No uploads.', '文件只在本机处理，不会上传。')
  button('doctor','target',t('Test your agent','自测 Agent'))
  button('open','folder',t('Open trace','打开记录'))
  button('guide','book',t('Quickstart','快速上手'))
  button('github','github','GitHub')
  button('lang','lang',t('中文','EN'))
  $('choose').innerHTML = (demo ? '<span class="sample">' + t('Demo','示例') + '</span>' : '') +
    '<span class="traceTitle">' + esc(titleFor(demo)) + '</span>' + icon('down',20)
  $('choose').title = t('Switch trace or example','切换记录或示例')
  $('choose').setAttribute('aria-label', $('choose').title + ' · ' + titleFor(demo))
  const total = trace.steps.length
  const count = result.counts
  const subtitle = [trace.source === 'Shared report' ? t('Sender-provided summary', '由分享人提供的摘要') : trace.source, total + t(total === 1 ? ' step' : ' steps',' 步')]
  for (const kind of ['failed','verified','unverified','warning']) {
    if (count[kind]) subtitle.push('<span class="' + kind + '">' + count[kind] + ' ' +
      statusName(kind,t).toLowerCase() + (kind === 'warning' && count[kind] > 1 && !zh ? 's' : '') + '</span>')
  }
  $('subtitle').innerHTML = subtitle.join('<i>·</i>')
  button('report','file',t('Issue report','故障报告'))
  button('nextIssue','flag',t('Next finding','下个发现'))
  $('nextIssue').hidden = findIssues().length === 0
  button('prev','back',t('Previous step (←)','上一步 (←)'),true)
  button('next','forward',t('Next step (→)','下一步 (→)'),true)
  button('keys','key',t('Keyboard shortcuts (?)','键盘快捷键 (?)'),true)
  button('marks','target',t('Show markers (M)','显示标记 (M)'),true)
  button('expand',expanded ? 'shrink' : 'expand',expanded ? t('Exit focus (F)','退出聚焦 (F)') : t('Focus screen (F)','聚焦画面 (F)'),true)
  $('tip').innerHTML = icon('shield',15) + (trace.source === 'Shared report' ? t('Values come from this link. No screenshots or source text.','结果来自链接，未附带截图或源文本。') : demo ? (
    trace.source === 'Playwright' ? t('Scripted Playwright demo in a local mailbox. No email was sent.', 'Playwright 脚本录制自本地测试邮箱，未发送真实邮件。') :
      t('Synthetic log using the upstream format. No screenshots are stored.', '按上游格式构造的日志样例，不含截图。')
  ) : trace.source==='Playwright trace' ? t('Only browser events and assertions. Attachments and screenshot files are skipped.', '仅读取调用与断言。跳过附件与截图文件。') :
    t('Processed in this tab. Your trace stays on your device.', '文件仅在当前标签页处理。'))
  $('start').innerHTML = t('Record your own run','录制自己的操作') + icon('arrow',14)
  $('drop').innerHTML = icon('upload',32) + t('Drop JSON, JSONL or Playwright trace.zip','放入 JSON、JSONL 或 Playwright trace.zip')
  $('range').max = total
  $('range').setAttribute('aria-label',t('Go to step', '跳至步骤'))
  $('speed').title = t('Change playback speed','更改回放速度')
  buildTrack()
  renderStep()
}

const windowSize = 81
let first = 0, end = 0
function buildTrack() {
  const n = result.rows.length
  first = Math.max(0, Math.min(index - 40, n - windowSize))
  end = Math.min(first + windowSize, n)
  $('steps').innerHTML = result.rows.slice(first, end).map(r => {
    const s = r.step
    const title = s.label || actionName(s.action,t)
    const info = pad(r.index + 1) + ' · ' + title + ' · ' + statusName(r.status,t)
    return '<button class="step ' + r.status + '" data-index="' + r.index + '" title="' + esc(info) +
      '" aria-label="' + esc(info) + '"><span class="stepTop">' + pad(r.index + 1) + icon(statusIcon(r.status),14) +
      '</span><span class="stepLabel">' + icon(glyph(s),15) + '<span>' + esc(title) + '</span></span></button>'
  }).join('')
}
function renderStep() {
  const row = result.rows[index]
  const s = row.step
  const both = !!(s.before && s.after)
  if (!both) mode = s.before ? 'before' : 'after'
  if (index < first || index >= end) buildTrack()
  $('steps').querySelector('[aria-current]')?.removeAttribute('aria-current')
  const active = $('steps').querySelector('[data-index="' + index + '"]')
  active.setAttribute('aria-current','step')
  const rowBox = $('steps').getBoundingClientRect()
  const b = active.getBoundingClientRect()
  if (b.right > rowBox.right || b.left < rowBox.left) $('steps').scrollLeft += b.left - rowBox.left - (rowBox.width - b.width) / 2
  $('position').innerHTML = '<strong>' + pad(index+1) + '</strong> / ' + pad(result.rows.length)
  $('prev').disabled = index === 0
  $('next').disabled = index === result.rows.length - 1
  $('range').value = index + 1
  $('range').setAttribute('aria-valuetext', (index+1) + ' / ' + result.rows.length)
  $('track').style.setProperty('--amount', (index / Math.max(1,result.rows.length - 1)) * 100 + '%')
  updatePlay()
  const screen = trace.screen
  $('screensize').innerHTML = icon('monitor',16) + '<span>' + (screen ? Math.round(screen.width) + ' × ' + Math.round(screen.height) : t('Event log','事件日志')) + '</span>'
  $('modes').innerHTML = ['before','after','diff'].map((m,i) =>
    '<button data-mode="' + m + '" aria-pressed="' + (m === mode) + '"' + (!both && (m !== mode || !s.before && !s.after) ? ' disabled' : '') +
    '>' + (i === 2 ? icon('diff',13) : '') + t(['Before','After','Diff'][i],['之前','之后','差异'][i]) + '</button>').join('')
  $('modes').hidden = !s.before && !s.after
  $('marks').disabled = mode === 'diff' || !(s.target || s.point || s.landed) ||
    !(s.normalized || screen || s.before || s.after)
  $('marks').setAttribute('aria-pressed', String(marks))
  $('inspection').innerHTML = inspect({ trace, row, demo, t, esc })
  const eventLog = trace.source === 'Playwright trace' ? playwrightLog(result.rows,index,t) : null
  paintFrame({ trace, row, mode, marks, t, esc, eventLog })
}
$('frame').addEventListener('click', e=>{
  const target=e.target.closest('[data-call]')
  if (target) goto(Number(target.dataset.call))
})

function leaveCheckup() {
  if (!unmount) return
  unmount()
  unmount = null
  $('viewer').hidden = false
  $('checkup').hidden = true
  $('doctor').hidden = false
  $('lang').hidden = false
  $('open').hidden = false
  $('guide').hidden = false
  if (location.protocol !== 'file:') history.replaceState(null, '', location.pathname + (trace.source === 'Shared report' ? '#report=' + encodeReport(trace, result) : demo ? '#' + demo : ''))
  refresh()
}
const checks = ['check','calibrate','shift','scale']
function testAgent(key='check') {
  stop()
  if (unmount) unmount()
  modal.close()
  if (expanded) focus()
  $('viewer').hidden = true
  $('doctor').hidden = true
  $('lang').hidden = true
  $('open').hidden = true
  $('guide').hidden = true
  $('checkup').hidden = false
  const mount = key === 'check' ? mountCheckup : mountCalibration
  unmount = mount({t, copy, save, close:leaveCheckup, switchTest:testAgent, example:key, inspect:run => {
    local = [...normalize(run), ...local]
    load(null)
  }})
  if (location.protocol !== 'file:') history.replaceState(null, '', location.pathname + '#' + key)
}
$('doctor').onclick = () => testAgent()

function load(key, view = 0, override, report) {
  leaveCheckup()
  stop()
  demo = key
  chosen = view
  trace = report ? report.trace : key ? runs[key] : local[chosen]
  result = report ? report.analysis : analyze(trace)
  index = override ?? (key === 'fixed' ? 5 : result.focus)
  mode = 'after'
  marks = true
  $('steps').scrollLeft = 0
  refresh()
  modal.close()
  if (location.protocol !== 'file:') {
    const hash = report ? '#report=' + encodeReport(trace,result) : key === 'miss' || !key ? '' : '#' + key
    history.replaceState(null, '', location.pathname + hash)
  }
}
function updatePlay() {
  button('play',timer ? 'pause' : 'play',timer ? t('Pause (Space)','暂停 (空格)') : t('Play (Space)','回放 (空格)'),true)
  $('play').disabled = result.rows.length <= 1
  $('speed').textContent = speed + '×'
}
function stop() {
  if (!timer) return
  clearTimeout(timer)
  timer = null
  updatePlay()
}
function schedule() {
  timer = setTimeout(() => {
    if (index >= result.rows.length - 1) { stop(); return }
    index++
    renderStep()
    schedule()
  }, (result.rows[index].status === 'failed' ? 2450 : 1250) / speed)
}
function togglePlay() {
  if (timer) return stop()
  if (result.rows.length <= 1) return
  if (index === result.rows.length - 1 || (demo && index === result.focus)) index = 0
  schedule()
  renderStep()
}
function goto(i) {
  stop()
  index = Math.max(0,Math.min(i, result.rows.length - 1))
  renderStep()
}
function focus() {
  expanded = !expanded
  document.body.classList.toggle('focus',expanded)
  refresh()
}
function chooseMode(m) {
  if (!m || !trace.steps[index].before || !trace.steps[index].after) return
  mode = m
  renderStep()
}
$('play').onclick = togglePlay
$('prev').onclick = () => goto(index - 1)
$('next').onclick = () => goto(index + 1)
$('marks').onclick = () => { marks = !marks; renderStep() }
$('expand').onclick = focus
$('range').oninput = e => goto(Number(e.target.value) - 1)
$('modes').onclick = e => chooseMode(e.target.closest('button')?.dataset.mode)
$('steps').onclick = e => { const btn = e.target.closest('button'); if (btn) goto(Number(btn.dataset.index)) }
$('speed').onclick = () => {
  speed = speed === 2 ? 0.5 : speed * 2
  if (timer) { clearTimeout(timer); schedule() }
  updatePlay()
}
$('nextIssue').onclick = () => {
  const list = findIssues()
  goto(list.find(v => v > index) ?? list[0])
}
$('inspection').onclick = e => {
  if (e.target.closest('#swap')) load(demo === 'fixed' ? 'miss' : 'fixed',0,5)
  if (e.target.closest('#evidence')) goto(index-1)
}
$('lang').onclick = () => { zh = !zh; refresh() }
$('brand').onclick = e => { e.preventDefault(); load('miss') }

function show(name, body) {
  stop()
  modal.innerHTML = '<div class="dialogHead"><h2 id="dialog-title">' + name + '</h2><button class="iconBtn" id="close" aria-label="' +
    t('Close','关闭') + '">' + icon('x',20) + '</button></div><div class="dialogBody">' + body + '</div>'
  $('close').onclick = () => modal.close()
  if (!modal.open) modal.showModal()
  modal.scrollTop = 0
}
modal.addEventListener('click', e => { if (e.target === modal && (e.clientX < modal.getBoundingClientRect().left || e.clientX > modal.getBoundingClientRect().right || e.clientY < modal.getBoundingClientRect().top || e.clientY > modal.getBoundingClientRect().bottom)) modal.close() })

function choose() {
  show(t('Choose a trace','选择记录'),
    (local.length ? '<h3>' + t('Your file','本地记录') + '</h3><div class="scrollList">' + local.map((run,i) =>
      '<button data-local="' + i + '" class="option">' + icon('file') + '<span>' + esc(run.title) + '</span>' +
      (!demo && i === chosen ? icon('check') : '') + '</button>').join('') + '</div>' : '') +
    '<h3>' + t('Examples','示例') + '</h3>' + templates.map(key =>
      '<button class="option" data-demo="' + key + '">' + icon(key === 'empty' || key === 'messages' ? 'type' : key === 'deskdive' ? 'key' : 'click') +
      '<span>' + demoName(key) + '</span><small>' + esc(runs[key].source) + '</small>' + (demo === key ? icon('check') : '') +
      '</button>').join('') +
    '<button class="bordered wide" id="another">' + icon('folder') + t('Open a local trace','打开本地记录') + '</button>')
  for (const el of modal.querySelectorAll('[data-demo]')) el.onclick = () => load(el.dataset.demo)
  for (const el of modal.querySelectorAll('[data-local]')) el.onclick = () => load(null,Number(el.dataset.local))
  $('another').onclick = () => { modal.close(); $('file').click() }
}
$('choose').onclick = choose

function save(content, name, type) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
async function copy(text, btn, field) {
  try {
    await navigator.clipboard.writeText(text)
    btn.textContent = t('Copied','已复制')
  } catch {
    field.focus()
    field.select()
    btn.textContent = t('Press ⌘/Ctrl + C','请按 ⌘/Ctrl + C')
  }
}
$('report').onclick = () => {
  const content = renderReport(result)
  const link = analysisLink(result)
  const origin = demo || trace.source === 'Calibration example' ? 'example' :
    trace.source === 'Shared report' ? 'shared' : 'local'
  const model = stepCard(result,index,origin)
  show(t('Issue report','故障报告'),
    '<div class="seg reportFormats"><button aria-pressed="true" id="asText">Markdown</button>' +
    '<button aria-pressed="false" id="asImage">' + t('Step image','步骤图片') + '</button></div>' +
    '<section id="textReport"><p>' + t('Review before sharing. The report excludes screenshots, free text, identifiers and absolute coordinates. It includes actions, results, relative distances and rounded timings.',
      '分享前请检查。报告不包含截图、自由文本、标识符或绝对坐标。它保留动作类型、结果、相对距离和取整后的耗时。') +
    '</p><textarea id="preview" aria-label="Markdown" readonly></textarea><div class="modalBtns"><button id="download" class="bordered">' +
    icon('download') + t('Save .md','保存 .md') + '</button><button id="copy" class="primary">' + icon('copy') + t('Copy Markdown','复制 Markdown') + '</button></div>' +
    '</section><section id="imageReport" hidden><p>' +
    t('Review this step before sharing. The image shows action and check results plus relative offsets or run totals. No screenshots, labels or absolute coordinates.',
      '请在分享前检查此步骤。图片包含操作和检查结果，以及相对偏移或整条记录的统计，不含截图、标签或绝对坐标。') +
    '</p><canvas id="stepImage" width="1280" height="720" role="img"></canvas><div class="modalBtns">' +
    '<button id="saveImage" class="primary" disabled>' + icon('download') + t('Save PNG','保存 PNG') + '</button></div></section>' +
    (link ? '<div class="shareBlock"><h3>' + t('Share a replay without screenshots','分享不含截图的回放') + '</h3><p>' +
      t('The link also contains rounded X and Y offsets. Anyone with this link can read it. No upload, no expiry, no revocation.',
        '链接中还包含取整后的横向和纵向偏移。任何拿到链接的人都能读到它。无需上传，链接不会过期，也无法撤回。') +
      '</p><input aria-label="' + t('Report URL','报告链接') + '" id="reportURL" readonly><div class="modalBtns"><a id="previewLink" class="bordered" target="_blank" rel="noopener noreferrer">' +
      icon('eye') + t('Preview link','预览链接') + '</a><button class="bordered" id="copyLink">' + icon('copy') + t('Copy replay link','复制回放链接') + '</button></div></div>' :
      '<p>' + t('This trace is too long for a link. Save the reviewed Markdown instead.','记录过长，无法生成链接。可以保存检查后的 Markdown。') + '</p>'))
  const canvas = $('stepImage')
  const formats = image => {
    $('asText').setAttribute('aria-pressed',String(!image))
    $('asImage').setAttribute('aria-pressed',String(image))
    $('textReport').hidden=image
    $('imageReport').hidden=!image
    if (!image || canvas.hasAttribute('aria-label')) return
    document.fonts.ready.then(()=>{
      if (!canvas.isConnected) return
      drawCard(canvas,model,t)
      $('saveImage').disabled = false
    }).catch(()=>message(t('Image preview unavailable. Use Markdown.','图片预览不可用。请使用 Markdown。')))
  }
  $('asImage').onclick = () => formats(true)
  $('asText').onclick = () => formats(false)
  $('saveImage').onclick = () => canvas.toBlob(blob=>{
    if (blob) save(blob,'cua-step-'+pad(model.index)+'.png','image/png')
    else message(t('Could not create the image.','无法生成图片。'))
  },'image/png')
  $('preview').value = content
  $('download').onclick = () => save(content,'cua-report.md','text/markdown')
  $('copy').onclick = () => copy(content,$('copy'),$('preview'))
  if (link) {
    $('reportURL').value = link
    $('previewLink').href = link
    $('copyLink').onclick = () => copy(link,$('copyLink'),$('reportURL'))
  }
}

function quickstart() {
  show(t('Inspect a run','检查一次运行'),
    '<p>' + t('Drop one JSON, JSONL or Playwright trace.zip file here. Only the file you select is read.',
      '把单个 JSON、JSONL 或 Playwright trace.zip 文件拖到这里。仅读取你选中的文件。') + '</p>' +
    '<div class="modalBtns"><button class="bordered" id="example">' + icon('download') +
    (demo === 'playwright' ? t('Example ZIP','示例 ZIP') : t('Example JSON','示例 JSON')) +
    '</button><button class="primary" id="pick">' + icon('folder') + t('Open trace','打开记录') + '</button></div>' +
    '<h3>Playwright · trace.zip</h3><p>' +
    t('Inspect calls, input points and test assertions. The importer ignores screenshot files and network logs. A requested point cannot prove where a click landed.',
      '检查浏览器调用、请求位置和测试断言。导入时忽略截图文件及网络日志。请求位置不能证明真实落点。') +
    ' <a target="_blank" rel="noopener noreferrer" href="https://rainhuang0220.github.io/cua-devtools/playwright/'+(zh?'zh/':'')+'">' +
    t('Make a short Markdown report ↗','生成 Markdown 摘要 ↗') + '</a></p>' +
    '<h3>OpenAI Responses · Claude Messages</h3><p>' +
    t('Open one chronological conversation. Only embedded screenshots are shown. Commands and text in the log are never executed.',
      '按时间顺序打开一段对话，只展示内嵌截图，不执行记录中的指令。') +
    ' <a target="_blank" rel="noopener noreferrer" href="' + repo + '/blob/main/docs/import.md">' + t('Export examples ↗','导出示例 ↗') + '</a></p>' +
    '<h3>Freefall · macOS</h3><code>~/Library/Application Support/Freefall/history.json</code>' +
    '<p>' + t('You can also open a run from runs/*.jsonl. These logs omit screenshots. Timing alone cannot prove success.',
      '也支持 runs/*.jsonl。原始日志不含截图，耗时无法证明操作成功。') +
    '</p><h3>DeskDive</h3><code>deskdive events --jsonl --after 0 &gt; events.jsonl</code><p>' +
    t('Use a history record or the optional schema 1 event stream when enabled. A gap means missing evidence.',
      '可打开历史记录，或已启用的版本 1 事件流。事件缺失会单独标记。') +
    '</p><h3>' + t('Playwright or custom traces','Playwright 或自定义记录') + '</h3><p>' +
    t('Attach an explicit state check to a click. Screenshots are opt-in.','为点击添加明确的结果检查。截图默认关闭。') +
    ' <a target="_blank" rel="noopener noreferrer" href="' + repo + '#record-a-run">' + t('SDK example ↗','SDK 示例 ↗') +
    '</a></p><h3>CLI · Node.js 20+</h3><p>' +
    t('Download the package next to run.json.','把安装包下载到 run.json 所在的目录。') +
    ' <a id="cliArchive" href="' + archiveURL + '" rel="noopener noreferrer" target="_blank">' + archive + ' ↗</a>' +
    '</p><code id="cliCommand">npx --offline --yes --package=./' + archive + ' cua-devtools check run.json</code><p>' +
    t('Run this in that directory. Exit 1 flags a failed step.', '在该目录运行。退出码 1 表示检测到失败步骤。') +
    '</p>')
  $('pick').onclick = () => { modal.close(); $('file').click() }
  $('example').onclick = () => {
    if (demo === 'playwright') return save(Uint8Array.from(atob(playwrightZip),c=>c.charCodeAt(0)), 'example-trace.zip','application/zip')
    if (demo === 'messages') return save(JSON.stringify(messages, null, 2), 'messages.json', 'application/json')
    if (demo === 'responses') return save(responses, 'responses.jsonl', 'application/x-ndjson')
    save(JSON.stringify(demo ? runs[demo] : runs.miss), 'example.trace.json','application/json')
  }
}
$('guide').onclick = $('start').onclick = quickstart
$('keys').onclick = () => {
  const shortcuts = [['← →',t('Step through actions','逐步回放')],['Space',t('Play or pause','播放或暂停')],['1 2 3',t('Before, after, diff','之前、之后、差异')],['M',t('Toggle markers','显示标记')],['F',t('Focus screen','聚焦画面')],['O',t('Open trace','打开记录')],['Esc',t('Exit dialog or focus','关闭窗口或退出聚焦')]]
  show(t('Keyboard shortcuts','快捷键'),shortcuts.map(([k,v]) => '<div class="kv"><span>' + v + '</span><kbd>' + k + '</kbd></div>').join(''))
}
document.addEventListener('keydown', e => {
  if (unmount || modal.open || e.altKey || e.metaKey || e.ctrlKey || ['TEXTAREA','SELECT','INPUT'].includes(e.target.tagName)) return
  const k = e.key.toLowerCase()
  if (k === ' ' && e.target.closest('button, a') && e.target.id !== 'play') return
  const bindings = { arrowleft: () => goto(index-1), arrowright: () => goto(index+1), ' ': togglePlay,
    '?': () => $('keys').click(), '1': () => chooseMode('before'), '2': () => chooseMode('after'),
    '3': () => chooseMode('diff'), m: () => $('marks').click(), o: () => $('open').click(), f: focus,
    escape: () => { if (expanded) focus() } }
  if (Object.hasOwn(bindings,k)) { e.preventDefault(); bindings[k]() }
})
async function openFile(file) {
  if (!file) return
  const seq = ++fileId
  stop()
  try {
    if (file.size > MAX_BYTES) throw new Error(t('Trace limit is 64 MiB.', '记录上限为 64 MiB。'))
    const bytes = await file.arrayBuffer()
    if (seq !== fileId) return
    const parsed = await openRecording(bytes)
    if (seq !== fileId) return
    local = parsed
    load(null)
    if (local.length > 1) choose()
  } catch (e) { if (seq === fileId) message(e.message) }
}
$('open').onclick = () => { stop(); $('file').click() }
$('file').onchange = e => { openFile(e.target.files[0]); e.target.value = '' }
// Only Quickstart invites a drop inside a dialog. Leave open reports and tests alone.
function acceptsTrace() {
  return !unmount && (!modal.open || modal.querySelector('#pick') !== null)
}
function clearDrop() {
  $('drop').hidden = true
  modal.classList.remove('dropTarget')
}
modal.addEventListener('close', clearDrop)
document.addEventListener('dragover', e => {
  e.preventDefault()
  if (!acceptsTrace() || !e.dataTransfer.types.includes('Files')) return
  if (modal.open) modal.classList.add('dropTarget')
  else $('drop').hidden = false
})
document.addEventListener('dragleave', e => { if (!e.relatedTarget) clearDrop() })
document.addEventListener('drop', e => {
  e.preventDefault()
  clearDrop()
  if (!acceptsTrace() || !e.dataTransfer.files.length) return
  if (modal.open) modal.close()
  if (e.dataTransfer.files.length !== 1) return message(t('Drop one file at a time.', '请一次拖入一个文件。'))
  openFile(e.dataTransfer.files[0])
})
function openReport(key) {
  try {
    const decoded = decodeReport(key.slice(7))
    load(null,-1,undefined,decoded)
  } catch {
    load('miss')
    message(t('Invalid replay link. Showing the demo instead.', '回放链接无效，已打开演示记录。'))
  }
}
const embedded = $('embedded').textContent
if (embedded !== 'null') { local = parse(embedded); load(null); if (local.length > 1) choose() }
else {
  const key = location.hash.slice(1)
  if (key.startsWith('report=')) openReport(key)
  else {
    load(templates.includes(key) ? key : 'miss')
    if (checks.includes(key)) testAgent(key)
  }
}
window.addEventListener('hashchange', () => {
  if (location.hash.startsWith('#report=')) openReport(location.hash.slice(1))
  else if (checks.includes(location.hash.slice(1))) testAgent(location.hash.slice(1))
  else if (templates.includes(location.hash.slice(1))) load(location.hash.slice(1))
})

new ResizeObserver(() => {
  const selected = $('steps').querySelector('[aria-current]')
  if (!selected) return
  const track = $('steps').getBoundingClientRect()
  const b = selected.getBoundingClientRect()
  if (b.right > track.right || b.left < track.left) $('steps').scrollLeft += b.left - track.left - (track.width - b.width) / 2
}).observe($('steps'))
