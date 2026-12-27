import { build } from 'esbuild'
import { coordinatePage } from '../web/coordinates/template.js'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { version } from 'node:process'
import { parse } from '../src/parse.js'

const utf8 = path => readFile(path, 'utf8')
const asset = async (path, type) => 'data:' + type + ';base64,' + (await readFile(path)).toString('base64')
const pkg = JSON.parse(await utf8('package.json'))
const demos = JSON.parse(await utf8('web/demo.json'))
for (const run of Object.values(structuredClone(demos.runs))) {
  for (const k of Object.keys(run.frames)) run.frames[k] = demos.frames[run.frames[k]]
  parse(JSON.stringify(run))
}
const result = await build({
  entryPoints: ['web/app.js'], bundle: true, minify: true, legalComments: 'none',
  target: 'es2022', platform: 'browser', format: 'iife', write: false,
  define: { __VERSION__: JSON.stringify(pkg.version) }
})
const fonts = (await Promise.all(['geist', 'geist-mono'].map(async name =>
  '@font-face{font-family:' + name + ';font-weight:100 900;font-display:swap;src:url(' +
  await asset('node_modules/@fontsource-variable/' + name + '/files/' + name + '-latin-wght-normal.woff2', 'font/woff2') + ') format("woff2")}'))).join('\n')
const chunks = {
  fontLicense: '<!--\n' + (await utf8('docs/OFL.txt')).replaceAll('--','__') + '\n-->',
  icon: await asset('web/mark.svg', 'image/svg+xml'),
  css: fonts + await utf8('web/style.css'),
  demos: JSON.stringify(demos).replaceAll('<', '\\u003c'),
  js: result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')
}
const html = (await utf8('web/index.html')).replace(/\{\{(\w+)\}\}/g, (_, name) => {
  if (!(name in chunks)) throw new Error('Unknown template key ' + name)
  return chunks[name]
})
await writeFile('docs/index.html', html)
console.log('CUA DevTools ' + pkg.version + ' · single HTML file · ' + Math.ceil(Buffer.byteLength(html) / 1024) + ' KiB · Node ' + version)

const mapping = await build({
  entryPoints: ['web/coordinates/client.js'], bundle: true, minify: true, legalComments: 'none',
  target: 'es2022', platform: 'browser', format: 'iife', write: false
})
const mapperCSS = fonts + await utf8('web/coordinates/style.css')
for (const zh of [false,true]) {
  const dir = 'docs/coordinates' + (zh ? '/zh' : '')
  const content = coordinatePage({zh,css:mapperCSS,script:mapping.outputFiles[0].text.replace(/<\/script/gi,'<\\/script'),
    logo:chunks.icon,license:chunks.fontLicense})
  await mkdir(dir,{recursive:true})
  await writeFile(dir+'/index.html',content)
  console.log(dir,Math.ceil(Buffer.byteLength(content)/1024)+' KiB')
}
