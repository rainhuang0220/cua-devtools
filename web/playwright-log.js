import { icon } from './icons.js'
import { actionName, duration, pad, statusIcon } from './inspector.js'

export function playwrightLog(rows,index,t) {
  const range=5
  const start=Math.max(0,Math.min(index-2,rows.length-range))
  const slice=rows.slice(start,start+range)
  const max=Math.max(1,...slice.map(row=>row.step.ms || 0))
  const title=t('Step durations','步骤耗时')
  const checks=new Map([['Text check',t('Text check','文本检查')],['Value check',t('Value check','值检查')],
    ['Visibility check',t('Visibility','可见性')],['Count check',t('Count','数量检查')]])
  const items=slice.map(row=>{
    const {index:i,step:s,status}=row
    const name=s.action==='verify' && s.check ? checks.get(s.label)||t('Assertion','测试断言') : actionName(s.action,t)
    const elapsed=s.ms==null ? '—' : duration(s.ms)
    const timeWidth=s.ms==null ? 0 : Math.max(1,s.ms/max*100)
    const signal = s.dryRun ? t('Trial','试运行') : s.checkError ? t('Check error','检查出错') :
      s.check ? s.check.pass ? t('Passed','通过') : t('Failed','失败') :
      s.ok===false ? t('Error','错误') : s.ok===true ? t('Returned','已返回') : t('Unknown','未知')
    const color = status==='unverified'?'pending':status
    return '<button data-call="'+i+'" aria-pressed="'+(i===index)+'" class="nativeRow '+color+'">' +
      '<span>'+pad(i+1)+'</span><b>'+name+'</b><span class="nativeBar"><i style="width:'+timeWidth+'%"></i></span>'+
      '<span class="nativeTime">'+elapsed+'</span><span class="nativeState">'+icon(statusIcon(status),15)+signal+'</span></button>'
  }).join('')
  return '<div class="nativeLog"><div class="nativeInner"><div class="nativeHeading"><strong>'+title+'</strong>'+
    '<span>'+pad(start+1)+'–'+pad(start+slice.length)+' / '+pad(rows.length)+'</span></div>'+
    '<div class="nativeList">'+items+'</div><p>'+
    t('Bar lengths compare durations in this view. Assertions have separate results.','调用返回不代表结果已确认。每条断言单独展示。') +
    '</p></div></div>'
}
