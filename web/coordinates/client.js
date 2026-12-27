import { geometry, presets, project, snippet } from './math.js'

const $ = id => document.getElementById(id)
const all = query => [...document.querySelectorAll(query)]
const zh = document.documentElement.lang === 'zh-CN'
const t = (en,cn) => zh ? cn : en
const keys = Object.keys(presets.resize)
const source = $('surface'), target = $('mapped')
const [before,after] = all('.art')
const selected = source.querySelector('.selected')
const raw = target.querySelector('.raw'), projected = target.querySelector('.projected')
const line = $('path').querySelector('line')
const coords = () => Object.fromEntries(keys.map(k=>[k,$(k).valueAsNumber]))
const pretty = v => Number(v.toFixed(4))
let preset, fileUrl, imageDefaults, language='python', timer, request=0

function notice(text) {
  clearTimeout(timer)
  $('toast').textContent = text
  $('toast').hidden = false
  timer = setTimeout(()=>$('toast').hidden=true,3800)
}

function fit(frame,w,h) {
  const {clientWidth,clientHeight} = frame.parentNode
  const scale = Math.min((clientWidth-32)/w,(clientHeight-32)/h)
  frame.style.width = Math.max(1,w*scale) + 'px'
  frame.style.height = Math.max(1,h*scale) + 'px'
}

function box(el,x,y,w,h) {
  for (const [key,v] of Object.entries({left:x,top:y,width:w,height:h}))
    el.style[key] = 100*v+'%'
}
function marker(el,x,y) {
  el.hidden = x<0 || x>=1 || y<0 || y>=1
  el.style.left = 100*x+'%'
  el.style.top = 100*y+'%'
}

function render() {
  const p = coords()
  const {iw,ih,x,y,l,t:top,ox,oy,ow,oh} = p
  $('local').hidden = !fileUrl
  for (const btn of all('[data-preset]')) {
    btn.hidden = !!fileUrl
    btn.setAttribute('aria-pressed', String(btn.dataset.preset===preset))
  }
  for (const btn of all('[data-lang]')) btn.setAttribute('aria-pressed',String(btn.dataset.lang===language))
  for (const el of [selected,projected,raw]) el.hidden=true
  $('path').setAttribute('hidden','')
  $('copyCode').disabled = $('copyPoint').disabled = true
  $('explanation').classList.remove('error')
  $('imageSize').textContent = $('outputSize').textContent = ''
  try {
    const g = geometry(p)
    $('imageSize').textContent = iw+' × '+ih
    $('outputSize').textContent = ow+' × '+oh
    fit(source,iw,ih)
    fit(target,ow,oh)
    if (fileUrl) {
      box(before,0,0,1,1)
      box(after,-l/g.width,-top/g.height,iw/g.width,ih/g.height)
    } else {
      box(before,l/iw,top/ih,g.width/iw,g.height/ih)
      box(after,0,0,1,1)
    }
    marker(selected,x/iw,y/ih)
    const {point:[u,v],sx,sy} = project(p)
    const a = (u-ox)/ow, b = (v-oy)/oh
    const ax = (x-ox)/ow, ay = (y-oy)/oh
    marker(projected,a,b)
    marker(raw,ax,ay)
    const distance = Math.hypot(u-x,v-y)
    raw.hidden ||= distance < .01
    if (!raw.hidden) {
      line.setAttribute('x1',ax*100)
      line.setAttribute('y1',ay*100)
      line.setAttribute('x2',a*100)
      line.setAttribute('y2',b*100)
      $('path').removeAttribute('hidden')
    }
    const warning = distance < .01 ? t('The point already matches.', '该点无需换算。') : raw.hidden ?
      t('The original point falls outside the input area.', '原始坐标落在输入区域之外。') :
      t('The red × is the unconverted point, ', '红色 × 为原始坐标，与换算结果相距 ') +
      Number(distance.toFixed(1)) + t(' units from the green target.', ' 个单位。')
    $('explanation').textContent = 'X × '+pretty(sx)+'   ·   Y × '+pretty(sy)+'     '+warning
    $('mobilePoint').textContent = $('answer').textContent = '('+pretty(u)+', '+pretty(v)+')'
    $('resultCode').textContent = snippet(p,language)
    $('copyCode').disabled = $('copyPoint').disabled = false
  } catch (e) {
    const errors = {
      size:t('Use integer image dimensions and positive input dimensions.', '图像尺寸须为正整数，输入区域尺寸须为正数。'),
      bounds:t('Choose a point inside the image.', '请在图像范围内选择坐标。'),
      padding:t('Padding must be whole pixels and leave a nonempty image.', '留白应为非负整数且不能占满整张图像。'),
      bar:t('The selected point is in the padding. Pick a point in the image content.', '目标落在留白区。请在有效图像内容中选择位置。')
    }
    $('explanation').textContent = errors[e.message] || t('Fill in all fields with numbers between −1,000,000 and 1,000,000.', '请填写全部字段，数值范围为 −1,000,000 至 1,000,000。')
    $('explanation').classList.add('error')
    $('resultCode').textContent = $('explanation').textContent
    $('mobilePoint').textContent = $('answer').textContent = '—'
  }
}

function clearImage() {
  request++
  if (fileUrl) URL.revokeObjectURL(fileUrl)
  fileUrl = imageDefaults = null
  for (const el of all('.art img')) {
    el.hidden=true
    el.removeAttribute('src')
    el.previousElementSibling.removeAttribute('hidden')
  }
  $('iw').readOnly = $('ih').readOnly = false
  $('clearImage').hidden=true
  $('file').value=''
}

function choose(key) {
  clearImage()
  preset = key
  for (const k of keys) $(k).value = presets[key][k]
  $('bars').open = key === 'pad'
  render()
}

function fromFile(file) {
  if (!file || !['image/png','image/jpeg','image/webp'].includes(file.type) || file.size>12*1024*1024)
    return notice(t('Choose a PNG, JPEG or WebP up to 12 MiB.', '请选择不超过 12 MiB 的 PNG、JPEG 或 WebP。'))
  const run = ++request
  const src = URL.createObjectURL(file)
  const img = new Image()
  img.onload = () => {
    if (run!==request) { URL.revokeObjectURL(src); return }
    const w=img.naturalWidth, h=img.naturalHeight
    if (!w || !h || w*h>24000000) {
      URL.revokeObjectURL(src)
      return notice(t('Use an image up to 24 megapixels.', '图像须小于等于 2400 万像素。'))
    }
    clearImage()
    fileUrl = src
    preset = null
    for (const el of all('.art img')) {
      el.previousElementSibling.setAttribute('hidden','')
      el.src=fileUrl
      el.hidden=false
    }
    // Start at 1:1. Never infer a physical display size from the browser.
    imageDefaults = {iw:w,ih:h,x:Math.floor(w/2),y:Math.floor(h/2),ox:0,oy:0,ow:w,oh:h,l:0,r:0,t:0,b:0}
    for (const k of keys) $(k).value = imageDefaults[k]
    $('iw').readOnly = $('ih').readOnly = true
    $('clearImage').hidden=false
    $('bars').open=false
    notice(t('Enter the dimensions your input driver uses.', '请按输入接口填写目标区域尺寸。'))
    render()
  }
  img.onerror = () => {
    URL.revokeObjectURL(src)
    if (run===request) notice(t('Cannot display this image.', '无法显示这张图片。'))
  }
  img.src = src
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text)
    notice(t('Copied','已复制'))
  } catch {
    const el = document.createElement('textarea')
    el.value = text
    el.readOnly = true
    el.className = 'copyFallback'
    $('toast').replaceChildren(t('Select and copy','选中并复制'),el)
    clearTimeout(timer)
    $('toast').hidden=false
    el.focus()
    el.select()
    el.onblur = ()=>$('toast').hidden=true
  }
}

source.onclick = e => {
  const {iw,ih} = coords()
  if (!(iw>=1 && ih>=1 && iw<=1e6 && ih<=1e6)) return
  const r = source.getBoundingClientRect()
  $('x').value = Math.max(0,Math.min(iw-1,Math.floor((e.clientX-r.left)/r.width*iw)))
  $('y').value = Math.max(0,Math.min(ih-1,Math.floor((e.clientY-r.top)/r.height*ih)))
  render()
}
source.onkeydown = e => {
  const motion = {ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key]
  if (!motion) return
  e.preventDefault()
  const {iw,ih,x,y} = coords()
  const delta = e.shiftKey ? 10 : 1
  $('x').value = Math.max(0,Math.min(iw-1,x+delta*motion[0]))
  $('y').value = Math.max(0,Math.min(ih-1,y+delta*motion[1]))
  render()
}
for (const k of keys) $(k).oninput = () => {
  if (k!=='x' && k!=='y') preset = null
  render()
}
for (const btn of all('[data-preset]')) btn.onclick = () => choose(btn.dataset.preset)
for (const btn of all('[data-lang]')) btn.onclick = () => {
  language = btn.dataset.lang
  render()
}
$('copyPoint').onclick = ()=>copy(project(coords()).point.join(', '))
$('copyCode').onclick = ()=>copy($('resultCode').textContent)
$('openImage').onclick = ()=>$('file').click()
$('file').onchange = e=>fromFile(e.target.files[0])
$('jump').onclick = () => $('mapped').scrollIntoView({block:'center'})
$('clearImage').onclick = ()=>choose('resize')
$('reset').onclick = () => {
  if (!imageDefaults) return choose('resize')
  for (const k of keys) $(k).value = imageDefaults[k]
  $('bars').open = false
  render()
}
document.addEventListener('dragover',e=>e.preventDefault())
document.addEventListener('drop',e=>{
  e.preventDefault()
  if (e.dataTransfer.files.length === 1) fromFile(e.dataTransfer.files[0])
})
choose(Object.hasOwn(presets,location.hash.slice(1)) ? location.hash.slice(1) : 'resize')
new ResizeObserver(render).observe(source.parentNode)
