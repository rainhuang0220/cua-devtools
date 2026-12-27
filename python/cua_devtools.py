"""Record explicit Playwright actions without installing any global listeners."""

from __future__ import annotations

import inspect
import json
import math
import os
from base64 import b64encode
from contextlib import contextmanager
from copy import deepcopy
from time import monotonic

_ACTIONS = {
    "observe", "open", "click", "double_click", "right_click", "move", "drag",
    "scroll", "type", "key", "wait", "focus", "verify", "action",
}

# The handle lives in the target document for exactly one mouse action.
# Do not read element text, field values or unrelated events.
_LISTEN = """el => {
  const win = el.ownerDocument.defaultView
  if (win !== win.top) return null
  let result = null
  function listen(e) {
    if (result || !e.isTrusted) return
    const hit = e.target instanceof Element ? e.target : null
    result = {
      landed: [e.clientX, e.clientY],
      onTarget: e.composedPath().includes(el),
      hit: hit?.closest('[data-cua-label]')?.getAttribute('data-cua-label')?.slice(0, 100)
        || hit?.tagName.toLowerCase() || 'document'
    }
  }
  win.addEventListener('click', listen, true)
  return () => {
    win.removeEventListener('click', listen, true)
    return result
  }
}"""


def _point(at):
    if at is not None and (
        not isinstance(at, (list, tuple)) or len(at) != 2 or
        not all(type(x) in (int, float) and math.isfinite(x) and abs(x) <= 1e6 for x in at)
    ):
        raise ValueError("Expected a pair of finite CSS coordinates.")
    return list(at) if at is not None else None


def _position(step, box, at):
    if not box:
        raise ValueError("Expected a visible target.")
    step["target"] = dict(box, name=step.get("label"))
    step["point"] = at if at is not None else [
        box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    ]


def _text(label):
    if not isinstance(label, str):
        raise TypeError("Labels must be strings.")
    return label[:160]


def _callbacks(action, check):
    if not callable(action) or (check is not None and not callable(check)):
        raise TypeError("Provide callable action and check functions.")


def _outcome(step, name, value):
    if type(value) is not bool:
        raise TypeError("A check must return True or False.")
    step["check"] = {"name": name, "pass": value}


def _sync(value):
    if inspect.isawaitable(value):
        if inspect.iscoroutine(value):
            value.close()
        raise TypeError("Use AsyncRecorder for async callbacks.")
    return value


async def _resolve(value):
    return await value if inspect.isawaitable(value) else value


class _Base:
    def __init__(self, page, *, title="Playwright run", screenshots=False, timeout=3000):
        if type(screenshots) is not bool:
            raise TypeError("screenshots must be a boolean.")
        self.page = page
        self.screenshots = screenshots
        self.timeout = timeout
        self._start = monotonic()
        self._busy = False
        self._data = {
            "format": "cua-devtools/v1", "source": "Playwright", "title": _text(title),
            "steps": [], "frames": {},
        }
        self._images = {}

    def _ready(self):
        if self._busy:
            raise RuntimeError("Finish the previous step first.")

    @contextmanager
    def _record(self, action, label, check_name):
        self._ready()
        if action not in _ACTIONS:
            raise ValueError("Choose a supported action, or use 'action'.")
        if len(self._data["steps"]) >= 25000:
            raise ValueError("Too many steps. Start a new trace.")
        view = self.page.viewport_size
        if view and self._data.setdefault("screen", dict(view)) != view:
            raise ValueError("Viewport changed. Start a new trace.")
        item = {"action": action}
        if label is not None:
            item["label"] = _text(label)
        name = _text(check_name)
        self._busy = True
        try:
            yield item, name
        finally:
            if "atMs" in item:
                self._data["steps"].append(item)
            self._busy = False

    @contextmanager
    def _dispatch(self, item):
        start = monotonic()
        item["atMs"] = (start - self._start) * 1000
        item["ok"] = False
        try:
            yield
            item["ok"] = True
        finally:
            item["ms"] = (monotonic() - start) * 1000

    def _image(self, raw):
        if len(raw) > 12 * 1024**2 - 32:
            raise ValueError("Screenshot exceeds the embedded frame limit.")
        data = "data:image/jpeg;base64," + b64encode(raw).decode("ascii")
        if data not in self._images:
            name = "frame" + str(len(self._images) + 1)
            self._images[data] = name
            self._data["frames"][name] = data
        return self._images[data]

    def _shot(self):
        return self.page.screenshot(type="jpeg", quality=88, scale="css", timeout=self.timeout)

    def _locator(self, target):
        return self.page.locator(target) if isinstance(target, str) else target

    def done(self, label="Agent reported done"):
        """Record the caller's completion claim. This adds no verification."""
        self._ready()
        if len(self._data["steps"]) >= 25000:
            raise ValueError("Too many steps. Start a new trace.")
        self._data["steps"].append({
            "action": "done", "label": _text(label), "atMs": (monotonic() - self._start) * 1000,
        })

    def trace(self):
        """Get a detached JSON-compatible snapshot."""
        self._ready()
        return deepcopy(self._data)

    def save(self, path):
        """Create a private trace file. Fail if the destination exists."""
        data = self.trace()
        if not data["steps"]:
            raise ValueError("No steps to save.")
        raw = (json.dumps(data, separators=(",", ":"), allow_nan=False) + "\n").encode()
        if len(raw) > 64 * 1024**2:
            raise ValueError("Trace exceeds 64 MiB. Record a shorter run.")
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "wb") as out:
            out.write(raw)


class Recorder(_Base):
    """Synchronous Playwright recorder. Call one action at a time."""

    def step(self, action, execute, *, label=None, check=None, check_name="State check"):
        """Run a zero-argument action once. Optionally check an observable state."""
        _callbacks(execute, check)
        return self._run(action, lambda _: execute(), label, check, check_name)

    def _run(self, action, execute, label, check, check_name):
        with self._record(action, label, check_name) as (item, name):
            if self.screenshots:
                item["before"] = self._image(self._shot())
            try:
                with self._dispatch(item):
                    result = _sync(execute(item))
                if check is not None:
                    item["checkError"] = True
                    _outcome(item, name, _sync(check()))
                    del item["checkError"]
                return result
            finally:
                if self.screenshots:
                    try:
                        item["after"] = self._image(self._shot())
                    except Exception:
                        pass  # A missing frame must not hide the action or test error.

    def click(self, target, *, at=None, label=None, check=None, check_name="State check"):
        """Click a supplied CSS point or the center of a visible selector or locator."""
        point = _point(at)

        def execute(item):
            loc = self._locator(target)
            _position(item, loc.bounding_box(timeout=self.timeout), point)
            handle = loc.evaluate_handle(_LISTEN, timeout=self.timeout)
            try:
                self.page.mouse.click(*item["point"])
            finally:
                try:
                    event = handle.evaluate("read => read?.()")
                    if event:
                        item.update(event)
                except Exception:
                    pass  # Navigation may have destroyed the original document.
                finally:
                    try:
                        handle.dispose()
                    except Exception:
                        pass

        _callbacks(execute, check)
        return self._run("click", execute, label, check, check_name)


class AsyncRecorder(_Base):
    """Asynchronous Playwright recorder. Await each step before the next one."""

    async def step(self, action, execute, *, label=None, check=None, check_name="State check"):
        """Run a zero-argument action once. Both callbacks can be awaitable."""
        _callbacks(execute, check)
        return await self._run(action, lambda _: execute(), label, check, check_name)

    async def _run(self, action, execute, label, check, check_name):
        with self._record(action, label, check_name) as (item, name):
            if self.screenshots:
                item["before"] = self._image(await self._shot())
            try:
                with self._dispatch(item):
                    result = await _resolve(execute(item))
                if check is not None:
                    item["checkError"] = True
                    _outcome(item, name, await _resolve(check()))
                    del item["checkError"]
                return result
            finally:
                if self.screenshots:
                    try:
                        item["after"] = self._image(await self._shot())
                    except Exception:
                        pass  # Preserve the original error.

    async def click(self, target, *, at=None, label=None, check=None, check_name="State check"):
        """Click a supplied CSS point or the center of a visible selector or locator."""
        point = _point(at)

        async def execute(item):
            loc = self._locator(target)
            _position(item, await loc.bounding_box(timeout=self.timeout), point)
            handle = await loc.evaluate_handle(_LISTEN, timeout=self.timeout)
            try:
                await self.page.mouse.click(*item["point"])
            finally:
                try:
                    event = await handle.evaluate("read => read?.()")
                    if event:
                        item.update(event)
                except Exception:
                    pass
                finally:
                    try:
                        await handle.dispose()
                    except Exception:
                        pass

        _callbacks(execute, check)
        return await self._run("click", execute, label, check, check_name)
