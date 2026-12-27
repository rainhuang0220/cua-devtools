import { icon } from '../icons.js'

// This example is a diagram. It is never an interactive application.
function sample() {
  return `<svg viewBox="0 0 640 360" preserveAspectRatio="none" aria-hidden="true">
    <rect width="640" height="360" fill="#eef0f4"/>
    <rect width="640" height="38" fill="#fcfcfd"/>
    <g fill="#c4cad3"><circle cx="18" cy="19" r="4"/><circle cx="32" cy="19" r="4"/><circle cx="46" cy="19" r="4"/></g>
    <rect x="168" y="10" width="304" height="18" rx="7" fill="#eef0f4"/>
    <rect y="38" width="135" height="322" fill="#e6e9f0"/>
    <rect x="16" y="63" width="24" height="24" rx="6" fill="#7772ce"/>
    <path d="m22 77 6-8 6 8-6 4z" fill="white"/>
    <g font-family="geist,sans-serif" fill="#626a77" font-size="13">
      <text x="47" y="80" font-weight="650" fill="#262f40">Studio</text>
      <text x="19" y="124">Overview</text>
      <text x="19" y="156">Projects</text>
      <rect x="9" y="169" rx="6" width="117" height="27" fill="#d2d8ea"/>
      <text x="19" y="187" fill="#3f4684" font-weight="600">Releases</text>
      <text x="19" y="220">Settings</text>
      <rect x="184" y="85" width="404" height="221" rx="13" fill="#dce0e8"/>
      <rect x="184" y="81" width="404" height="221" rx="13" fill="#fff"/>
      <text x="218" y="129" font-size="22" font-weight="650" fill="#232d40">Publish changes?</text>
      <text x="218" y="162" font-size="15">Share the latest version with your team.</text>
      <path d="M218 197H554" stroke="#e4e7ec"/>
      <rect x="320" y="225" width="106" height="42" rx="7" fill="#eef0f4"/>
      <rect x="441" y="225" width="110" height="42" rx="7" fill="#5449c8"/>
      <g text-anchor="middle" font-size="15" font-weight="600">
        <text x="373" y="251" fill="#39425b">Cancel</text>
        <text x="471" y="251" font-size="13" fill="white">Publish</text>
      </g>
    </g></svg>`
}

export function coordinatePage({zh,css,script,logo,license}) {
  const t = (en,cn)=>zh?cn:en
  const base = 'https://rainhuang0220.github.io/cua-devtools/'
  const repo = 'https://github.com/rainhuang0220/cua-devtools'
  const here = base+'coordinates/'
  const root = base
  const title = t('Screenshot to screen coordinates · CUA DevTools','截图坐标转屏幕坐标 · CUA DevTools')
  const desc = t('Convert computer-use clicks from a resized or padded screenshot to browser CSS pixels or desktop coordinates. Copy a Python or JavaScript mapping and test it locally.',
    '把缩放、裁剪或带留白的截图坐标转换为浏览器 CSS 像素或桌面坐标。支持副屏与负原点，可复制 Python 和 JavaScript 换算代码。')
  const field = (k,label,val,group='') => `<label for="${k}"><span>${label}</span><input id="${k}" aria-label="${group} ${label}" type="number" step="any" autocomplete="off" value="${val}"></label>`
  const inName = t('Image','截图'), outName = t('Input','输入区域')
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
<meta property="og:description" content="${desc}">
<meta property="og:image" content="${here}preview.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${logo}">
${license}
<style>${css}</style>
</head>
<body>
<header><nav>
<a class="brand" href="${root}"><img width="30" height="30" alt="" src="${logo}">CUA DevTools</a>
<a class="measure" href="${root}#calibrate">${icon('target')}${t('Measure drift','测量偏移')}</a>
<a class="repo" href="${repo}" aria-label="GitHub">${icon('github')}<span>GitHub</span></a>
<a href="${here+(zh?'':'zh/')}" id="language">${t('中文','English')}</a>
</nav></header>
<main>
<section class="intro"><div><h1>${t('Screenshot to screen coordinates','截图坐标转屏幕坐标')}</h1>
<p>${t('Pick a point in the image. Get the coordinates your input driver expects.','点选截图中的目标位置，查看鼠标或浏览器应当使用的坐标。')}</p></div>
<div class="openGroup"><button id="clearImage" class="bordered" hidden>${t('Clear image','移除图片')}</button><button class="primary" id="openImage">${icon('folder')}${t('Open screenshot','打开截图')}</button>
<input id="file" type="file" hidden accept="image/png,image/jpeg,image/webp"></div>
</section>
<div class="presets" aria-label="${t('Geometry examples','换算示例')}">
${[['resize','Resized','缩放截图'],['retina','2× display','两倍像素'],['crop','Window crop','窗口裁剪'],['left','Left monitor','左侧副屏'],['pad','Letterbox','上下留白']].map(([k,a,b])=>'<button data-preset="'+k+'">'+t(a,b)+'</button>').join('')}
<span id="local" hidden>${t('Local screenshot · Clear image to see examples','本地截图 · 移除图片后可查看换算示例')}</span>
<button id="reset">${icon('rewind')}${t('Reset','重置')}</button></div>
<div class="panes">
<section class="pane">
<div class="panelTitle"><span class="number source">01</span><h2>${t('Model image','模型看到的图像')}</h2><span id="imageSize"></span></div>
<div class="canvas"><div id="surface" tabindex="0" role="group" aria-label="${t('Click or move the point with arrow keys','点击或按方向键移动目标点')}">
<div class="art">${sample()}<img alt="" hidden></div><div class="marker selected"></div>
</div></div>
<div class="pointRows">
<span>${t('Image point','图像坐标')}</span>
${field('x','X',1056,inName)+field('y','Y',492,inName)}
</div>
<button id="jump">${t('Mapped point','换算结果')}<span id="mobilePoint"></span>${icon('down',14)}</button>
<div class="fields">
${field('iw',t('Width','宽度'),1280,inName)+field('ih',t('Height','高度'),720,inName)}
</div>
<details id="bars"><summary>${t('Image padding','图像留白')}</summary><div class="fields four">
${field('l',t('Left','左'),0)+field('t',t('Top','上'),0)+field('r',t('Right','右'),0)+field('b',t('Bottom','下'),0)}
</div></details>
</section>
<section class="pane">
<div class="panelTitle"><span class="number dest">02</span><h2>${t('Input area','输入坐标区域')}</h2><span id="outputSize"></span></div>
<div class="canvas"><div id="mapped">
<div class="art">${sample()}<img alt="" hidden></div><svg id="path" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><line vector-effect="non-scaling-stroke"/></svg>
<div class="marker raw"></div><div class="marker projected"></div></div></div>
<div class="pointRows result"><span>${t('Mapped point','换算结果')}</span><output id="answer" aria-live="polite"></output>
<button id="copyPoint" aria-label="${t('Copy full precision coordinates','复制完整精度坐标')}" title="${t('Copy full precision coordinates','复制完整精度坐标')}">${icon('copy')}</button></div>
<div class="fields">
${field('ow',t('Width','宽度'),1920,outName)+field('oh',t('Height','高度'),1080,outName)}
</div>
<div class="fields origins">
${field('ox',t('Origin X','原点 X'),0,outName)+field('oy',t('Origin Y','原点 Y'),0,outName)}
</div></section></div>
<div class="explain"><div id="explanation" role="status"></div>
<div class="privacy">${icon('shield',15)}${t('Image stays in this tab','图片只在本页处理')}</div></div>
<noscript>${t('JavaScript is required for the interactive mapper. The conversion formula is below.','交互换算需要 JavaScript。下方也有计算方法。')}</noscript>
<section class="codePane pane">
<div class="panelTitle"><h2>${t('Use in your driver','在驱动中使用')}</h2>
<div class="languages"><button data-lang="python">Python</button><button data-lang="js">JavaScript</button></div>
<button id="copyCode" class="bordered">${icon('copy')}${t('Copy code','复制代码')}</button></div>
<pre><code id="resultCode"></code></pre>
<p>${t('This function only converts points. Recompute it after a change to zoom, padding, capture bounds or display.','函数只计算位置。缩放、留白、截图范围或显示器变化后需重新换算。')}</p>
</section>
<section class="guide"><h2>${t('Which dimensions should I enter?','尺寸应该怎么填？')}</h2>
<p>${t('Use the final image seen by the model on the left. On the right, enter the rectangle that was captured, in the units your input API accepts. The origin is the top-left corner of that rectangle.','左侧使用模型最终看到的图像尺寸。右侧按输入接口使用的单位，填写被截取区域的宽度、高度和左上角原点。')}</p>
<div class="formula">X = ${t('origin X + (x − left padding) × input width / content width','原点 X + (x − 左侧留白) × 输入宽度 / 内容宽度')}<br>Y = ${t('origin Y + (y − top padding) × input height / content height','原点 Y + (y − 顶部留白) × 输入高度 / 内容高度')}</div>
<h3>${t('Browser viewport','浏览器视口')}</h3>
<p>${t('Playwright mouse input uses CSS pixels relative to the main frame. For a 2880 × 1800 screenshot of a 1440 × 900 CSS viewport, divide each image coordinate by two. If your image already uses CSS pixels, applying that ratio again would create a miss.','Playwright 鼠标坐标以主框架的视口为基准，单位是 CSS 像素。若截图为 2880 × 1800，视口为 1440 × 900，则横纵坐标都除以二。若截图已是 CSS 像素，重复换算反而会点偏。')}
<a href="https://playwright.dev/docs/api/class-mouse">Playwright Mouse ↗</a></p>
<h3>${t('Resized computer-use screenshots','经缩放的电脑操作截图')}</h3>
<p>${t('Keep the dimensions of the image you passed to the model. For a 1280 × 720 image of a 1920 × 1080 display, (320, 240) maps to (480, 360). Subtract any image padding before scaling. A point in a black bar has no destination.','保存传给模型的最终图像尺寸。把 1920 × 1080 的显示区域缩至 1280 × 720 时，图像上的 (320, 240) 对应输入点 (480, 360)。先扣除留白再缩放，落在黑边中的点没有有效的输入坐标。')}
<a href="https://developers.openai.com/api/docs/guides/tools-computer-use">OpenAI ↗</a> · <a href="https://platform.claude.com/docs/en/agents-and-tools/tool-use/computer-use-tool">Claude ↗</a></p>
<h3>${t('A cropped window or a second display','窗口裁剪或多屏幕')}</h3>
<p>${t('If your driver uses desktop coordinates, a display left of the origin can have negative X values. Enter the location reported by that driver. A window crop uses the crop’s origin. Map each display separately when scales differ. This calculator assumes an axis-aligned image with no rotation or scrolling.','若驱动使用桌面全局坐标，位于原点左侧的屏幕可能有负 X。请使用驱动报告的位置。截取窗口局部时要填裁剪原点。不同缩放的显示器要分别换算。此工具假定图像与输入区域轴对齐，期间没有旋转或滚动。')}</p>
<div class="call"><a class="primary" href="${root}#calibrate">${t('Test eight clicks','实测八个点')} ${icon('arrow')}</a>
<a href="${root}#miss">${t('Replay a 112 px miss','回放偏移 112 px 的案例')} ${icon('arrow')}</a></div>
</section>
</main>
<footer><span>CUA DevTools</span><a href="${repo}/tree/main/web/coordinates">${t('Source code','查看源码')}</a><a href="${repo}/blob/main/SECURITY.md">${t('Privacy','隐私说明')}</a></footer>
<div id="toast" role="status" hidden></div>
<script>${script}</script></body></html>`
}
