"""Build a tiny synthetic archive of Playwright v10 events for the importer demo."""
from pathlib import Path
import json
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED, ZIP_STORED


def before(call, when, owner, method, **params):
    return {"type": "before", "callId": str(call), "startTime": when,
            "class": owner, "method": method, "params": params}


def after(call, when, failed=False):
    end = {"type": "after", "callId": str(call), "endTime": when}
    if failed:
        end["error"] = {"name": "ExpectError", "message": "Synthetic check failed"}
    return end


runner = [
    {"type": "context-options", "version": 10, "origin": "testRunner"},
    before(1, 1, "Test", "pw:api"), after(1, 36),
    before(2, 40, "Test", "expect"), after(2, 61),
    before(3, 64, "Test", "pw:api"), after(3, 146),
    before(4, 152, "Test", "expect"), after(4, 198),
    before(5, 200, "Test", "expect"), after(5, 504, True),
    {"type": "error", "message": "Synthetic example"},
]
library = [
    {"type": "context-options", "version": 10, "origin": "library"},
    before(1, 2, "Frame", "fill", selector="#test", value="example"),
    {"type": "input", "callId": "1"}, after(1, 35),
    before(2, 41, "Frame", "expect", expression="to.have.value"), after(2, 59),
    before(3, 65, "Page", "mouseClick", x=856, y=555),
    {"type": "input", "callId": "3", "point": {"x": 856, "y": 555}}, after(3, 145),
    before(4, 153, "Frame", "expect", expression="to.be.visible"), after(4, 197),
    before(5, 201, "Frame", "expect", expression="to.have.text"), after(5, 503, True),
]

if __name__ == "__main__":
    path = Path(__file__).resolve().parents[1] / "examples" / "playwright.zip"
    with ZipFile(path, "w") as z:
        for name, rows, method in [("test.trace", runner, ZIP_STORED), ("1-trace.trace", library, ZIP_DEFLATED)]:
            text = "".join(json.dumps(row, separators=(",", ":")) + "\n" for row in rows)
            info = ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
            info.create_system = 3
            z.writestr(info, text, compress_type=method)
