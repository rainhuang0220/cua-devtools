// Capture the shipped offline viewer in a temporary Chromium profile.
// The extra pointer indicates which controls are used. All trace data is the local demo.
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { mkdtemp, readFile, copyFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
const dir = await mkdtemp(join(tmpdir(),'cua-film-'))
const browser = await chromium.launch({channel:process.env.CUA_BROWSER || undefined})
const p = await browser.newPage({viewport:{width:1280,height:800},locale:'en-US'})
const file = i => join(dir, 'frame-'+String(i).padStart(4,'0')+'.png')
const fps = 12
let count = 0
async function capture(n = 1) {
  const first = file(count++)
  await p.screenshot({ path:first, animations:'disabled' })
  for(let j=1;j<n;j++) await copyFile(first,file(count++))
}
async function pointer(x,y,press=false) {
  await p.evaluate(([x,y,press])=>{
    const m = document.querySelector('#filmPointer')
    m.style.transform = 'translate('+x+'px,'+y+'px) scale('+(press?.85:1)+')'
    m.style.background = press ? '#ff794d8c':'#ff794d12'
    m.style.borderColor = press ? '#ff794d':'#ff794da0'
  },[x,y,press])
}
let pos=[850,485]
async function go(selector,hold,activate=true,steps=7) {
  const box=await p.locator(selector).boundingBox()
  const dst=[box.x+box.width/2,box.y+box.height/2]
  for(let i=1;i<=steps;i++) {
    const t=(1-Math.cos(Math.PI*i/steps))/2
    await pointer(...pos.map((v,j)=>v+(dst[j]-v)*t))
    await capture()
  }
  pos=dst
  if(activate){
    await pointer(...pos,true)
    await capture(2)
    await p.locator(selector).click()
    await p.waitForTimeout(170)
    await pointer(...pos)
  }
  await capture(hold)
}
try{
  await p.goto(new URL('../docs/index.html',import.meta.url).href)
  await p.waitForSelector('#frame[data-step="6"] img')
  await p.evaluate(()=>document.fonts.ready)
  await mkdir('assets',{recursive:true})
  await p.screenshot({path:'docs/preview.png'})
  await p.evaluate(()=>{
    const el=document.createElement('div')
    el.id='filmPointer'
    el.style.cssText='position:fixed;left:-19px;top:-19px;border-radius:50%;width:38px;height:38px;pointer-events:none;border:2px solid #ff794d77;z-index:5;transform-origin:center;'
    el.innerHTML='<svg style="position:absolute;left:14px;top:14px;filter:drop-shadow(0 2px 3px #0007)" width="26" height="30" viewBox="0 0 28 32"><path fill="#17181a" stroke="white" stroke-width="1.8" stroke-linejoin="round" d="M3 3v23l6-6 5 10 5-2-5-10h9z"/></svg>'
    document.body.append(el)
  })
  await pointer(...pos)
  await capture(19)
  await go('[data-mode=before]',10)
  await go('[data-mode=after]',9,true,4)
  await go('[data-mode=diff]',12,true,4)
  await go('[data-mode=after]',6,true,4)
  await go('#swap',22,true,11)
  await go('#swap',10,true,1)
  await go('#report',4,true,10)
  await go('#asImage',15,true,7)
  await p.waitForSelector('#saveImage:not(:disabled)')
  const png = p.waitForEvent('download')
  await p.click('#saveImage')
  await (await png).saveAs('docs/step-report.png')
  await p.keyboard.press('Escape')
  await capture(180-count)
} finally { await browser.close() }

const input = ['-loglevel','error','-y','-framerate',String(fps),'-i',join(dir,'frame-%04d.png')]
execFileSync('ffmpeg',[...input,'-c:v','libx264','-vf','fps=24','-pix_fmt','yuv420p','-crf','16','-movflags','+faststart','assets/walkthrough.mp4'])
execFileSync('ffmpeg',[...input,'-filter_complex','fps=8,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle','-loop','0','assets/replay.gif'])
console.log(count/fps+' seconds · '+(await readFile('assets/replay.gif')).length+' bytes')
