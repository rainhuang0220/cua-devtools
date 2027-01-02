# CUA DevTools

**Agent 说「邮件已发送」，实际点了「存草稿」。**

在本地回放电脑操作，查看点击落点、页面变化和结果检查。可直接打开 OpenAI Responses、Claude Messages、Freefall、DeskDive 记录和本项目的 Playwright 录制文件。

**[打开交互回放](https://rainhuang0220.github.io/cua-devtools/)** · **[测试自己的 Agent](https://rainhuang0220.github.io/cua-devtools/#check)** · [测量偏移](https://rainhuang0220.github.io/cua-devtools/#calibrate) · [下载离线单文件](https://github.com/rainhuang0220/cua-devtools/releases/latest/download/cua-devtools.html) · [English](README.md)

**Playwright 测试失败了？** [查看第 5 步失败的断言](https://rainhuang0220.github.io/cua-devtools/#playwright) · [用自己的 trace.zip 生成报告](https://rainhuang0220.github.io/cua-devtools/playwright/zh/) · [接入 GitHub Actions](docs/github-actions.md#中文)

[![回放一次偏左 112 像素的点击，并对比修复后的结果](assets/replay.gif)](https://rainhuang0220.github.io/cua-devtools/)

进入示例，第 6 步调用返回 `OK`，浏览器接收到的点击坐标为 `(856, 555)`，比「发送」按钮中心向左偏了 **112 个 CSS 像素**。点「差异」能看见草稿数增加。点「对比修复后的运行」能看见邮件发送成功的回执。[示例脚本](examples/mail.mjs)只操作本地测试页面，不发送邮件。

## 在 GitHub Actions 里查看失败步骤

在现有任务里保留失败测试的记录，并加上报告步骤。打开任务摘要，就能看到首次失败附近的操作。原始 ZIP 留在执行器上。

```yaml
- run: npx playwright test --trace retain-on-failure
- if: failure()
  uses: rainhuang0220/cua-devtools@v0.5.0
```

[示例报告和自定义路径](docs/github-actions.md#中文) · [隐私说明](SECURITY.md)

## 无需 SDK 的自测

1. 在 Agent 可操作的浏览器中打开[自测页](https://rainhuang0220.github.io/cua-devtools/#check)。
2. 复制测试指令，交给 Agent 依次点击三个目标并填写固定测试字符串。
3. 查看每次偏移、未命中次数和输入值是否匹配。点击「保存 JSON」可留作回归样例，点击「查看记录」可逐步复盘。

页面只测量网格内收到的点击，单位为 CSS 像素。它不能辨别点击者、观测网格外的点击或定位操作系统层面的原因。没有指针坐标的键盘激活不参与距离中位数计算。完成时清空测试输入，记录只保存比对结果。

总是点偏时，试试[八点测量](https://rainhuang0220.github.io/cua-devtools/#calibrate)。前五个点估算偏移规律，后三个点独立复核。可对照[固定偏移示例](https://rainhuang0220.github.io/cua-devtools/#shift)和[缩放偏差示例](https://rainhuang0220.github.io/cua-devtools/#scale)。结果只适用于当前测试网格，不会改变系统设置。

**[把截图坐标转成输入坐标](https://rainhuang0220.github.io/cua-devtools/coordinates/zh/)**。支持缩放截图、上下留白、局部裁剪和左侧副屏。点一下目标就能看到原坐标会落在哪里，并复制 Python 或 JavaScript 换算代码。图片只在当前标签页处理。[实测同一按钮，为什么两张 Playwright 截图里的坐标相差一倍？](docs/screenshot-clicks.zh-CN.md)

## 打开自己的记录

把 Playwright `trace.zip`、JSON 或 JSONL 文件拖进[查看器](https://rainhuang0220.github.io/cua-devtools/)。无需登录、API Key 或后端。敏感环境可下载 HTML，断网后在本地打开。

| 输入 | 可检查的信息 |
| --- | --- |
| [Playwright `trace.zip`](docs/playwright.md) | 浏览器调用、请求坐标、超时错误和单独记录的断言。跳过截图文件与网络日志。[断言失败示例](https://rainhuang0220.github.io/cua-devtools/#playwright) |
| Playwright 录制器 · [Python](python/README.md) / [JavaScript](src/playwright.js) | 目标范围、浏览器实际接收的点击、状态检查、可选的前后截图 |
| [OpenAI Responses](https://rainhuang0220.github.io/cua-devtools/#responses) | 批量指令、重复坐标、首尾有记录的内嵌截图 |
| [Claude Messages](https://rainhuang0220.github.io/cua-devtools/#messages) | 按 ID 匹配工具请求和回执，区分工具错误、跳过和缺少结果 |
| Freefall · `~/Library/Application Support/Freefall/history.json` | 命令、执行结果、重复坐标与各阶段耗时 |
| Freefall · `runs/*.jsonl` | 每次运行的耗时和完成记录 |
| DeskDive 历史记录与 schema 1 事件流 | 已批准、已验证、策略拦截、用户接管与事件缺失 |
| [自定义记录](examples/minimal.json) | 将自己的 Agent 接入，按需提供每一步的用量和费用 |

有现成对话记录时，按时间顺序导出一次即可，无需重新运行 Agent。[Python 导出示例](docs/import.md)。查看器忽略远程图片链接和文件 ID。内嵌截图可能包含隐私，分享前请预览摘要。

Freefall 和 DeskDive 示例按上游公开格式构造。日志里没有的截图不会被补画，指令中的坐标也不会当成真实落点。缺乏结果证据时标为「未验证」。

## 让编程助手排查一份记录

可选的 [debug-computer-use 技能](skills/debug-computer-use/SKILL.md)会区分首次失败和后续重试，只返回精简的诊断信息，不输出截图和输入文本。比如给它这条指令。

> 检查 run.json，指出第一次失败在第几步，最后一次检查能证明什么。不要重做原操作。

在项目内使用 [Skills CLI](https://github.com/vercel-labs/skills) 和 Node.js 22.20+ 安装。

```bash
npx skills@1.12.2 add rainhuang0220/cua-devtools --skill debug-computer-use
```

已有本仓库源码时，也可以用 Node.js 20+ 直接离线运行，无需安装依赖。

```bash
node skills/debug-computer-use/scripts/inspect.mjs examples/minimal.json
```

示例中，工具返回成功，点击偏左 112 px，结果检查失败。编程助手可能把摘要和文件名发给其服务提供商。[隐私说明](SECURITY.md)

## 终端

只需 Node.js 20+ 和 Git。直接运行示例，查看第 5 步失败的断言。CLI 没有运行时依赖。

```bash
git clone --depth 1 --branch v0.5.0 https://github.com/rainhuang0220/cua-devtools.git
node cua-devtools/bin/cua-devtools.js report cua-devtools/examples/playwright.zip
```

若要在项目中反复使用，请将 [cua-devtools-0.5.0.tgz](https://github.com/rainhuang0220/cua-devtools/releases/download/v0.5.0/cua-devtools-0.5.0.tgz) 下载到含有 `package.json` 的项目根目录。保留该文件以便重装。此方法兼容 [npm 12 默认的 Git 依赖限制](https://docs.npmjs.com/cli/v12/using-npm/config/#allow-git)。

```bash
npm install --save-dev ./cua-devtools-0.5.0.tgz
npx cua-devtools doctor
npx cua-devtools calibrate
npx cua-devtools view run.json
npx cua-devtools check run.json --json
npx cua-devtools report trace.zip > issue.md
npx cua-devtools report run.json --link
```

`check` 有步骤失败时返回 1，输入错误时返回 2，其他情况返回 0。加 `--strict` 后警告和未验证步骤也会返回 1。重试成功后，之前失败的步骤仍保留。文件名使用 `-` 可从标准输入读取。

## 接入 Playwright

### Python

[在项目的虚拟环境安装 Python 包](python/README.md)。支持同步和异步页面。

```python
from cua_devtools import Recorder

rec = Recorder(page)
rec.click("#send", at=(856, 555), label="发送",
          check=lambda: page.is_visible("#receipt"))
rec.save("run.trace.json")
```

[可运行示例](examples/python_mail.py) · [异步写法](python/README.md#asynchronous-playwright)

### JavaScript

```js
import { record } from 'cua-devtools/playwright'

const rec = record(page, { title: '发送邮件', screenshots: true })
await rec.click({
  target: '#send',
  label: '发送',
  at: [856, 555],
  check: {
    name: '页面出现发送回执',
    test: () => page.isVisible('#receipt')
  }
})
await rec.save('run.json')
```

该调用会真实点击，请使用你控制的测试环境。传入 `at` 可记录 Agent 选择的坐标，省略时点当前目标的中心。异步页面需要在检查函数里等待结果，并设置超时。[运行完整示例](README.md#record-a-run) · [格式与边界](docs/format.md)

## 隐私

在[网页版](https://rainhuang0220.github.io/cua-devtools/)选择「故障报告 → 步骤图片 → 保存 PNG」，可导出一张[诊断图](docs/step-report.png)。图片只绘制当前步骤的结果和相对偏移，没有测量偏移时改用整条记录的统计。图中没有原始截图。

「复制回放链接」将[不含截图的摘要](https://rainhuang0220.github.io/cua-devtools/#report=r1.2.2.8.0.1n.0.0.1_8.2.8.0.8_8.2.8.0.3_8.2.8.0.4_k.2.8.0.1_2.1.7.5.8.-34.0.34_d.3.0.3k.-1)写入网址的片段部分。链接额外包含取整后的横向和纵向偏移。拿到链接即可查看，分享后无法撤回，请先预览。记录过长时可改用 Markdown。

截图默认关闭。原始记录和 HTML 回放可能包含敏感内容。`view` 会打印本地副本路径，用完后请自行删除。故障报告只输出动作类型、步骤、状态、相对距离和耗时，不包含任意文本、截图、绝对坐标或身份信息。分享前请检查预览。

[贡献指南](CONTRIBUTING.md) · [安全说明](SECURITY.md) · [MIT](LICENSE)

独立项目，不依赖闭源桌面助手的内部数据。
