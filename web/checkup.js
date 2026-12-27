import { createCheckup, testValue } from '../src/checkup.js'
import { icon } from './icons.js'

const $ = id => document.getElementById(id)
const names = ['A','B','C']
const format = val => (val > 0 ? '+' : '') + +(val.toFixed(1))
const rounded = n => Number(n.toFixed(1))

export function mountCheckup({ t, close, inspect, copy, save, switchTest }) {
  const root = $('checkup')
  const prompt = t(
    'Use only the test area in this tab. Click the centers of A, B, then C. If a target stays orange, retry it once. Type ORBIT-42 in Test input, click Finish once, then stop. Do not open other tabs or apps.',
    '只在当前页面的测试区操作。依次点击 A、B、C 的中心。如果目标仍为橙色，再试一次。在「测试输入」中键入 ORBIT-42，点击一次「完成」后停止。不要打开其他页面或应用。'
  )
  root.innerHTML = '<div class="probeHead"><div><h1>' + t('Check your agent', '检测你的 Agent') + '</h1><p>' +
    t('Test pointer placement and typing in this tab. No SDK or desktop access needed.', '在此页检测点击位置和输入结果，无需安装 SDK 或授予桌面访问权限。') +
    '</p></div><div class="probeNav"><button class="bordered" id="openCal">' + icon('target') + t('Measure drift','测量偏移') +
    '</button><button id="backViewer" class="bordered">' + icon('left') + t('Back to viewer','返回回放') + '</button></div></div>' +
    '<div class="box directions"><div><h3>' + icon('copy') + t('Give your agent this instruction', '把这段指令交给你的 Agent') +
    '</h3><textarea readonly id="taskPrompt" aria-label="' + t('Test prompt','测试指令') + '"></textarea></div>' +
    '<button id="copyPrompt" class="primary">' + icon('copy') + t('Copy prompt', '复制指令') + '</button></div>' +
    '<div class="probeLayout"><div class="box playground"><div class="probeBar"><span id="required"></span><span id="boardSize"></span></div>' +
    '<div id="board" aria-label="' + t('Pointer test area','点击测试区') + '">' +
    names.map(k=>'<button type="button" class="probeTarget" id="probe' + k + '" data-probe="' + k + '" aria-label="' + k + '"><span>' + k +
      '</span></button>').join('') + '<div id="dots" aria-hidden="true"></div></div>' +
    '<form id="inputTest" autocomplete="off"><label for="testInput">' + t('Test input','测试输入') + '</label><input id="testInput" type="text" maxlength="32" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off" data-1p-ignore placeholder="' +
    t('Enter ','请输入 ') + testValue + '"><button class="primary" id="finish" type="submit">' + t('Finish','完成') + icon('arrow') + '</button></form></div>' +
    '<div class="box probeSide"><div class="insHead"><span class="stepno">' + t('TEST RESULTS','测试结果') + '</span><button id="reset">' + icon('rewind',14) +
    t('Reset','重置') + '</button></div><div id="readings" aria-live="polite"></div>' +
    '<div class="probeExport" hidden><button class="wide primary" id="inspectCheck">' + icon('monitor') + t('Inspect trace','查看记录') + '</button>' +
    '<button class="wide bordered" id="saveCheck">' + icon('download') + t('Save JSON','保存 JSON') + '</button></div></div></div>' +
    '<p class="probePrivacy">' + icon('shield',15) + t('Only clicks in the grid are measured. The field is compared locally and cleared on Finish. No typed text or screenshots are stored.', '仅测量网格内的点击。输入值在本地比对，完成时立即清空。记录不包含输入文本或截图。') + '</p>'
  $('taskPrompt').value = prompt
  $('copyPrompt').onclick = () => copy(prompt,$('copyPrompt'),$('taskPrompt'))
  $('backViewer').onclick = close
  $('openCal').onclick = () => switchTest('calibrate')

  const board = $('board')
  const field = $('testInput')
  let run, start, screen, resized = false, latest = null
  function reset() {
    const rect = board.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    screen = { width:rect.width, height:rect.height }
    run = createCheckup(rect.width,rect.height)
    start = performance.now()
    resized = false
    latest = null
    field.value = ''
    field.disabled = false
    $('finish').disabled = false
    $('dots').replaceChildren()
    root.querySelector('.probeExport').hidden = true
    draw()
  }
  const ms = () => Math.round(performance.now() - start)
  const pair = (key, val) => '<div class="kv"><span>' + key + '</span><strong>' + val + '</strong></div>'
  function draw() {
    const s = run.summary()
    const title = resized ? t('Grid size changed','网格尺寸已变化') : s.finished ?
      (s.current === 3 && s.matches && !s.misses ? t('Checks passed','检查通过') : t('Review the run','请查看记录')) :
      s.next ? t('Click target ', '点击目标 ') + s.next : t('Type ORBIT-42', '输入 ORBIT-42')
    $('required').textContent = s.finished ? t('Test finished','测试完成') : title
    $('boardSize').textContent = Math.round(screen.width) + ' × ' + Math.round(screen.height) + ' CSS px'
    names.forEach((k,i)=>{
      const el=$('probe'+k)
      el.classList.toggle('aimed', i === s.current && !s.finished)
      el.classList.toggle('passed', i < s.current)
      el.setAttribute('aria-pressed', String(i<s.current))
      el.disabled = s.finished || resized
    })
    const lines = s.offsets.slice(-4).map((d,i) =>
      '<div><span>#' + (s.measured - Math.min(4,s.measured) + i + 1) + '</span><span>' + format(d.dx) + '</span><span>' + format(d.dy) + '</span><b class="' +
      (d.outside?'failed':'verified') + '">' + rounded(d.distance) + ' px</b></div>').join('')
    let hint = ''
    if (resized) hint = t('Restore the original size to resume or reset to start again.', '恢复原有尺寸后可继续，也可重置并重新开始。')
    else if (s.finished) {
      if (!s.measured) hint = t('No pointer coordinates were observed. Keyboard or accessibility activation can still reach a control.', '没有观察到指针坐标。键盘或辅助功能也可以激活控件。')
      else if (s.misses) hint = t('An attempt missed the expected button. Compare results at the same window size and zoom.', '至少一次点击未命中预期按钮。请在相同的窗口尺寸和缩放下复测。')
      else if (!s.matches) hint = t('The expected input was missing or different at Finish.', '完成时输入框为空或内容不匹配。')
      else hint = t('This measures events received on this page. It cannot diagnose OS scaling or identify who clicked.', '结果仅代表本页面收到的事件，无法判断操作系统缩放或点击者身份。')
    } else if (latest && !latest.check.pass) hint = t('Miss recorded. The orange target is still active.', '已记录未命中。橙色目标仍处于激活状态。')
    else hint = t('The crosshair marks the center. Distance is measured from the center in CSS pixels.', '十字标记目标中心。距离以 CSS 像素计算。')
    $('readings').innerHTML = '<h2>' + title + '</h2><p>' + hint + '</p><div class="facts">' +
      pair(t('Targets activated','已激活目标'),s.current + ' / 3') + pair(t('Missed attempts','未命中次数'),s.misses) +
      pair(t('Median distance','距离中位数'),s.median == null ? '—' : rounded(s.median) + ' px') +
      pair(t('Field matches','输入值匹配'),s.finished ? (s.matches?t('Yes','是'):t('No','否')) : '—') + '</div>' +
      (lines ? '<div class="offsets"><div><span>#</span><span>Δx</span><span>Δy</span><span>' + t('Distance','距离') + '</span></div>' + lines + '</div>' : '')
  }
  function sizeChanged() {
    const b = board.getBoundingClientRect()
    return Math.abs(b.width-screen.width) > 0.5 || Math.abs(b.height-screen.height) > 0.5
  }
  function lockOnResize() {
    if (!run || run.summary().finished) return
    const changed = sizeChanged()
    if (changed === resized) return
    if (changed && !run.summary().attempts && !field.value) return reset()
    resized = changed
    field.disabled = changed
    $('finish').disabled = changed
    draw()
  }
  board.onclick = e => {
    if (!e.isTrusted || run.summary().finished) return
    if (sizeChanged()) { lockOnResize(); return }
    if (resized) lockOnResize()
    const next = run.summary().next
    if (!next) return
    const base = board.getBoundingClientRect()
    const rect = $('probe'+next).getBoundingClientRect()
    const landed = e.detail > 0 ? [e.clientX-base.x,e.clientY-base.y] : undefined
    latest = run.click({target:{x:rect.x-base.x,y:rect.y-base.y,width:rect.width,height:rect.height},
      landed, recipient:e.target.closest('[data-probe]')?.dataset.probe, elapsed:ms()})
    if (landed) {
      const point=document.createElement('i')
      point.className=latest.check.pass?'reached':'failed'
      point.style.left = (landed[0] / base.width * 100) + '%'
      point.style.top = (landed[1] / base.height * 100) + '%'
      $('dots').append(point)
    }
    draw()
    if (run.summary().attempts >= 60) complete()
  }
  function complete() {
    if (resized || run.summary().finished) return
    if (sizeChanged()) { lockOnResize(); return }
    run.finish({matches:field.value === testValue, elapsed:ms()})
    field.value = ''
    field.disabled = true
    $('finish').disabled = true
    root.querySelector('.probeExport').hidden = false
    draw()
  }
  $('inputTest').onsubmit = e => { e.preventDefault(); complete() }
  $('reset').onclick = reset
  $('inspectCheck').onclick = () => inspect(run.trace())
  $('saveCheck').onclick = () => save(JSON.stringify(run.trace(),null,2),'agent-check.trace.json','application/json')
  reset()
  const observer = new ResizeObserver(lockOnResize)
  observer.observe(board)
  return () => { observer.disconnect(); field.value=''; root.replaceChildren() }
}
