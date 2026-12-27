import { inflateRawSync } from 'node:zlib'
import { readRecording } from './trace-zip.js'

// The archive parser first budgets the declared total. zlib enforces the bound
// on actual output even when a compressed member declares a smaller size.
export const parseFileBytes = data => readRecording(data,
  (chunk,size)=>inflateRawSync(chunk,{maxOutputLength:Math.max(1,size)}))
