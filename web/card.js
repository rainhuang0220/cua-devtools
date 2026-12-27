import { actionName, statusName, issueText, pad } from './inspector.js'

const ink = '#f6f6f8', muted = '#b3b6c1', line = '#34363d', orange='#ff7645', mint='#5be2bb'
const colors = { failed:'#ff8969', verified:mint, warning:'#f1c278', unverified:'#c2b5ff', info:muted }

// A fresh 2D canvas draws only text and primitives. No screen pixels, user
// images, remote fonts, metadata strings or arbitrary step text are inputs.
export function drawCard(canvas, model, t) {
  canvas.width = 1280
  canvas.height = 720
  const c = canvas.getContext('2d')
  const visible = []
  function text(value,x,y,size,color=ink,weight=500,align='left',width=1160,mono=false) {
    c.font = weight+' '+size+'px '+(mono?'geist-mono,monospace':'geist,"PingFang SC",sans-serif')
    c.textAlign = align
    c.textBaseline = 'middle'
    c.fillStyle = color
    c.fillText(value,x,y,width)
    visible.push(value)
  }
  function stroke(x,y,a,b,color=line,width=2) {
    c.beginPath()
    c.moveTo(x,y)
    c.lineTo(a,b)
    c.strokeStyle=color
    c.lineWidth=width
    c.stroke()
  }
  function circle(x,y,r,color,edge,weight=3) {
    c.beginPath()
    c.arc(x,y,r,0,2*Math.PI)
    c.fillStyle=color
    c.fill()
    if(edge) {
      c.strokeStyle=edge
      c.lineWidth=weight
      c.stroke()
    }
  }
  function pill(x,y,w,h,color,r=9,edge) {
    c.beginPath()
    c.roundRect(x,y,w,h,r)
    c.fillStyle=color
    c.fill()
    if (edge) { c.strokeStyle=edge; c.lineWidth=2; c.stroke() }
  }
  function cross(x,y,size,color) {
    stroke(x-size,y-size,x+size,y+size,color,5)
    stroke(x-size,y+size,x+size,y-size,color,5)
  }
  function vector(d) {
    const format = a => (a>0?'+':'')+a+' px'
    const scale = Math.min(408/Math.abs(d.x),140/Math.abs(d.y),10)
    const sx=scale*d.x/2, sy=scale*d.y/2
    const tx=361-sx, ty=386-sy, hitX=361+sx, hitY=386+sy
    for(let x=91;x<647;x+=20)
      for(let y=286;y<497;y+=20) circle(x,y,1.5,'#41444e')
    if (Math.hypot(sx,sy)>23) {
      c.setLineDash([9,9])
      stroke(tx,ty,hitX,hitY,orange,4)
      c.setLineDash([])
    }
    circle(tx,ty,35,'#1b3734')
    circle(tx,ty,24,'#112625',mint,4)
    circle(tx,ty,7,mint)
    stroke(tx-36,ty,tx-17,ty,mint,3)
    stroke(tx+36,ty,tx+17,ty,mint,3)
    stroke(tx,ty-36,tx,ty-17,mint,3)
    stroke(tx,ty+36,tx,ty+17,mint,3)
    const hit = model.issue==='missed' || model.issue==='covered' ? orange : ink
    circle(hitX,hitY,17,'#191a1e',hit)
    c.lineCap='round'
    cross(hitX,hitY,6,hit)
    c.lineCap='butt'
    text(t('Click','点击'),119,239,23,hit,540)
    cross(97,239,6,hit)
    text(t('Target center','目标中心'),641,239,23,mint,540,'right')
    const center=641-c.measureText(t('Target center','目标中心')).width-19
    circle(center,239,8,'#1b3734',mint,3)
    text('Δx  '+format(d.x),91,538,23,ink,550,'left',258,true)
    text('Δy  '+format(d.y),641,538,23,ink,550,'right',258,true)
  }
  function breakdown() {
    text(t('Run overview','整条记录'),93,242,26,ink,570)
    let left=94
    const keys=Object.keys(colors)
    for (const key of keys) {
      const w=541*model.counts[key]/model.total
      if (w) {
        c.fillStyle=colors[key]
        c.fillRect(left,284,w,21)
        left+=w
      }
    }
    keys.forEach((key,i)=>{
      const y=352+i*47
      circle(103,y,7,colors[key])
      text(statusName(key,t),129,y,23,muted)
      text(String(model.counts[key]),637,y,23,ink,560,'right',200,true)
    })
  }
  const {index,total,delta,action,issue,status,origin}=model
  const label = { example:t('EXAMPLE','示例'), shared:t('SHARED REPORT','分享摘要'), local:t('LOCAL TRACE','本地记录') }[origin]
  c.fillStyle='#101113'
  c.fillRect(0,0,1280,720)
  c.save()
  c.translate(51,35)
  c.scale(1.18,1.18)
  c.lineWidth=3.3
  c.lineCap='square'
  c.strokeStyle=orange
  c.stroke(new Path2D('M5 13V5h8m13 0h8v8M5 26v8h8'))
  circle(19.5,19.5,3,orange)
  c.fillStyle=orange
  c.fill(new Path2D('m20.5 20.5 16.9 5.9-6.4 3 5.1 5.1-2.3 2.3-5.1-5.2-2.7 6.1z'))
  c.restore()
  text('CUA DevTools',113,60,30,ink,660)
  text(label,1223,60,21,origin==='example'?orange:muted,590,'right',360,true)
  let title = issue ? issueText(issue,t) : actionName(action,t)+' · '+statusName(status,t)
  if (issue==='repeat') title=t('Repeated click coordinates','重复的点击坐标')
  if (issue==='missed' && delta) {
    const { x,y,distance } = delta
    if (y===0 && x!==0) {
      title = t(Math.abs(x)+' px '+(x<0?'left':'right')+' of target center',
        '偏离目标中心 · '+(x<0?'向左':'向右')+' '+Math.abs(x)+' px')
    } else if (distance>0) title = t(distance+' px from target center','距目标中心 '+distance+' px')
  }
  text(title,53,142,56,ink,650)
  pill(55,196,620,385,'#191a1e',18,line)
  if(delta) vector(delta)
  else breakdown()

  const step = t('STEP ','步骤 ') + pad(index) + ' / ' + pad(total)
  text(step,729,239,22,muted,560,'left',283,true)
  text(actionName(action,t),1220,239,27,ink,580,'right',215)
  const absent=t('Unknown','未知')
  function row(label,value,color,y) {
    stroke(729,y-48,1223,y-48)
    text(label,729,y,25,muted,500,'left',232)
    text(value,1221,y,27,color,610,'right',238)
  }
  row(t('Tool call','工具调用'),model.tool==null?absent:model.tool?'OK':t('Error','出错'),
    model.tool==null ? muted : model.tool ? mint:colors.failed,334)
  row(t('State check','状态检查'),model.check==='error'?t('Error','出错'):model.check==null?t('No check','未检查'):
    model.check?t('Passed','通过'):t('Failed','失败'),
    model.check==null ? muted : model.check===true?mint:colors.failed,435)
  row(t('Step result','步骤结果'),statusName(status,t),colors[status],536)
  stroke(54,619,1226,619)
  text('github.com/rainhuang0220/cua-devtools',55,666,23,ink,500,'left',600,true)
  text(t('Step summary · No screenshots','步骤摘要 · 不含截图'),1223,666,22,muted,470,'right',541)
  canvas.setAttribute('aria-label',visible.join(' · '))
}
