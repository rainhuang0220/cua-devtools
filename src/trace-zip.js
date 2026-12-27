// Read only root-level Playwright event streams. Never extract paths, resolve
// references or open screenshots, attachments, sources, stacks or network files.
// ZIP32 layout: PKWARE APPNOTE 4.3.7, 4.3.12 and 4.3.16.
import { MAX_BYTES, normalize, parse } from './parse.js'
import { playwrightTimeline } from './trace-events.js'

const bad = 'Expected a complete Playwright trace.zip with supported event streams.'
function requireZip(ok) {
  if (!ok) throw new Error(bad)
}
const crcTable = Uint32Array.from({length:256},(_,n)=>{
  for (let i=0;i<8;i++) n=(n>>>1) ^ (n&1 ? 0xedb88320 : 0)
  return n
})
function crc32(bytes) {
  let crc=0xffffffff
  for (let i=0;i<bytes.length;i++) crc = crcTable[(crc^bytes[i])&255] ^ (crc>>>8)
  return (~crc)>>>0
}

function eventStreams(bytes) {
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const u16 = at => view.getUint16(at,true)
  const u32 = at => view.getUint32(at,true)
  // Playwright writes a single disk with no archive comment or ZIP64 trailer.
  const end = bytes.length-22
  requireZip(end>=30 && u32(end)===0x06054b50 && u16(end+20)===0 && u32(end+4)===0)
  const count=u16(end+10)
  let pos=u32(end+16)
  requireZip(count && count<=20000 && count===u16(end+8) && pos+u32(end+12)===end)
  const directory=pos
  const streams=[], seen=new Set()
  let budget=MAX_BYTES
  for (let i=0;i<count;i++) {
    requireZip(pos+46<=end && u32(pos)===0x02014b50)
    const n=u16(pos+28), next=pos+46+n+u16(pos+30)+u16(pos+32)
    requireZip(next<=end && n>0 && n<=4096 && u16(pos+34)===0)
    const filename=bytes.subarray(pos+46,pos+46+n)
    const name=new TextDecoder().decode(filename)
    if (name.endsWith('.trace')) {
      requireZip(/^[A-Za-z0-9_-]{1,160}\.trace$/.test(name) && !seen.has(name))
      seen.add(name)
      const flags=u16(pos+8), method=u16(pos+10), crc=u32(pos+16)
      const compressed=u32(pos+20), size=u32(pos+24), offset=u32(pos+42)
      requireZip(streams.length<128 && !(flags & ~0x80e) && (method===0 || method===8))
      if (size>budget) throw new Error('Combined Playwright event streams exceed 64 MiB.')
      budget-=size
      requireZip(offset+30<=directory && u32(offset)===0x04034b50)
      requireZip(flags===u16(offset+6) && method===u16(offset+8) && u16(offset+26)===n)
      const start=offset+30+n+u16(offset+28)
      requireZip(start+compressed<=directory && filename.every((v,j)=>v===bytes[offset+30+j]))
      if (!(flags&8)) {
        requireZip(crc===u32(offset+14) && compressed===u32(offset+18) && size===u32(offset+22))
      }
      requireZip(method!==0 || compressed===size)
      streams.push({method,crc,size,offset,start,end:start+compressed})
    }
    pos=next
  }
  requireZip(pos===end && streams.length)
  streams.sort((a,b)=>a.offset-b.offset)
  for (let i=1;i<streams.length;i++) requireZip(streams[i-1].end<=streams[i].offset)
  return streams
}

function* records(text) {
  let start=0
  while (start<text.length) {
    const nl = text.indexOf('\n',start)
    const end = nl===-1 ? text.length : nl
    const line = text.slice(start,end)
    start=end+1
    if (!line.trim()) continue
    let event
    try { event = JSON.parse(line) }
    catch { throw new Error('Invalid JSON in a Playwright event stream.') }
    yield event
  }
}

export async function readRecording(bytes,inflate) {
  if (!(bytes instanceof Uint8Array) || bytes.length>MAX_BYTES) throw new Error('Trace limit is 64 MiB.')
  const decode = data=>new TextDecoder('utf-8',{fatal:true}).decode(data)
  if (bytes[0]!==80 || bytes[1]!==75) return parse(decode(bytes))
  const timeline=playwrightTimeline()
  for(const {method,crc,size,start,end} of eventStreams(bytes)){
    const input=bytes.subarray(start,end)
    let data=input
    if (method===8) {
      try { data=await inflate(input,size) }
      catch { throw new Error('Could not read a compressed event stream. Use a recent browser or the CLI.') }
    }
    requireZip(data.length===size && crc32(data)===crc)
    if (size) timeline.add(records(decode(data)))
  }
  return normalize(timeline.finish())
}
