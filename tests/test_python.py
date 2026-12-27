"""Exercise both Playwright APIs in a disposable local page."""

import json
import os
import stat
import subprocess
import tempfile
import unittest
from pathlib import Path

from playwright.async_api import async_playwright
from playwright.sync_api import expect, sync_playwright

from cua_devtools import AsyncRecorder, Recorder

ROOT = Path(__file__).resolve().parents[1]
BROWSER = os.environ.get("CUA_BROWSER")
PAGE = """
<style>button{position:absolute;top:180px;width:100px;height:40px}</style>
<button data-cua-label="Draft" style="left:50px">Draft</button>
<button id="send" style="left:162px" onclick="this.disabled=true">Send</button>
<input id="email">
"""
SECRET = "local-only@example.invalid"


def report(trace):
    result = subprocess.run(
        ["node", "bin/cua-devtools.js", "check", "-", "--json"],
        input=json.dumps(trace), text=True, capture_output=True, cwd=ROOT, timeout=10,
    )
    assert result.returncode == 1, result.stderr
    return json.loads(result.stdout)[0]


class SyncRecording(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(channel=BROWSER)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()

    def setUp(self):
        page = self.page = self.browser.new_page(viewport={"width": 720, "height": 400})
        page.set_content(PAGE)
        self.addCleanup(page.close)

    def test_native_trace_zip(self):
        with tempfile.TemporaryDirectory() as root:
            archive = Path(root) / "trace.zip"
            tracing = self.page.context.tracing
            tracing.start(screenshots=True, snapshots=True)
            self.page.fill("#email", SECRET)
            self.page.mouse.click(100, 200)
            with self.assertRaises(AssertionError):
                expect(self.page.locator("#send")).to_be_disabled(timeout=180)
            tracing.stop(path=archive)
            result = subprocess.run(
                ["node", "bin/cua-devtools.js", "check", str(archive), "--json"],
                text=True, capture_output=True, cwd=ROOT, timeout=10,
            )
            self.assertEqual(result.returncode, 1, result.stderr)
            self.assertNotIn(SECRET, result.stdout + result.stderr)
            data = json.loads(result.stdout)[0]
            self.assertEqual(data["counts"]["failed"], 1)
            self.assertEqual(data["counts"]["verified"], 0)
            self.assertEqual(data["steps"][1]["status"], "unverified")
            self.assertNotIn("fromCenterPx", data["steps"][1])

    def test_wrong_button_retry_and_private_output(self):
        r = Recorder(self.page)

        def sent():
            return self.page.is_disabled("#send")

        r.click("#send", at=(100, 200), label="Send", check=sent)
        r.click(self.page.locator("#send"), check=sent)
        r.done()
        first, second, _ = r.trace()["steps"]
        self.assertEqual(first["hit"], "Draft")
        self.assertEqual(first["landed"], [100, 200])
        self.assertFalse(first["onTarget"])
        self.assertTrue(first["ok"])
        self.assertFalse(first["check"]["pass"])
        self.assertTrue(second["check"]["pass"])
        self.assertTrue(second["onTarget"])
        self.assertEqual(r.trace()["frames"], {})
        data = report(r.trace())
        self.assertEqual(data["counts"]["verified"], 1)
        self.assertEqual(data["steps"][0]["fromCenterPx"], 112)
        first.clear()
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / "local.json"
            r.save(path)
            self.assertEqual(json.loads(path.read_text()), r.trace())
            with self.assertRaises(FileExistsError):
                r.save(path)
            if os.name == "posix":
                self.assertEqual(stat.S_IMODE(path.stat().st_mode), 0o600)

    def test_empty_input_and_callback_errors(self):
        r = Recorder(self.page)
        r.step("type", lambda: self.page.keyboard.type(SECRET),
               check=lambda: self.page.input_value("#email") == SECRET)
        self.assertFalse(r.trace()["steps"][0]["check"]["pass"])

        def fail():
            raise RuntimeError(SECRET)

        with self.assertRaises(RuntimeError):
            r.step("type", fail)
        with self.assertRaises(RuntimeError):
            r.step("verify", lambda: True, check=fail)
        with self.assertRaises(TypeError):
            r.step("verify", lambda: True, check=lambda: "yes")
        self.assertNotIn(SECRET, json.dumps(r.trace()))
        self.assertEqual(report(r.trace())["counts"]["failed"], 4)
        self.page.set_viewport_size({"width": 650, "height": 300})
        with self.assertRaisesRegex(ValueError, "Viewport"):
            r.click("#send")
        self.assertFalse(self.page.is_disabled("#send"))

    def test_invalid_configuration_precedes_action(self):
        r = Recorder(self.page)
        with self.assertRaises(TypeError):
            r.click("#send", check="yes")
        with self.assertRaises(ValueError):
            r.click("#send", at=(9, float("nan")))
        with self.assertRaises(ValueError):
            r.step("custom-verb", lambda: self.page.click("#send"))
        self.assertFalse(self.page.is_disabled("#send"))


class AsyncRecording(unittest.IsolatedAsyncioTestCase):
    async def test_async_with_optional_frames_and_explicit_field_check(self):
        async with async_playwright() as pw:
            browser = await pw.chromium.launch(channel=BROWSER)
            try:
                page = await browser.new_page(viewport={"width": 720, "height": 400})
                await page.set_content(PAGE)
                r = AsyncRecorder(page, screenshots=True)
                await r.click("#send", at=[100, 200], check=lambda: page.is_disabled("#send"))
                await r.click(page.locator("#send"), check=lambda: page.is_disabled("#send"))

                async def matches():
                    return await page.input_value("#email") == SECRET

                await r.step("type", lambda: page.fill("#email", SECRET), check=matches)
                trace = r.trace()
                self.assertNotIn(SECRET, json.dumps(trace))
                self.assertGreaterEqual(len(trace["frames"]), 2)
                self.assertTrue(trace["steps"][2]["check"]["pass"])
                self.assertEqual(report(trace)["counts"]["verified"], 2)
            finally:
                await browser.close()


if __name__ == "__main__":
    unittest.main()
