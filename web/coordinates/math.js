const basic = {iw:1280,ih:720,x:1056,y:492,l:0,t:0,r:0,b:0,ow:1920,oh:1080,ox:0,oy:0}

export const presets = {
  resize:basic,
  retina:{...basic,iw:2880,ih:1800,x:2376,y:1230,ow:1440,oh:900},
  crop:{...basic,iw:640,ih:360,x:528,y:246,ow:960,oh:540,ox:280,oy:124},
  left:{...basic,ox:-1920},
  pad:{...basic,iw:1024,ih:1024,x:845,y:618,t:224,b:224}
}

export function geometry(p) {
  for (const k of Object.keys(basic)) {
    if (!Number.isFinite(p[k]) || Math.abs(p[k])>1000000) throw new RangeError('number')
  }
  const {iw,ih,ow,oh,l,t,r,b} = p
  if ([iw,ih].some(v=>!Number.isInteger(v) || v<1) || ow<1 || oh<1) throw new RangeError('size')
  if ([l,t,r,b].some(v=>v<0 || !Number.isInteger(v)) || l+r>=iw || t+b>=ih)
    throw new RangeError('padding')
  return {width:iw-l-r,height:ih-t-b,sx:ow/(iw-l-r),sy:oh/(ih-t-b)}
}

export function project(p) {
  const g = geometry(p)
  const {x,y,iw,ih,l,t,r,b,ox,oy} = p
  if (x<0 || y<0 || x>=iw || y>=ih) throw new RangeError('bounds')
  if (x<l || y<t || x>=iw-r || y>=ih-b) throw new RangeError('bar')
  const point = [ox+(x-l)*g.sx,oy+(y-t)*g.sy]
  return {...g,point}
}

export function snippet(p,lang) {
  project(p)
  const {x,y,iw,ih,l,t,r,b,ow,oh,ox,oy} = p
  // Only validated numbers are interpolated. No selector, file, or other string.
  if (lang === 'python') return `def map_point(x, y):
    if not (${l} <= x < ${iw-r} and ${t} <= y < ${ih-b}):
        raise ValueError("Outside image content")
    return (
        ${ox} + (x - ${l}) * (${ow} / ${iw-l-r}),
        ${oy} + (y - ${t}) * (${oh} / ${ih-t-b}),
    )

point = map_point(${x}, ${y})`
  if (lang !== 'js') throw new TypeError('Unknown language')
  return `function mapPoint(x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y) ||
      x < ${l} || x >= ${iw-r} || y < ${t} || y >= ${ih-b})
    throw new RangeError("Outside image content")
  return [
    ${ox} + (x - ${l}) * (${ow} / ${iw-l-r}),
    ${oy} + (y - ${t}) * (${oh} / ${ih-t-b})
  ]
}

const point = mapPoint(${x}, ${y})`
}
