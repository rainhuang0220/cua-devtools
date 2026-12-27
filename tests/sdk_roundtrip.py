# /// script
# requires-python = ">=3.10"
# dependencies = ["openai==3.76.1", "anthropic==2.25.0", "pydantic==2.14.4"]
# ///
"""Optional protocol compatibility check. No API calls or credentials."""

import json
import subprocess
from pathlib import Path

from anthropic.types import ToolResultBlockParam, ToolUseBlock
from openai.types.responses import (
    ResponseComputerToolCall,
    ResponseComputerToolCallOutputItem,
)
from pydantic import TypeAdapter

ROOT = Path(__file__).resolve().parents[1]


def responses():
    items = []
    for line in (ROOT / "examples/responses.jsonl").read_text().splitlines():
        row = json.loads(line)
        for key, blocks in row.items():
            model = (
                ResponseComputerToolCall
                if key == "output"
                else ResponseComputerToolCallOutputItem
            )
            for block in blocks:
                items.append(model.model_validate(block).model_dump(mode="json"))
    return items


def messages():
    rows = json.loads((ROOT / "examples/messages.json").read_text())["messages"]
    result = TypeAdapter(ToolResultBlockParam)
    for row in rows:
        for i, block in enumerate(row["content"]):
            if block["type"] == "tool_use":
                value = ToolUseBlock.model_validate(block).model_dump(mode="json")
            else:
                value = result.dump_python(result.validate_python(block), mode="json")
            row["content"][i] = value
    return rows


def check(records, expected_codes, status):
    proc = subprocess.run(
        ["node", "bin/cua-devtools.js", "check", "-", "--json"],
        text=True, input=json.dumps(records), cwd=ROOT, capture_output=True, timeout=15,
    )
    assert proc.returncode == status, proc.stderr
    (report,) = json.loads(proc.stdout)
    assert report["counts"]["verified"] == 0
    assert [step["codes"] for step in report["steps"]] == expected_codes
    print(report["counts"])


if __name__ == "__main__":
    check(responses(), [["unchecked"]] * 3 + [["repeat"]], 0)
    check(messages(), [["unchecked"], ["rejected"]], 1)
