import { icon } from './icons.js'

let paint = 0

export function deltaLabel({ dx, dy, distance }, t) {
  const n = Math.round(Math.abs(dx)) + ' px'
  if (Math.abs(dy) < 1 && Math.abs(dx) >= 1) return dx < 0 ? t(n + ' left', '向左 ' + n) : t(n + ' right', '向右 ' + n)
  if (Math.abs(dx) < 1 && Math.abs(dy) >= 1) {
    const m = Math.round(Math.abs(dy)) + ' px'
    return dy < 0 ? t(m + ' up', '向上 ' + m) : t(m + ' down', '向下 ' + m)
  }
  return Math.round(distance) + ' px'
}

const fitted = n => Number(n.toFixed(2))
const pt = ([x, y]) => fitted(x) + ', ' + fitted(y)
const clamp = (x, a, b) => Math.min(Math.max(x, a), b)

function overlay(row, w, h, t) {
  const { step: s, delta } = row
  const box = s.target
  const actual = s.landed
  const point = actual || s.point
  if (!box && !point) return ''
  const ratio = Math.max(w / 1080, h / 648)
  const W = w / ratio, H = h / ratio
  const green = '#0a8264'
  const coral = '#e54420'
  const amber = '#bc6a00'
  const attrs = 'stroke-width="3" vector-effect="non-scaling-stroke"'
  let lines = ''
  function tag(cx, y, color, text, side) {
    const tw = Math.min(W, text.length * 10.1 + 27)
    const x = clamp(cx - tw / 2 + (side || 0), 2, W - tw - 2)
    return '<g transform="translate(' + x + ' ' + y + ')">' +
      '<rect width="' + tw + '" height="34" rx="7" fill="' + color + '" stroke="#fff" stroke-width="1.6"/>' +
      '<text x="' + tw / 2 + '" y="23" text-anchor="middle" fill="white" font-size="17" font-weight="650">' + text + '</text></g>'
  }
  let a, b
  if (box) {
    const x = box.x / ratio, y = box.y / ratio, bw = box.width / ratio, bh = box.height / ratio
    a = x + bw / 2
    b = y + bh / 2
    const rect = ' x="' + (x - 4) + '" y="' + (y - 4) + '" width="' + (bw + 8) + '" height="' + (bh + 8) + '" rx="13"'
    lines += '<rect' + rect + ' stroke="white" stroke-width="7" fill="none"/><rect' + rect + ' stroke="' + green + '" stroke-width="3.5" fill="none"/>'
    if (!delta?.outside && s.onTarget !== false) {
      lines += tag(a, y > 52 ? y - 48 : y + bh + 12, green, t('Target', '目标'))
    }
  }
  if (point) {
    const x = s.normalized ? point[0] * W : point[0] / ratio
    const y = s.normalized ? point[1] * H : point[1] / ratio
    const miss = delta?.outside || s.onTarget === false
    const color = !actual ? amber : miss ? coral : green
    if (box && miss) {
      const dir = Math.max(y, b) > 132 ? -1 : 1
      const lineY = clamp((dir < 0 ? Math.min(y, b) : Math.max(y, b)) + dir * 71, 38, H - 38)
      const bridge = 'M' + x + ' ' + (y + dir * 17) + 'V' + lineY + 'H' + a + 'V' + (b + dir * (box.height / ratio / 2 + 5))
      lines += '<path d="' + bridge + '" stroke="white" stroke-width="5" fill="none"/>' +
        '<path d="' + bridge + '" stroke="' + coral + '" stroke-width="2.3" stroke-dasharray="5 4" fill="none"/>'
      lines += tag((x + a) / 2, lineY - 17, coral, delta?.outside ? deltaLabel(delta, t) : t('Covered', '被遮挡'))
    }
    lines += '<g transform="translate(' + x + ' ' + y + ')"><circle r="25" fill="' + color +
      '" fill-opacity=".19"/><circle r="14" fill="' + color + '" stroke="white" stroke-width="3"/>'
    if (miss) lines += '<path d="M-5-5 5 5M-5 5 5-5" stroke="white" stroke-linecap="round" ' + attrs + '/>'
    else lines += '<circle r="4.5" fill="white"/>'
    lines += '</g>'
    if (!box) lines += tag(x, y > 70 ? y - 62 : y + 28, color, actual ? t('Observed', '实测') : t('Requested', '请求'))
  }
  return '<svg class="overlay" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true">' + lines + '</svg>'
}

async function decode(url) {
  const img = new Image()
  img.alt = ''
  img.src = url
  await img.decode()
  if (img.naturalWidth * img.naturalHeight > 24000000) throw new Error('Frame too large')
  return img
}
function diffCanvas(a, b) {
  if (a.naturalWidth !== b.naturalWidth || a.naturalHeight !== b.naturalHeight) throw new Error('Cannot compare different sizes')
  const canvas = document.createElement('canvas')
  canvas.width = a.naturalWidth
  canvas.height = a.naturalHeight
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  function pixels(img) {
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0)
    return ctx.getImageData(0, 0, canvas.width, canvas.height)
  }
  const src = pixels(a).data
  const result = pixels(b)
  const dst = result.data
  let changed = 0
  for (let i = 0; i < src.length; i += 4) {
    if (Math.max(Math.abs(dst[i] - src[i]), Math.abs(dst[i + 1] - src[i + 1]),
      Math.abs(dst[i + 2] - src[i + 2]), Math.abs(dst[i + 3] - src[i + 3])) > 24) {
      dst[i] = 255; dst[i + 1] = 86; dst[i + 2] = 32
      changed++
    } else {
      const dim = (dst[i] + dst[i + 1] + dst[i + 2]) / 7 + 12
      dst[i] = dim; dst[i + 1] = dim; dst[i + 2] = dim + 3
    }
    dst[i + 3] = 255
  }
  ctx.putImageData(result, 0, 0)
  return { canvas, changed: (100 * changed / (canvas.width * canvas.height)).toFixed(2) }
}

function protocolLog(trace, row, t, esc) {
  // A transcript can establish a request, a tool response and nothing further.
  const s = row.step
  const column = (label, value, color) =>
    '<div class="logEvent ' + color + '"><i></i><span>' + label + '</span><b>' + esc(value) + '</b></div>'
  const request = s.point ? '(' + pt(s.point) + ')' : t(s.action.replaceAll('_',' '), ({
    click:'点击',right_click:'右键',double_click:'双击',type:'输入',key:'按键',drag:'拖拽',move:'移动',
    observe:'观察',wait:'等待',scroll:'滚动'
  })[s.action] || '操作')
  const api = trace.source === 'OpenAI Responses'
  const repeated = row.codes.includes('repeat')
  const receipt = s.blocked ? t('Skipped','已跳过') : s.ok === false ? t('Error','错误') :
    s.ok === true ? 'OK' : s.detail === 'Call output recorded' ? t('Output only','仅有返回记录') :
    s.detail === 'Incomplete call output' ? t('Incomplete','不完整') : t('Missing','未记录')
  const title = s.blocked ? t('Skipped after a tool error','在前序工具出错后跳过') :
    s.ok === false ? t('The tool returned an error','工具返回错误') :
    repeated ? t('Same point requested twice','再次请求相同坐标') :
    api ? t('The model requested an action','模型请求了操作') :
    t('The app state is unknown','未获得应用状态')
  return '<div class="protocolLog"><span class="mono">' + esc(s.via) + '</span><strong>' +
    title + '</strong><div class="logPath">' +
    column(t('Request','请求'), request, 'requested') +
    column(t('Tool result','工具回执'), receipt, s.blocked ? '' : s.ok === true ? 'verified' : s.ok === false ? 'failed' : '') +
    column(t('App state','应用状态'), t('Unknown','未知'), '') +
    '</div><p>' + (api ? t('“Completed” refers to generation. There is no independent outcome check.',
      '“Completed” 表示指令已生成。记录中没有独立的结果验证。') :
      t('The log omits screen content here. Verify the outcome in the app.', '记录中没有这一步的画面，请在应用里确认操作结果。')) +
    '</p></div>'
}

function placeholder(trace, row, t, esc) {
  const s = row.step
  if (['OpenAI Responses','Claude Messages'].includes(trace.source) && !s.check && !s.landed && !s.target && s.via)
    return protocolLog(trace, row, t, esc)
  const note = trace.source.startsWith('Freefall') || trace.source.startsWith('DeskDive')
    ? t('This log does not store screenshots.', '这份日志没有保存截图。')
    : t('No screenshot attached to this step.', '这一步没有附带截图。')
  const clocks = Object.entries(s.clocks || {}).filter(([, value]) => value > 0)
  if (clocks.length) {
    const max = Math.max(...clocks.map(pair => pair[1]))
    return '<div class="clockChart"><h3>' + t('Action timing', '动作耗时') + '</h3>' +
      clocks.map(([k, v]) => '<div><span>' + k.replace('_',' ') + '</span><i style="width:' +
        100 * v / max + '%"></i><span>' + fitted(v) + ' ms</span></div>').join('') +
      '<p>' + note + '</p></div>'
  }
  const info = s.point ? t('Requested', '请求位置') + '  (' + pt(s.point) + ')' : s.detail
  return '<div class="emptyFrame">' + icon(s.action, 35) + '<strong>' + esc(s.label || s.action) +
    '</strong>' + (info ? '<code>' + esc(info) + '</code>' : '') + '<p>' + note + '</p></div>'
}

function sharedFrame(row, t) {
  const d = row.delta
  const diagram = d ? (() => {
    const length = Math.hypot(d.dx, d.dy)
    const ratio = Math.min(245 / Math.max(1, Math.abs(d.dx)), 112 / Math.max(1, Math.abs(d.dy)), 3.5)
    const x = 400 + d.dx * ratio, y = 232 + d.dy * ratio
    const color = d.outside ? '#ff805f' : '#65d2ac'
    let shape = '<circle cx="400" cy="232" r="28" stroke="#67ddae" fill="#67ddae13" stroke-width="2.5"/>' +
      '<path d="M400 194v76M362 232h76" stroke="#67ddae" stroke-width="2"/>'
    if (length) shape += '<path d="M400 232L' + x + ' ' + y + '" stroke="' + color + '" stroke-width="2" stroke-dasharray="6 5"/>'
    shape += '<circle cx="' + x + '" cy="' + y + '" r="12" fill="' + color + '" stroke="#191a1e" stroke-width="3"/>'
    const delta = 'Δx  ' + (d.dx>0?'+':'') + d.dx + '       Δy  ' + (d.dy>0?'+':'') + d.dy
    return '<svg width="100%" height="100%" viewBox="0 0 800 430" class="relativePlot" role="img" aria-label="' + delta + '">' +
      '<g fill="none" stroke="#34363d" stroke-width="1.2"><circle cx="400" cy="232" r="71"/><circle cx="400" cy="232" r="113"/><path d="M70 232H730M400 97V370"/></g>' + shape +
      '<text x="400" y="58" text-anchor="middle" fill="#f5f5f5" font-size="33" font-weight="580">' + d.distance + t(' px from center',' px 偏移') + '</text>' +
      '<text x="400" y="89" text-anchor="middle" fill="#a9adb7" font-size="17" style="font-family:geist-mono" xml:space="preserve">' + delta + '</text>' +
      '<text x="400" y="405" text-anchor="middle" fill="#b5b9c2" font-size="16">' +
      t('Target center → recorded event · diagram only', '目标中心 → 记录的落点 · 仅为相对位置示意') + '</text></svg>'
  })() : '<div class="emptyFrame">' + icon(row.step.action,36) + '<strong>' + row.step.action + '</strong><p>' +
    t('Shared report · screenshots and free text omitted', '分享报告 · 已省略截图和自由文本') + '</p></div>'
  return '<div class="empty">' + diagram + '</div>'
}

export async function paintFrame({ trace, row, mode, marks, t, esc, eventLog }) {
  const request = ++paint
  const node = document.getElementById('frame')
  const s = row.step
  if (trace.source === 'Shared report') {
    node.classList.add('layoutOnly')
    node.innerHTML = sharedFrame(row, t)
    node.style.setProperty('--ratio', 800/430)
    node.dataset.step = row.index + 1
    return
  }
  const before = trace.frames[s.before]
  const after = trace.frames[s.after]
  const url = mode === 'before' ? before : after
  const screen = trace.screen
  let w = screen?.width || 1080, h = screen?.height || 648
  const children = []
  let caption = ''
  try {
    if (mode === 'diff' && before && after) {
      const [a, b] = await Promise.all([decode(before), decode(after)])
      if (request !== paint) return
      const { canvas, changed } = diffCanvas(a, b)
      children.push(canvas)
      w = screen?.width || canvas.width
      h = screen?.height || canvas.height
      caption = changed + t('% pixels changed · threshold 24/255', '% 像素变化 · 阈值 24/255')
    } else if (url) {
      const img = await decode(url)
      if (request !== paint) return
      w = screen?.width || img.naturalWidth
      h = screen?.height || img.naturalHeight
      img.alt = t('Recorded screen', '录制画面')
      children.push(img)
    }
    if (!children.length) {
      if ((screen && (s.target || s.point || s.landed)) || s.normalized) {
        caption = s.normalized ? t('Normalized layout · requested point only', '归一化视图 · 仅请求位置') : t('Coordinate map · no screenshot', '坐标示意 · 无截图')
      } else {
        w = 1080; h = 648
        const empty = document.createElement('div')
        empty.className = 'empty'
        empty.innerHTML = eventLog ?? placeholder(trace, row, t, esc)
        children.push(empty)
      }
    }
    node.replaceChildren(...children)
    node.classList.toggle('layoutOnly', !url)
    if (marks && mode !== 'diff' && (url || screen || s.normalized))
      node.insertAdjacentHTML('beforeend', overlay(row, w, h, t))
    if (caption) node.insertAdjacentHTML('beforeend', '<div class="frameNote">' + caption + '</div>')
  } catch {
    if (request !== paint) return
    node.innerHTML = '<div class="empty">' + t('Cannot display this frame. Check the image format and size.', '画面无法显示，请检查格式和尺寸。') + '</div>'
  }
  node.style.setProperty('--ratio', w / h)
  node.dataset.step = row.index + 1
}
