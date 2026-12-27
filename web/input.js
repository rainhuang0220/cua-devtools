import { readRecording } from '../src/trace-zip.js'

async function inflate(chunk,size) {
  const data=new Uint8Array(size)
  const reader=new Blob([chunk]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
  let offset=0
  try {
    for (;;) {
      const {done,value}=await reader.read()
      if (done) break
      if (offset+value.length>size) throw new Error('Event stream exceeds its declared length.')
      data.set(value,offset)
      offset+=value.length
    }
    if (offset!==size) throw new Error('Incomplete event stream.')
    return data
  } finally {
    await reader.cancel().catch(()=>{})
    reader.releaseLock()
  }
}
export const openRecording = buffer => readRecording(new Uint8Array(buffer),inflate)
