import { calibrationTrace, targets, diagnose } from '../src/calibration.js'
import { icon } from './icons.js'

const $ = id => document.getElementById(id)
const px = v => Number(v.toFixed(1))
const signed = v => (px(v)>0?'+':'') + px(v)

function plot(screen, goals, hits, finished) {
  const line = (a,b) => '<path d="M' + a.join(' ') + 'L' + b.join(' ') + '" stroke="#ff9b78" stroke-width="2" stroke-dasharray="4 4"/>'
  const point = (p,color,r) => '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + r + '" fill="' + color + '" stroke="#15171a" stroke-width="2"/>'
  const path = hits.map((p,i)=>{
    const g = goals[i]
    const ok = Math.hypot(g[0]-p[0],g[1]-p[1]) <= 5
    return '<g opacity="' + (finished?1:0.5) + '">' +
      (!ok ? line(g,p) : '') +
      '<circle cx="' + g[0] + '" cy="' + g[1] + '" r="11" fill="#69d6ae23" stroke="#69d6ae" stroke-width="1.7"/>' +
      point(p,ok?'#69d6ae':'#ff825b',6) + '</g>'
  })
  return '<svg aria-hidden="true" width="100%" height="100%" viewBox="0 0 ' + screen.width + ' ' +
    screen.height + '" preserveAspectRatio="none">' + path.join('') + '</svg>'
}

export function mountCalibration({t, close, inspect, copy, save, switchTest, example}) {
  const root = $('checkup')
  const prompt = t(
    'Stay in this tab. Click the center of each orange crosshair once, in order from 1 to 8. Wait for the number to change after every click. Stop on the result or if the number stays the same. Ignore the other dots.',
    '只在当前页面操作。从 1 到 8 各点击一次橙色十字的中心。每次点击后等待数字变化。看到结果或数字没有变化就停止。忽略其他小圆点。'
  )
  root.innerHTML = '<div class="probeHead"><div><h1>' + t('Measure click drift','测量点击偏移') + '</h1><p>' +
    t('Find a fixed offset or a scaling pattern with eight clicks.', '用八次点击检查是否存在固定偏移或缩放偏差。') +
    '</p></div><div class="probeNav"><button id="switchTest" class="bordered">' + icon('key') + t('Quick check','快速检测') +
    '</button><button id="backViewer" class="bordered">' + icon('left') + t('Back to viewer','返回回放') + '</button></div></div>' +
    '<div class="probeLayout"><div class="box playground"><div class="probeBar"><span id="required" aria-live="polite"></span><span id="boardSize"></span></div>' +
    '<div id="calibrationBoard" role="group" aria-label="' + t('Pointer calibration area','指针校准区') + '">' +
    '<div id="vectors"></div><div id="aim"><b></b></div></div>' +
    '<div class="probeBar plotKey"><span><i></i>' + t('Center','目标中心') + '</span><span><i></i>' +
    t('Off-center click','偏离的点击') + '</span><span id="progress"></span></div></div>' +
    '<div class="box probeSide"><div class="insHead"><span class="stepno" id="resultsTitle"></span><button id="reset">' + icon('rewind',14) +
    t('Reset','重置') + '</button></div><div id="readings" aria-live="polite"></div>' +
    '<div id="calExports" class="probeExport" hidden><button class="wide primary" id="inspectCal">' + icon('monitor') +
    t('Inspect trace','查看记录') + '</button><button class="wide bordered" id="saveCal">' + icon('download') +
    t('Save JSON','保存 JSON') + '</button></div>' +
    '<div id="calTry" class="probeExport"><button id="demoShift" class="wide bordered">' + icon('play') +
    t('Preview a fixed offset','查看固定偏移示例') + '</button><button id="demoScale" class="wide bordered">' + icon('play') +
    t('Preview a scale error','查看缩放偏差示例') + '</button></div>' +
    '<div id="calNew" class="probeExport" hidden><button class="wide primary" id="startCal">' + icon('target') +
    t('Test your agent','检测自己的 Agent') + '</button></div></div></div>' +
    '<div class="box directions calPrompt"><div><h3>' + icon('copy') + t('Give your agent this instruction','把这段指令交给你的 Agent') +
    '</h3><textarea readonly id="taskPrompt" aria-label="' + t('Test prompt','测试指令') + '"></textarea></div>' +
    '<button id="copyPrompt" class="primary">' + icon('copy') + t('Copy prompt','复制指令') + '</button></div>' +
    '<a class="mapLink bordered" target="_blank" rel="noopener noreferrer" href="https://rainhuang0220.github.io/cua-devtools/coordinates/' + t('','zh/') + '">' +
    icon('target') + t('Convert screenshot coordinates','换算截图坐标') + icon('link',14) + '</a>' +
    '<p class="probePrivacy">' + icon('shield',15) + t('Only in-grid clicks are measured. The estimate applies to this grid. It cannot identify an OS setting or change your system.',
      '只测量网格内落点。估算只适用于当前网格，无法判定操作系统设置，也不会更改系统。') + '</p>'
  const board = $('calibrationBoard')
  const aim = $('aim')
  $('taskPrompt').value = prompt
  $('copyPrompt').onclick = () => copy(prompt,$('copyPrompt'),$('taskPrompt'))
  $('backViewer').onclick = close
  $('switchTest').onclick = () => switchTest('check')
  let screen, goals, hits, trace, resized, simulated
  const fact = (key,val) => '<div class="kv"><span>' + key + '</span><strong class="mono">' + val + '</strong></div>'
  const pair = (label,v) => fact(label, v.map(signed).join(', ') + ' px')
  function draw() {
    const i = hits.length
    const done = i === goals.length
    aim.hidden = done || resized
    if (!aim.hidden) {
      aim.style.left = goals[i][0] + 'px'
      aim.style.top = goals[i][1] + 'px'
      aim.querySelector('b').textContent = i+1
    }
    $('vectors').innerHTML = plot(screen,goals,hits,done)
    $('progress').innerHTML = goals.map((_,idx)=>'<i class="' + (idx<i?'filled':idx===i?'next':'') + '"></i>').join('')
    $('boardSize').textContent = Math.round(screen.width) + ' × ' + Math.round(screen.height) + ' CSS px'
    $('required').textContent = resized ? t('Size changed','尺寸变化') :
      simulated ? t('Simulated example','模拟示例') : done ? t('8 / 8 measured','已测 8 / 8') :
      t('Click center ','点击中心 ') + (i+1) + ' / 8'
    $('resultsTitle').textContent = simulated ? t('EXAMPLE','示例') : t('MEASUREMENT','测量结果')
    $('calExports').hidden = !done || simulated
    $('calTry').hidden = done || i > 0 || resized
    $('calNew').hidden = !simulated && !resized
    root.querySelector('.calPrompt').hidden = simulated
    board.classList.toggle('inactive',done || resized)
    let title, hint, stats = ''
    if (resized) {
      title = t('Grid size changed','网格尺寸已变化')
      hint = t('Restore the original size to resume. Reset to start at this size.', '恢复原有尺寸后可继续。点击重置可按当前尺寸重新开始。')
    } else if (done) {
      trace = calibrationTrace(screen,hits,simulated)
      const s = diagnose(trace)
      ;[title,hint] = {
        aligned:[t('Within 5 px','误差在 5 px 内'),t('All eight events landed within tolerance. No correction indicated here.','八次落点全部在容差内。本次测试未发现需要修正的偏移。')],
        shift:[t('Fixed offset','固定偏移'),t('Check the origin of your screenshot crop and window. X is positive to the right, Y down.','检查截图裁剪原点与窗口原点。X 向右为正，Y 向下为正。')],
        scale:[t('Scale pattern','缩放偏差'),t('Check the screenshot and input sizes. The factors below map intended to observed points in this grid.','核对截图尺寸和输入坐标范围。以下系数描述网格内目标位置到实测位置的变化。')],
        inconsistent:[t('Inconsistent offsets','偏移不稳定'),t('A single shift or scale does not explain the readings. Repeat at a fixed zoom and window size.','单一偏移或缩放无法解释读数。请固定缩放和窗口尺寸后复测。')]
      }[s.kind]
      stats = fact(t('Max distance','最大距离'),px(s.maxError)+' px')
      if (s.kind === 'scale') stats += fact(t('Scale X, Y','缩放 X, Y'),s.scale.map(v=>Number(v.toFixed(3))).join(', '))
      if (s.kind === 'shift' || s.kind === 'scale') {
        stats += pair(t('Offset X, Y','偏移 X, Y'),s.offset) +
          fact(t('5 fit points · worst','5 点拟合最大误差'),px(s.fitMax)+' px') +
          fact(t('3 test points · worst','3 点复核最大误差'),px(s.holdoutMax)+' px')
      }
    } else {
      title = i < 5 ? t('Place five clicks','采集五个落点') : t('Check three more','再复核三个点')
      hint = t('Click the orange crosshair once per number. Each click advances, including misses. Keep the window and zoom fixed.','每个数字只点击一次橙色十字。即使点偏也会前进。保持窗口和缩放不变。')
      stats = fact(t('Fit points','拟合点'),Math.min(i,5)+' / 5') +
        fact(t('Test points','复核点'),Math.max(0,i-5)+' / 3')
      if (i) stats += pair(t('Last offset','上次偏移'),hits[i-1].map((v,d)=>v-goals[i-1][d]))
    }
    $('readings').innerHTML = '<h2>' + title + '</h2><p>' + hint + '</p>' +
      (stats ? '<div class="facts">' + stats + '</div>' : '')
  }

  function start(mode) {
    const r = board.getBoundingClientRect()
    if (r.width < 100 || r.height < 100) return
    screen = {width:r.width,height:r.height}
    goals = targets(screen)
    resized = false
    trace = null
    simulated = mode === 'scale' || mode === 'shift'
    hits = !simulated ? [] : goals.map(([x,y]) => mode === 'scale' ?
      [1.2*x-screen.width*.1, 1.2*y-screen.height*.1] :
      [x + Math.min(87,screen.width*.17), y - Math.min(18,screen.height*.12)])
    draw()
  }
  function sizeChanged() {
    const r = board.getBoundingClientRect()
    return Math.abs(r.width-screen.width)>.5 || Math.abs(r.height-screen.height)>.5
  }
  function onResize() {
    if (!screen) return start()
    if (hits.length === goals.length) return
    const changed = sizeChanged()
    if (changed === resized) return
    if (!hits.length) return start()
    // Screenshot clients can briefly resize the page and restore it. Accept
    // another observation only after the original grid dimensions return.
    resized = changed
    draw()
  }
  board.onclick = e => {
    if (!screen || !e.isTrusted || !e.detail || hits.length === goals.length) return
    if (sizeChanged()) return onResize()
    if (resized) onResize()
    const r = board.getBoundingClientRect()
    const x = e.clientX - r.x, y = e.clientY - r.y
    if (x < 0 || y < 0 || x >= screen.width || y >= screen.height) return
    hits.push([x,y])
    draw()
  }
  $('saveCal').onclick = () => save(JSON.stringify(trace,null,2),'calibration.trace.json','application/json')
  $('inspectCal').onclick = () => inspect(trace)
  $('reset').onclick = $('startCal').onclick = () => switchTest('calibrate')
  $('demoShift').onclick = () => switchTest('shift')
  $('demoScale').onclick = () => switchTest('scale')
  start(example)
  const observer = new ResizeObserver(onResize)
  observer.observe(board)
  return () => { observer.disconnect(); root.replaceChildren() }
}
