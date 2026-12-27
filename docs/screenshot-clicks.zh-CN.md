# 为什么 Playwright 在两倍像素下点到了另一个按钮？

[English](screenshot-clicks.md) · [打开坐标换算器](https://rainhuang0220.github.io/cua-devtools/coordinates/zh/#retina) · [查看实验源码](../tests/pixel-roundtrip.mjs)

在 960 × 600 的浏览器视口里，绿色目标的中心是 (240, 160)，另一个按钮的中心是 (480, 320)。浏览器设置为两倍像素后，**1920 × 1200 的截图里，绿色目标恰好位于 (480, 320)**。直接把这个坐标交给鼠标，第二个按钮就会收到点击。调用成功，绿色按钮的计数器仍然是零。

Playwright 的[鼠标坐标](https://playwright.dev/docs/api/class-mouse)使用主框架视口中的 CSS 像素。[页面截图](https://playwright.dev/docs/api/class-page#page-screenshot)默认按设备像素生成。处理方法取决于发给识别器的那张图片。

## 可以控制截图时

截取 CSS 尺寸的可见视口，并让识别器直接使用这张原图。

```js
const png = await page.screenshot({ scale: 'css' })
// 识别器从实验图片中读到 [240, 160]
```

此时图片里的一个像素对应一个 CSS 像素。再次除以设备像素比会得到错误的 (120, 80)。如果驱动本来就用元素定位器，可以直接让 Playwright 处理点击位置。

## 图片经过处理时

保留**最终图片**的尺寸，以及截图时它覆盖的视口区域。以下五组结果来自同一个两倍像素浏览器环境中的同一按钮。

| 识别器接收到的图片 | 尺寸 | 识别出的中心 | 正确点击坐标 |
| --- | --- | --- | --- |
| 设备像素截图 | 1920 × 1200 | (480, 320) | (240, 160) |
| CSS 像素截图 | 960 × 600 | (240, 160) | (240, 160) |
| 缩小后的视口截图 | 720 × 450 | (180, 120) | (240, 160) |
| 从 (80, 48) 开始的 CSS 裁剪图 | 480 × 320 | (160, 112) | (240, 160) |
| 上下各补 144 px 的截图 | 768 × 768 | (192, 272) | (240, 160) |

整张图片刚好覆盖视口且没有留白时，按两个轴的比例分别换算。下面的代码只计算位置，不发送点击。

```js
const viewport = { width: 960, height: 600 }
const image = { width: 720, height: 450 }
const [x, y] = [180, 120]
const point = [x * viewport.width / image.width, y * viewport.height / image.height]
// [240, 160]
```

如果图片只覆盖[局部区域](https://rainhuang0220.github.io/cua-devtools/coordinates/zh/#crop)，先映射到该区域的 CSS 尺寸，再加上裁剪原点。如果图片有[留白](https://rainhuang0220.github.io/cua-devtools/coordinates/zh/#pad)，先拒绝落在边条内的点，减去留白再缩放。[查看边界检查和公式](../web/coordinates/math.js)。

可滚动页面的整页截图还需要把文档坐标转换为视口坐标。滚动、窗口变化或排版改变后要重新截图。在真实业务里，重试前先核实应用状态，避免重复提交。

## 在本地复现

在安装了 Node.js 20+ 和 Playwright Chromium 的项目源码目录里执行

```bash
node tests/pixel-roundtrip.mjs --save
node bin/cua-devtools.js view pixels.trace.json
```

首次运行可先执行 `npm ci --ignore-scripts` 和 `npx playwright install chromium`。实验只用禁用网络的本地页面。去掉 `--save` 只打印结果。保留参数时会创建 `pixels.trace.json`，拒绝覆盖同名文件。

1. 独立页面在图片里查找绿色像素，无法访问测试页面的元素布局。
2. 分别发送原始图片坐标和换算后的坐标。录制器记录点击实际到达的元素，目标计数器独立验证结果。
3. 保存的两倍像素示例中，第一次偏离目标中心约 288 个 CSS 像素，第二次命中且计数器加一。两次工具调用都成功。

实验在 1、1.25、1.5、2、3 五档设备缩放下分别运行五种图片处理方式。25 个换算后的点击都通过了计数检查。该结果只验证 Chromium 中这一组固定的几何关系，无法代表模型准确率或诊断物理显示器。

[让自己的 Agent 实测八个点](https://rainhuang0220.github.io/cua-devtools/#calibrate) · [返回 CUA DevTools](../README.zh-CN.md)
