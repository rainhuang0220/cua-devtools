import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { project, presets, snippet } from '../web/coordinates/math.js'

const base = presets.resize
test('image space, crop origin, display origin and a padded frame are distinct', () => {
  assert.deepEqual(project({...base,x:320,y:240}).point,[480,360])
  assert.deepEqual(project({...presets.retina,x:600,y:442}).point,[300,221])
  assert.deepEqual(project({...presets.left,x:640,y:360}).point,[-960,540])
  assert.deepEqual(project({...presets.crop,x:10,y:20}).point,[295,154])
  assert.deepEqual(project({...presets.pad,x:512,y:512}).point,[960,540])
  assert.deepEqual(project({...presets.pad,x:0,y:224}).point,[0,0])
})

test('points outside the image or inside padding produce no suggested click', () => {
  for (const input of [
    {...base,x:-1},{...base,y:base.ih},{...base,x:base.iw},{...base,iw:0},{...base,l:-1},
    {...base,x:NaN},{...base,x:'500'},{...base,ow:Infinity},{...base,ox:1e9},
    {...presets.pad,y:223.99},{...presets.pad,y:800},{...base,r:base.iw}
  ]) {
    assert.throws(()=>project(input),RangeError)
    assert.throws(()=>snippet(input,'js'),RangeError)
  }
})

test('subpixel values and independent axis ratios survive a round trip', () => {
  for (let i=1;i<=50;i++) {
    const data = {...base, x:26.5+i*10, y:i+36.25, l:13,r:23,t:23,b:4,ow:701,oh:507,ox:-22,oy:40}
    const {point:[x,y],sx,sy} = project(data)
    assert.ok(Math.abs((x-data.ox)/sx + data.l - data.x) < 1e-7)
    assert.ok(Math.abs((y-data.oy)/sy + data.t - data.y) < 1e-7)
  }
})

test('generated JS matches the mapper and rejects padding at runtime', () => {
  for (const data of Object.values(presets)) {
    const code=snippet(data,'js')
    const result=spawnSync(process.execPath,['--input-type=module','-'],{
      input: code + '\nconsole.log(JSON.stringify(point))\n', encoding:'utf8'
    })
    assert.equal(result.status,0,result.stderr)
    assert.deepEqual(JSON.parse(result.stdout),project(data).point)
  }
  const code=snippet(presets.pad,'js')
  assert.doesNotMatch(code,/click\(|fetch\(/)
  const result=spawnSync(process.execPath,['--input-type=module','-'],{
    input:code+'\nmapPoint(500, 20)',encoding:'utf8'
  })
  assert.notEqual(result.status,0)
  assert.match(result.stderr,/Outside image content/)
})
