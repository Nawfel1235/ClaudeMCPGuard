from __future__ import annotations

import json
import logging
from typing import Any

import pytest

from mcp_guard import JsonCallLogger


@pytest.mark.asyncio
async def test_successful_call_emits_structured_json(make_guard: Any, context: Any, caplog: Any) -> None:
    with caplog.at_level(logging.INFO, logger="mcp_guard"):
        guard = make_guard(max_attempts=1)

        async def handler(_: Any) -> str:
            return "private result"

        await guard.on_call_tool(context, handler)
    payload = json.loads(caplog.records[-1].message)
    assert payload["tool_name"] == "sample_tool"
    assert payload["success"] is True
    assert payload["attempts"] == 1
    assert "timestamp" in payload and "duration_seconds" in payload
    assert "private result" not in caplog.records[-1].message


@pytest.mark.asyncio
async def test_failed_call_logs_error(make_guard: Any, context: Any, caplog: Any) -> None:
    with caplog.at_level(logging.INFO, logger="mcp_guard"):
        guard = make_guard(max_attempts=1)

        async def handler(_: Any) -> None:
            raise ValueError("bad input")

        with pytest.raises(ValueError):
            await guard.on_call_tool(context, handler)
    payload = json.loads(caplog.records[-1].message)
    assert payload["success"] is False
    assert "bad input" in payload["error"]


def test_json_logger_accepts_custom_logger() -> None:
    custom = logging.getLogger("custom.guard")
    assert JsonCallLogger(custom).logger is custom
