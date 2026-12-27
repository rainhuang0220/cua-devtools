import { VERSION } from './analyze.js'

// Accept one chronological conversation. Never evaluate an action, read a remote
// frame, or project a message, tool argument string or call ID into the trace.
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v)
const kinds = new Map(Object.entries({
  left_click: 'click', right_click: 'right_click', double_click: 'double_click',
  click: 'click', middle_click: 'click', triple_click: 'click',
  keypress: 'key', key: 'key', hold_key: 'key', type: 'type', scroll: 'scroll',
  mouse_move: 'move', move: 'move', left_click_drag: 'drag', drag: 'drag',
  wait: 'wait', screenshot: 'observe', cursor_position: 'observe', zoom: 'observe'
}))

function *items(records) {
  for (const r of records) {
    if (r.type === 'response.completed' && Array.isArray(r.response?.output)) yield* r.response.output
    else if (Array.isArray(r.messages)) yield* r.messages
    else if (r.type === 'computer_call_output' || r.type === 'tool_use' || r.type === 'computer_call') yield r
    else if (Array.isArray(r.input) || Array.isArray(r.output)) {
      if (Array.isArray(r.input)) yield* r.input
      if (Array.isArray(r.output)) yield* r.output
    } else yield r
  }
}

function *blocks(records) {
  for (const item of items(records)) {
    if (!object(item)) continue
    if (['assistant','user'].includes(item.role) && Array.isArray(item.content)) yield* item.content
    else yield item
  }
}

function insist(b, msg) {
  if (!b) throw new Error(msg)
}

function asStep(kind, args, provider) {
  insist(typeof kind === 'string' && kind.length > 0 && object(args), 'Invalid computer action.')
  let action = kinds.get(kind) || 'action'
  if (kind === 'click' && args.button === 'right') action = 'right_click'
  const s = { action }
  if (kind === 'zoom') s.label = 'Zoomed region'
  if (kind === 'triple_click') s.label = 'Triple click'
  if (kind === 'middle_click' || (kind === 'click' && args.button === 'middle')) s.label = 'Middle click'
  if (action === 'action') s.label = 'Other computer action'
  if (['click','right_click','double_click','move','scroll','drag'].includes(action)) {
    if (provider === 'Claude Messages') {
      if (args.coordinate != null) s.point = args.coordinate
    } else if (args.x != null || args.y != null) s.point = [args.x, args.y]
    else if (kind === 'drag' && Array.isArray(args.path) && args.path.length) {
      const end = args.path.at(-1)
      s.point = [end?.x,end?.y]
    }
  }
  return s
}

function image(block, provider) {
  if (provider === 'OpenAI Responses') {
    const shot = block.output
    return shot?.type === 'computer_screenshot' && typeof shot.image_url === 'string' &&
      shot.image_url.startsWith('data:image/') ? shot.image_url : null
  }
  if (!Array.isArray(block.content)) return null
  const images = block.content.filter(part => part?.type === 'image')
  const src = images.length === 1 && images[0].source
  if (src?.type !== 'base64' || !['image/png','image/jpeg','image/webp'].includes(src.media_type) ||
    typeof src.data !== 'string') return null
  return 'data:' + src.media_type + ';base64,' + src.data
}

function halted(content) {
  const msg = typeof content === 'string' ? content :
    Array.isArray(content) && content.length === 1 && content[0]?.type === 'text' ? content[0].text : null
  return msg === 'Not executed: an earlier computer action in this turn failed.'
}

export function fromProtocols(records) {
  const calls = new Map()
  const steps = []
  const frames = Object.create(null)
  const ids = new Map()
  let source
  let previous
  let total = 0

  function capture(data) {
    if (!ids.has(data)) {
      const key = 'image' + (ids.size + 1)
      ids.set(data,key)
      frames[key] = data
    }
    return ids.get(data)
  }

  function start(provider, id, actions, modern = false) {
    insist(!source || source === provider, 'Choose a single computer-use conversation per file.')
    source = provider
    insist(typeof id === 'string' && id.length > 0 && id.length <= 512, 'Missing or invalid computer call ID.')
    insist(!calls.has(id), 'Duplicate computer call ID. Export each turn only once.')
    insist(actions.length && steps.length + actions.length <= 25000, 'Empty computer call or too many steps.')
    const group = { last: null, done: false, modern }
    calls.set(id, group)
    for (let i = 0; i < actions.length; i++) {
      const args = actions[i]
      const kind = provider === 'OpenAI Responses' ? args?.type : args?.action
      const s = asStep(kind, args, provider)
      s.via = 'Call ' + calls.size + (actions.length > 1 ? ' · ' + (i+1) + '/' + actions.length : '')
      s.detail = 'Request only'
      // A batch returns one screenshot. Intermediate states were never observed.
      if (i === 0 && previous?.frame && kind !== 'zoom') s.before = previous.frame
      steps.push(s)
      group.last = s
      group.zoom = kind === 'zoom'
    }
    previous = group
  }

  function finish(provider, id, block) {
    const call = calls.get(id)
    if (provider !== source || !call) {
      previous = null
      return
    }
    insist(!call.done, 'Duplicate computer result. Export each turn only once.')
    call.done = true
    const s = call.last
    if (source === 'Claude Messages') {
      insist((call.modern && block.toolset_name === 'computer') || (!call.modern && block.toolset_name == null),
        'Mismatched toolset on computer result.')
      insist(block.is_error === undefined || typeof block.is_error === 'boolean', 'Invalid tool result status.')
      if (block.is_error && halted(block.content)) {
        s.blocked = true
        s.detail = 'Skipped after earlier failure'
        return
      }
      s.ok = !block.is_error
      s.detail = s.ok ? 'Tool result received' : 'Tool returned an error'
      if (!s.ok) return
    } else {
      // Status describes the API item. No inference about any individual action.
      s.detail = 'Call output recorded'
      if (['failed','incomplete','in_progress'].includes(block.status)) {
        s.detail = 'Incomplete call output'
        return
      }
    }
    const url = image(block,provider)
    if (url) {
      s.after = capture(url)
      if (!call.zoom) call.frame = s.after
    }
  }

  for (const b of blocks(records)) {
    insist(++total <= 100000, 'Too many message blocks. Select a smaller time range.')
    if (!object(b)) continue
    if (b.type === 'computer_call') {
      start('OpenAI Responses', b.call_id, Array.isArray(b.actions) ? b.actions : [b.action])
    } else if (b.type === 'computer_call_output') {
      finish('OpenAI Responses', b.call_id, b)
    } else if (b.type === 'tool_use' && b.toolset_name === 'computer') {
      insist(object(b.input), 'Invalid computer tool input.')
      start('Claude Messages', b.id, [{...b.input,action:b.name}], true)
    } else if (b.type === 'tool_use' && b.name === 'computer' && b.toolset_name == null) {
      start('Claude Messages', b.id, [b.input])
    } else if (b.type === 'tool_result') {
      finish('Claude Messages', b.tool_use_id, b)
    } else if (['tool_use','function_call','function_call_output','image','input_image'].includes(b.type)) {
      previous = null
    }
  }
  return source ? [{format:VERSION,source,title:source + ' · Computer use',steps,frames}] : null
}
