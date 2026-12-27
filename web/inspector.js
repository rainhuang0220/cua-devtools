import { issues, isClick, active } from '../src/analyze.js'
import { icon } from './icons.js'
import { deltaLabel } from './frame.js'

const zh = {
  missed: ['点击偏离目标', '检查截图缩放比例与视口大小，执行前重新读取目标位置。'],
  covered: ['点击被其他元素接收', '检查遮罩、层级及从观察到执行之间的页面变化。'],
  mismatch: ['状态检查失败', '检查页面状态，确认预期变化出现后再报告完成。'],
  check_error: ['状态检查出错', '检查函数未能返回布尔值。请先排查检查逻辑或等待超时，应用的实际结果仍然未知。'],
  rejected: ['操作失败', '核对执行结果、焦点和权限。后续重试可能已经恢复。'],
  blocked: ['操作被拦截', '检查策略与授权记录，保留现有的安全保护。'],
  gap: ['事件缺失', '记录不完整，请先采集完整会话再下结论。'],
  repeat: ['重复点击', '相同坐标再次出现，两次点击之间没有验证成功的记录。请检查是否陷入重试。'],
  claim: ['完成声明未经验证', '报告了完成，但最后一次操作没有通过结果检查。'],
  unchecked: ['未验证结果', '这条记录没有提供明确的结果检查。'],
  paused: ['会话已暂停', '可查看授权与人工接管记录。当前日志可能没有记录原因。'],
  dry: ['模拟运行', '本步骤是模拟执行，无法证明应用状态发生变化。']
}
export const pad = n => String(n).padStart(2, '0')
const xy = p => p.map(n => String(Number(n.toFixed(2)))).join(', ')
export const duration = ms => ms >= 1000 ? Number((ms / 1000).toFixed(2)) + ' s' : Number(ms.toFixed(1)) + ' ms'
const trim = s => s.length > 34 ? s.slice(0, 32) + '…' : s
const names = { verified:'已验证', failed:'失败', info:'信息', warning:'注意', unverified:'未验证' }
const actions = { action:'操作', click:'点击', double_click:'双击', right_click:'右键', type:'输入', done:'完成',
  verify:'验证', move:'移动', drag:'拖拽', wait:'等待', key:'按键', open:'打开', observe:'观察', focus:'聚焦',
  scroll:'滚动', pause:'暂停', resume:'继续', policy:'策略', review:'审批', stop:'停止', gap:'缺失' }
export const cap = s => s[0].toUpperCase() + s.slice(1).replaceAll('_', ' ')
export const actionName = (action,t) => t(cap(action), actions[action] || '操作')
export const statusName = (status, t) => t(cap(status), names[status])
export const glyph = s => isClick(s.action) ? 'click' : s.action === 'observe' ? 'eye' : s.action === 'verify' ? 'yes' : s.action
export const statusIcon = status => ({ verified: 'yes', failed: 'no', unverified: 'query', info: 'dot', warning: 'flag' })[status]
export const issueText = (code, t, i = 0) => t(issues[code][i], zh[code][i])

function kv(k,v,cls='') {
  return '<div class="kv"><span>' + k + '</span><strong class="' + cls + '">' + v + '</strong></div>'
}

export function inspect({ trace, row, demo, t, esc }) {
  const { step: s, index, status, codes, delta } = row
  const action = actionName(s.action,t)
  const check = s.check
  const target = s.target
  const first = codes[0]
  let title = first ? issueText(first, t) : s.label || action
  let hint = first ? issueText(first, t, 1) : ''
  if (delta?.outside) title = t(deltaLabel(delta,t) + (Math.abs(delta.dx) < 1 || Math.abs(delta.dy) < 1 ? ' of target' : ' from center'), '偏离目标 ' + Math.round(delta.distance) + ' px')
  if (trace.source==='Playwright trace') {
    if (s.action==='verify' && s.check) {
      title = s.check.pass ? t('Assertion passed','断言通过') : t('Assertion failed','断言失败')
      hint = t('Playwright Test recorded this result. Inspect the preceding call without assuming it caused the result.',
        '此处显示 Playwright Test 的断言结果。可以检查前一步调用，不能仅凭先后顺序确定因果。')
    } else if (s.point && !s.landed && s.ok !== false) {
      hint = t('This is a requested coordinate from the trace. Playwright did not record a delivered event here.',
        '记录中只有 Playwright 请求的坐标，没有实际投递到页面的点击事件。')
    }
  }
  if (demo === 'miss' && index === 5) {
    hint = t('The agent reported “Email sent”. The page saved a draft instead.', 'Agent 声称「邮件已发送」，页面实际保存了草稿。')
  } else if (demo === 'fixed' && index === 5) {
    title = t('Right on target', '命中目标')
    hint = t('The click used the live button bounds. The page confirmed delivery in this test mailbox.', '点击使用了按钮当前的位置。测试邮箱已显示发送成功。')
  } else if (demo === 'empty' && index === 1) {
    title = t('The field stayed empty', '收件人仍为空')
    hint = t('The input lost focus. The keyboard call succeeded, but the field value did not match.', '输入框失去焦点。键盘调用成功，但输入框的实际值与预期不符。')
  }
  const checkLine = (name, pass, ok, fail) => {
    const tag = pass == null ? 'neutral' : pass ? 'verified' : 'failed'
    return '<div class="checkLine ' + tag + '">' + icon(pass == null ? 'query' : pass ? 'yes' : 'no', 18) +
      '<span>' + esc(name) + '</span><b>' + (pass == null ? '—' : pass ? ok : fail) + '</b></div>'
  }
  let details = ''
  if (trace.source === 'Shared report' && delta) {
    details += kv(t('Relative X', '横向偏移'),delta.dx+' px','mono')
    details += kv(t('Relative Y', '纵向偏移'),delta.dy+' px','mono')
  }
  if (target) {
    details += kv('<i class="swatch aim"></i>' + t('Target', '预期目标'), esc(target.name || s.label || action))
    details += kv(t('Center', '中心坐标'), xy([target.x + target.width / 2, target.y + target.height / 2]), 'mono')
  }
  if (s.hit) details += kv('<i class="swatch ' + (s.onTarget === false || delta?.outside ? 'miss' : 'aim') + '"></i>' + t('Hit', '实际命中'), esc(s.hit))
  if (s.landed) details += kv(t('Click event', '点击事件'), xy(s.landed), 'mono')
  if (s.point && (!s.landed || xy(s.landed) !== xy(s.point)))
    details += kv(s.normalized ? t('Requested (0–1)', '请求位置 (0–1)') : t('Requested', '请求坐标'), xy(s.point), 'mono')
  if (s.onTarget != null && !s.hit) details += kv(t('On target', '命中目标'), s.onTarget ? t('Yes','是') : t('No','否'))
  if (isClick(s.action) && !s.landed && !s.onTarget && (target || s.point))
    details += kv(t('Observed click', '实际点击'), t('Not recorded', '未记录'))
  if (s.display != null) details += kv(t('Display', '显示器'), '#' + s.display)
  if (s.label && !target && s.label !== title) details += kv(t('Label', '标签'), esc(s.label))
  if (s.via) details += kv(t('Via', '来源'), esc(s.via), 'mono')
  if (s.detail) details += kv(t('Record', '记录'), esc(s.detail))
  if (s.costUsd != null) details += kv(t('Cost', '费用'), '$' + s.costUsd, 'mono')
  if (s.tokens != null) details += kv('Tokens', String(s.tokens), 'mono')
  let checks = ''
  if (s.ok != null) checks += checkLine(t('Tool call', '工具调用'), s.ok, 'OK', t('Error','错误'))
  if (s.checkError) checks += checkLine(t('State check','状态检查'), false, '', t('Error','出错'))
  else if (check || (active(s.action) && !s.dryRun && !s.blocked))
    checks += checkLine(check?.name || t('No outcome check','未执行结果检查'), check?.pass, t('Pass','通过'), t('Fail','失败'))
  const swap = demo === 'miss' || demo === 'fixed'
  return '<div class="insHead"><span class="stepno">' + t('STEP ','步骤 ') + pad(index + 1) + '</span>' +
    '<span class="badge ' + status + '">' + icon(statusIcon(status), 14) + statusName(status, t) + '</span></div>' +
    '<div class="inspectionBody"><div class="eventName">' + icon(glyph(s),17) + action +
    (s.ms != null ? '<span>' + duration(s.ms) + '</span>' : '') + '</div>' +
    '<h2>' + esc(title) + '</h2>' + (hint ? '<p>' + esc(hint) + '</p>' : '') +
    (details ? '<div class="facts">' + details + '</div>' : '') +
    (checks ? '<div class="checks">' + checks + '</div>' : '') +
    (s.action === 'done' && index > 0 ? '<button id="evidence" class="wide bordered">' + icon('left') + t('Inspect preceding step', '查看上一步') + '</button>' : '') +
    '</div>' + (swap ? '<div class="swap"><button class="wide bordered" id="swap">' + icon(demo === 'miss' ? 'target' : 'rewind') +
      (demo === 'miss' ? t('Compare fixed run','对比修复后的运行') : t('Back to missed click','返回点击偏移案例')) + icon('arrow') + '</button></div>' : '')
}
