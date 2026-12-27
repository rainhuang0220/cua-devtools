"""Reproduce a failed click and its successful retry in a local, offline fixture."""

import os
from pathlib import Path

from playwright.sync_api import sync_playwright

from cua_devtools import Recorder


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=os.environ.get("CUA_BROWSER"))
        try:
            page = browser.new_page(viewport={"width": 1080, "height": 648})
            page.set_content(Path(__file__).with_name("mail.html").read_text(encoding="utf-8"))
            rec = Recorder(page, screenshots=True, title="Miss and retry")
            rec.click("#compose", label="Compose", check=lambda: page.is_visible("#editor"))
            email = "mira@example.test"
            rec.step("type", lambda: page.fill("#to", email), label="Recipient",
                     check=lambda: page.input_value("#to") == email)
            box = page.locator("#send").bounding_box()
            x = box["x"] + box["width"] / 2
            y = box["y"] + box["height"] / 2

            def sent():
                return page.is_visible("#receipt")

            rec.click("#send", at=(x - 112, y), label="Send", check=sent)
            rec.click("#send", label="Retry Send", check=sent)
            rec.done()
            trace = rec.trace()
            assert trace["steps"][2]["hit"] == "Save draft"
            assert trace["steps"][2]["check"]["pass"] is False
            assert trace["steps"][3]["check"]["pass"] is True
            rec.save("python-mail.trace.json")
            print("Open python-mail.trace.json in CUA DevTools. Step 3 misses, step 4 succeeds.")
        finally:
            browser.close()


if __name__ == "__main__":
    main()
