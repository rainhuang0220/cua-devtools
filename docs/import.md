# Replay a computer-use transcript

Have a log already? Drop one conversation into the [viewer](https://rainhuang0220.github.io/cua-devtools/). The page runs locally in the current tab. The [offline HTML](https://github.com/rainhuang0220/cua-devtools/releases/latest/download/cua-devtools.html) also works with the network disconnected.

| Source | Input | Example result |
| --- | --- | --- |
| OpenAI Responses | An array of computer call items, a Response object, or one request or response per JSONL line | [Four unverified actions, including a repeated click](https://rainhuang0220.github.io/cua-devtools/#responses) |
| Claude Messages | The `messages` array, an object containing it, or the tool blocks | [One tool error](https://rainhuang0220.github.io/cua-devtools/#messages) |

Export **one conversation per file, oldest first**. Include each call and result once. Appending the entire conversation after every turn duplicates IDs and makes it ambiguous which result belongs to which call. Streaming deltas, code-execution transcripts and arbitrary tool names are outside the supported formats.

For a Playwright archive, [import `trace.zip` directly](playwright.md). No conversion script is required.

## OpenAI Responses

Save the `computer_call` items your loop receives and the `computer_call_output` items your driver returns. A Response alone still shows the actions the model requested. Include the matching output for an after-frame. Keep each pair in order.

If your Python loop already has `response.output` and an input item named `computer_result`, this collects the relevant items for one iteration. Initialize `records = []` once before the loop.

```python
for item in response.output:
    if item.type == "computer_call":
        records.append(item.model_dump(mode="json"))
records.append(computer_result)
```

Here `computer_result` is the actual input dictionary with `type="computer_call_output"`, its matching `call_id` and the `output` object. Omit the append if you have no result. For multiple calls, append each result in the order recorded.

- A completed call means the model finished generating the request. It gives no evidence that the driver executed it. See the [computer-use guide](https://developers.openai.com/api/docs/guides/tools-computer-use).
- A call with three actions and one returned screenshot contributes three steps. Only the last gets the returned picture. The first can use the previous call’s picture. There are no fabricated frames between them.
- The viewer understands an `actions` array and the legacy single `action`. It uses requested coordinates. It cannot reconstruct a delivered click, a target rectangle or a business outcome from these fields.
- File IDs and remote URLs are ignored. Use embedded `data:image/…;base64,…` screenshots for local replay.

[Download the JSONL example](../examples/responses.jsonl)

## Claude Messages

If you already have a list of Python message dictionaries, keep the assistant and user turns together. For SDK objects, convert them before saving.

```python
def as_json(item):
    return item.model_dump(mode="json") if hasattr(item, "model_dump") else item

records = []
for message in messages:
    data = as_json(message)
    if isinstance(data.get("content"), list):
        for item in data["content"]:
            block = as_json(item)
            if block.get("type") in {"tool_use", "tool_result"}:
                records.append(block)
```

The viewer pairs `tool_use` with `tool_result` by ID. It recognizes both the current `toolset_name="computer"` member tools and the older `name="computer"` plus `input.action` form. An unrelated tool called `left_click` is ignored.

A normal result acknowledges the tool. A result carrying `is_error: true` marks a failure. Claude’s documented skip message after an earlier error marks a skipped action. A zoomed crop is never reused as a full-screen coordinate plane. See the [computer tool protocol](https://platform.claude.com/docs/en/agents-and-tools/tool-use/computer-use-tool).

[Download the Messages example](../examples/messages.json)

## Save a local file

Run this once after either example. The raw file can contain private screenshots, typed text, tool parameters and results. Keep it outside source control. On POSIX the example requests owner-only access and fails if the file exists.

```python
import json
import os

fd = os.open("session.trace.json", os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
with os.fdopen(fd, "w", encoding="utf-8") as out:
    json.dump(records, out)
```

Open `session.trace.json` in the viewer. These two adapters discard the text arguments, IDs, message bodies and error strings in the normalized trace. **An embedded image still contains everything visible on screen.** Review the structural export before sharing. [Privacy limits](../SECURITY.md)

## Reproduce the checks

From a checkout with Node.js 20+ installed, these commands require no credentials.

```bash
node bin/cua-devtools.js check examples/responses.jsonl --strict
node bin/cua-devtools.js check examples/messages.json
```

Both exit 1. The first fails only in strict mode due to missing verification. The second has an explicit tool error. To check the shipped fixtures against pinned Python SDK types, run `uv run tests/sdk_roundtrip.py`. This optional test installs packages and uses no model API.

If you control the driver, [record independent state checks](format.md#playwright) as well. An application-specific check is what lets a replay distinguish a click that reached the button from an action that actually finished.
