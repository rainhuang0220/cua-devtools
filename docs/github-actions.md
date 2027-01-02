# See the first failing Playwright step in GitHub Actions

[中文](#中文) · [Inspect the example in your browser](https://rainhuang0220.github.io/cua-devtools/#playwright) · [Action source](../action/report.mjs)

The click returned at step 3. The visibility check passed at step 4. The text check failed at step 5. A short table in the workflow summary shows where to start looking without sharing the raw archive.

## Add it to an existing test job

Use the following steps after installing your test dependencies and browsers. If you already have a test step, add the trace option to that step instead of running the suite twice.

```yaml
- name: Run Playwright
  run: npx playwright test --trace retain-on-failure

- name: Explain the failure
  if: failure()
  uses: rainhuang0220/cua-devtools@v0.5.0
```

Open **Actions → the workflow run → Summary**. The action uses the runner’s built-in Node.js 24. It needs no package install, browser launch or token input. It writes Markdown to [the job summary](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands#adding-a-job-summary) and numeric counts and a limit flag to the step outputs. Playwright still decides whether your tests failed.

The default path is `test-results`. Set `with.path` if your tests use a [different output directory](https://playwright.dev/docs/api/class-testconfig#test-config-output-dir) or run in a subdirectory. Use a path relative to the workspace. Supply a directory to find files named `trace.zip` recursively, or specify one ZIP directly.

```yaml
- name: Explain the checkout test
  if: failure()
  uses: rainhuang0220/cua-devtools@v0.5.0
  with:
    path: apps/checkout/test-results
```

## Example summary

This is the output of the [synthetic example](../examples/playwright.zip) included in [this repository's tests](../.github/workflows/test.yml). The test job expects one failed trace. Its green status confirms that the example was read correctly.

<!-- example-start -->
## Playwright trace summary

**1 parsed · 1 with recorded failures · 0 skipped**

### Trace 1

First recorded failure at step **5**. Steps shown **1–5 / 5**.

| Step | Action | Evidence | Status |
|---:|:---|:---|:---|
| 1 | Type | Call returned | Unverified |
| 2 | Verify | Assertion passed | Verified |
| 3 | Click | Call returned | Unverified |
| 4 | Verify | Assertion passed | Verified |
| 5 | Verify | Assertion failed | Failed |

A returned call does not prove the app changed. The test runner determines the suite result.

<!-- example-end -->

## Interpreting the counts

| Output | Meaning |
| --- | --- |
| `traces` | Archives parsed successfully. Retries can produce multiple traces for one test. |
| `failures` | Parsed archives with at least one recorded failure. A later retry can still pass. |
| `skipped` | Attempted archives that were malformed, unreadable, unsupported or over budget. |
| `limited` | `true` when a directory, archive-count or total input cap prevented a complete scan. Narrow the path. |

- The action shows up to seven imported steps around the first failure in each of the first three failing archives. Trace numbers are one-based positions in the sorted list of candidate paths, including skipped files. If no imported steps failed, it shows one readable excerpt. No failures recorded does not establish that a test passed.
- Missing traces? Check the [trace option](https://playwright.dev/docs/test-cli), output directory and whether the test started. A missing directory or invalid archive produces a diagnostic. Runner I/O errors such as an unwritable summary can fail the reporting step.
- The scan visits up to 4,096 directory entries and attempts at most 20 ZIPs in path order. Each archive is limited to 64 MiB, with a combined input budget of 128 MiB. Symlinks, absolute paths and parent traversal are excluded. See [supported Playwright formats](playwright.md#evidence-and-limits).
- Use trusted outputs. Anyone who can read the run summary can see the action sequence, step numbers and verdicts. The action omits paths, test names, durations, selectors, screenshots, coordinates, typed values, URLs and error messages. It does not redact other steps' logs or any artifacts published by your own workflow. [Privacy notes](../SECURITY.md)

## 中文

把上方第一段 YAML 放到已安装好 Playwright 和浏览器的任务里。已有测试命令时，只需补上 `--trace retain-on-failure` 并追加报告步骤。失败后进入 **Actions → 对应运行 → Summary**，即可查看首次失败前后的操作。点击返回成功不代表页面已经达到预期状态。[示例](https://rainhuang0220.github.io/cua-devtools/#playwright)里第 3 步点击调用返回，第 4 步检查通过，第 5 步断言失败。

默认递归读取工作区 `test-results` 下的 `trace.zip`。自定义路径用 `with.path` 指向一个目录或单个 ZIP。最多尝试 20 份归档，展示前 3 份含失败记录的摘要，每份最多 7 步。重试单独计数。没有找到记录时，请检查路径和录制选项。

原始 ZIP 留在执行器上。摘要对有权查看该次运行的人可见，保留动作类型、顺序、步骤编号和结果。文件路径、输入文本、截图和错误原文不会写入摘要。其他步骤的日志和上传文件仍需单独检查。
