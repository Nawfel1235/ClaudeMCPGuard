from __future__ import annotations

from typing import Any

import pytest

from mcp_guard import MCPGuardConfig


@pytest.mark.asyncio
async def test_retry_succeeds_after_transient_failure(make_guard: Any, context: Any) -> None:
    guard = make_guard(max_attempts=3)
    calls = 0

    async def handler(_: Any) -> str:
        nonlocal calls
        calls += 1
        if calls < 3:
            raise ValueError("temporary")
        return "ok"

    assert await guard.on_call_tool(context, handler) == "ok"
    assert calls == 3


@pytest.mark.asyncio
async def test_retry_exhausted_reraises_last_error(make_guard: Any, context: Any) -> None:
    guard = make_guard(max_attempts=3)

    async def handler(_: Any) -> None:
        raise RuntimeError("still broken")

    with pytest.raises(RuntimeError, match="still broken"):
        await guard.on_call_tool(context, handler)


@pytest.mark.asyncio
async def test_retry_attempt_count_is_bounded(make_guard: Any, context: Any) -> None:
    guard = make_guard(max_attempts=4)
    calls = 0

    async def handler(_: Any) -> None:
        nonlocal calls
        calls += 1
        raise OSError("offline")

    with pytest.raises(OSError):
        await guard.on_call_tool(context, handler)
    assert calls == 4


def test_invalid_retry_configuration_is_rejected() -> None:
    with pytest.raises(ValueError):
        MCPGuardConfig(max_attempts=0)
