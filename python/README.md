# CUA DevTools for Python

Turn a Playwright run into a local trace with intended bounds, delivered clicks and explicit state checks. Open the result in the [viewer](https://rainhuang0220.github.io/cua-devtools/) or its [offline HTML](https://github.com/rainhuang0220/cua-devtools/releases/latest/download/cua-devtools.html).

In your project’s virtual environment, install the [release wheel](https://github.com/rainhuang0220/cua-devtools/releases/download/v0.4.0/cua_devtools-0.4.0-py3-none-any.whl).

```bash
python -m pip install https://github.com/rainhuang0220/cua-devtools/releases/download/v0.4.0/cua_devtools-0.4.0-py3-none-any.whl
```

The module uses the standard library and your existing Playwright page. It has no browser installer, model client or server. Requires Python 3.10+.

Already have a Playwright `trace.zip`? [Open its event timeline](https://rainhuang0220.github.io/cua-devtools/#playwright) or [make a Markdown report](https://rainhuang0220.github.io/cua-devtools/playwright/) without adding a recorder. The optional recorder below adds target bounds, observed events and user-defined checks.

## Synchronous Playwright

```python
from cua_devtools import Recorder

# Use a disposable test page in a browser you control.
rec = Recorder(page, title="Send a message")
rec.click("#send", at=(856, 555), label="Send",
          check=lambda: page.is_visible("#receipt"),
          check_name="Sent receipt appeared")
rec.done()
rec.save("send.trace.json")
```

This **executes** the click. Pass the point your agent chose in viewport CSS pixels. Omit `at` to click the current center. A visible rectangle alone does not establish that the intended element received the event. If the page navigates, an event handler intercepts the click, or the target is inside a child frame, the recorder may lack a receipt.

## Asynchronous Playwright

```python
from cua_devtools import AsyncRecorder

rec = AsyncRecorder(page)
expected = "example"

async def matches():
    return await page.input_value("#search") == expected

await rec.step("type", lambda: page.keyboard.type(expected),
               label="Search", check=matches, check_name="Search field matches")
rec.save("search.trace.json")
```

The example expects a focused search input. Await each action. Both recorders take zero-argument callbacks. Return a boolean from the check and wait inside it with a bounded timeout if the app updates asynchronously. A false result is recorded for inspection. A raised exception propagates and marks the step failed without copying the exception text into the trace. An absent check leaves the action unverified.

- `rec.trace()` returns a detached dictionary. `save` writes a new file exclusively.
- `rec.done()` marks a claim of completion. The viewer will look for evidence.
- `screenshots=True` captures the whole viewport. Visible text, including secrets, will appear in the images. The default is off. Avoid sensitive labels and review [privacy details](https://github.com/rainhuang0220/cua-devtools/blob/main/SECURITY.md).
- Keep the viewport size fixed and avoid concurrent input. The event listener lives only for the requested click. A trusted click alone cannot identify its sender.
- `timeout` controls locator and screenshot waits in milliseconds. The default is 3,000.

## Try it without an account

From a checkout with Python and an activated virtual environment, run

```bash
python -m pip install . playwright
python -m playwright install chromium
python examples/python_mail.py
```

The script operates a local HTML fixture and writes `python-mail.trace.json`. It first misses Send by 112 CSS pixels, then clicks the target center. The failed attempt stays visible after the retry. No email leaves the machine.

[JavaScript recorder](https://github.com/rainhuang0220/cua-devtools#record-a-run) · [Existing Responses or Messages logs](https://github.com/rainhuang0220/cua-devtools/blob/main/docs/import.md)
