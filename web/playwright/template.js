import { icon } from '../icons.js'

const zipIcon = `<svg width="52" height="60" viewBox="0 0 52 60" fill="none" aria-hidden="true">
<path d="M9 2h22l16 16v34q0 6-6 6H9q-5 0-5-6V8q0-6 5-6Z" fill="#30221f" stroke="#ff936b" stroke-width="2.3"/>
<path d="M31 2v11q0 5 5 5h11" stroke="#ff936b" stroke-width="2.2"/>
<path d="M15 4h5v5h-5zM20 9h5v5h-5zM15 14h5v5h-5zM20 19h5v5h-5zM15 24h5v5h-5z" fill="#ff936b"/>
<rect x="15" y="30" width="10" height="11" rx="2" stroke="#ff936b" stroke-width="2"/>
<path d="M18 37h4" stroke="#ff936b" stroke-width="2"/></svg>`

export function archivePage({zh,css,script,logo,license,example}) {
  const t=(en,cn)=>zh?cn:en
  const base='https://rainhuang0220.github.io/cua-devtools/'
  const here=base+'playwright/'
  const repo='https://github.com/rainhuang0220/cua-devtools'
  const title=t('Playwright trace.zip to Markdown · CUA DevTools','Playwright trace.zip 转 Markdown · CUA DevTools')
  const desc=t('Turn a Playwright trace into a small GitHub issue report locally. Preview calls and assertions around a failure. No screenshots, typed values or selectors in the output.',
    '在本地把 Playwright trace.zip 中失败步骤附近的调用和断言转成 GitHub Issue 摘要。导出的 Markdown 不带截图、输入内容和选择器。')
  return `<!doctype html>
<html lang="${zh?'zh-CN':'en'}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; img-src data: blob:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'; object-src 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="theme-color" content="#101113">
<title>${title}</title>
<meta name="description" content="${desc}">
<link rel="canonical" href="${here+(zh?'zh/':'')}">
<link rel="alternate" hreflang="en" href="${here}">
<link rel="alternate" hreflang="zh-CN" href="${here}zh/">
<meta property="og:title" content="${title}">
<meta property="og:type" content="website">
<meta property="og:description" content="${desc}">
<meta property="og:image" content="${here}preview.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${logo}">
${license}
<style>${css}</style>
</head>
<body>
<header><nav>
<a class="brand" href="${base}"><img width="30" height="30" alt="" src="${logo}">CUA DevTools</a>
<a class="viewer" href="${base}#playwright">${icon('monitor')}${t('Trace viewer','查看记录')}</a>
<a class="repo" href="${repo}" aria-label="GitHub">${icon('github')}<span>GitHub</span></a>
<a href="${here+(zh?'':'zh/')}" id="language">${t('中文','English')}</a>
</nav></header>
<main>
<h1>${t('Playwright trace.zip to Markdown','Playwright trace.zip 转 Markdown')}</h1>
<p class="lede">${t('Turn a failed test into a GitHub issue report. Screenshots, URLs and input values stay out of the report.',
  '把失败测试整理成 GitHub Issue 摘要。报告中不含原始截图、网址和输入内容。')}</p>
<noscript>${t('Enable JavaScript to read a local file. No server processes your trace.','请开启 JavaScript 以在本地读取文件。记录不会提交到服务器。')}</noscript>
<div class="work">
<section class="controls">
<button id="pick">${zipIcon}<strong>${t('Drop your trace.zip','拖入 trace.zip')}</strong>
<span>${t('or click to choose a file','或点击选择文件')}</span>
<small>ZIP / .trace &nbsp; · &nbsp; ≤ 64 MiB</small></button>
<input type="file" id="file" accept=".zip,.trace,application/zip" hidden>
<p role="alert" id="problem" hidden></p>
<div class="fields">
<h2>${t('Report options','报告选项')}</h2>
<label><input id="all" type="checkbox"><span>${t('Include all steps','包含所有步骤')}<small id="allHint">${t('Up to 7 near the first failure by default','默认取首次失败附近的 7 步')}</small></span></label>
<label><input id="times" type="checkbox"><span>${t('Include durations','包含每步耗时')}<small>${t('Rounded to milliseconds','四舍五入到毫秒')}</small></span></label></div>
<div class="local">${icon('shield',17)}${t('Processed in this tab','只在本标签页处理')}</div>
</section>
<section class="preview">
<div class="top"><button id="asTable" aria-pressed="true">${icon('eye',16)}${t('Preview','预览')}</button>
<button id="asCode" aria-pressed="false">Markdown</button>
<span id="exampleLabel">${t('EXAMPLE','示例')}</span>
<button id="reset" hidden>${icon('rewind',15)}${t('Clear file','清空文件')}</button></div>
<div id="placeholder" hidden></div>
<div id="panel">
<div id="table">
<div class="result"><div aria-live="polite"><h2 id="headline"></h2><div id="summary"></div></div>
<span id="visibleRange" class="mono"></span></div>
<div class="scroll"><table><thead><tr>
<th>${t('Step','步骤')}</th><th>${t('Action','操作')}</th><th>${t('Evidence','证据')}</th>
<th id="timeLabel" hidden>${t('Duration','耗时')}</th><th>${t('Status','结果')}</th>
</tr></thead><tbody id="rows"></tbody></table></div>
<p id="more" hidden>${t('Preview shows the first 100 rows. Markdown contains every selected row.','表格只显示前 100 行，Markdown 包含所选的所有行。')}</p>
</div>
<textarea id="code" aria-label="Markdown" spellcheck="false" autocomplete="off" readonly hidden></textarea>
<div class="notice"><span>${t('Review the Markdown before posting. An action returning successfully does not prove the app changed.',
  '发布前请检查英文 Markdown。调用成功不能证明应用状态已改变。')}</span>
<a href="${repo}/blob/main/docs/github-actions.md" target="_blank" rel="noopener noreferrer">${t('Generate reports in GitHub Actions','用 GitHub Actions 自动生成报告')} ${icon('link',15)}</a></div>
</div>
<div class="bottom"><span id="sizes" class="mono"></span><span id="feedback" role="status"></span>
<button id="save">${icon('download',16)}${t('Save .md','保存 .md')}</button>
<button id="copy" class="primary">${icon('copy',16)}${t('Copy Markdown','复制 Markdown')}</button></div>
</section>
</div>
<section class="notes">
<h2>${t('What does the report contain?','报告保留了什么？')}</h2>
<p>${t('Step numbers, action types, tool results and assertion outcomes. For a longer run, the excerpt includes the first failure with nearby steps. With no recorded failure, it starts at the beginning.',
  '保留步骤编号、操作类型、调用结果和断言结果。记录较长时，默认围绕首次失败展示最多七步。未发现明确失败时，从第一步开始。')}</p>
<p>${t('The converter reads the root event streams in one Playwright archive. It ignores attached images, network records and source files. It omits selectors, typed values, error bodies, locations and coordinates. Timing and event sequences can still identify a workflow.',
  '工具只读取归档根目录中的事件流，忽略图片、网络记录和源文件。报告中没有选择器、输入值、异常正文、路径或坐标。耗时和操作顺序仍可能暴露工作流。')}</p>
<h3>${t('How do I get a trace?','如何取得记录？')}</h3>
<p>${t('Use an existing trace.zip from a trusted local test or CI artifact. For a new recording, use the trace option in an isolated test project you control. The Playwright Test runner records assertions separately. Browser context tracing alone may only have library calls.',
  '选择可信本地测试或 CI 产物中的 trace.zip。如需重新录制，请在独立的测试项目中开启追踪。Playwright Test 会单独记录断言，仅用浏览器上下文追踪时可能只有库调用。')}</p>
<p>${t('Supports Playwright trace schemas 8–10, up to 64 MiB compressed and 64 MiB of event data. Use the original archive in Playwright Trace Viewer when you need DOM snapshots. The Markdown cannot reconstruct them.',
  '支持 Playwright 记录格式 8 至 10，压缩包和解压后的事件流上限均为 64 MiB。需要 DOM 快照时，请用 Playwright Trace Viewer 打开原始归档。摘要不能还原快照。')}</p>
<div class="refs"><a href="${base}#playwright">${t('Try the viewer','查看回放示例')} ${icon('arrow',16)}</a>
<a href="${repo}/blob/main/docs/playwright.md">${t('CLI and import limits','命令行和限制')} ${icon('arrow',16)}</a>
<a href="https://playwright.dev/docs/trace-viewer">${t('Playwright docs','Playwright 文档')} ${icon('link',16)}</a></div>
</section>
</main>
<footer><span>CUA DevTools</span><a href="${repo}/tree/main/web/playwright">${t('Source code','查看源码')}</a><a href="${repo}/blob/main/SECURITY.md">${t('Privacy','隐私说明')}</a></footer>
<script type="application/json" id="example">${JSON.stringify(example).replaceAll('<','\\u003c')}</script>
<script>${script}</script>
</body></html>`
}
