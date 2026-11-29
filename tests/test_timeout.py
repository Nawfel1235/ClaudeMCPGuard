from __future__ import annotations

import asyncio
from typing import Any

import pytest


@pytest.mark.asyncio
async def test_tool_timeout_raises_timeout_error(make_guard: Any, context: Any) -> None:
    guard = make_guard(max_attempts=1, timeout_seconds=0.01)

    async def slow(_: Any) -> str:
        await asyncio.sleep(0.1)
        return "late"

    with pytest.raises(TimeoutError):
        await guard.on_call_tool(context, slow)


@pytest.mark.asyncio
async def test_per_tool_timeout_overrides_default(make_guard: Any, context: Any) -> None:
    guard = make_guard(max_attempts=1, timeout_seconds=1, tool_timeouts={"sample_tool": 0.01})

    async def slow(_: Any) -> None:
        await asyncio.sleep(0.1)

    with pytest.raises(TimeoutError):
        await guard.on_call_tool(context, slow)


@pytest.mark.asyncio
async def test_timeout_can_be_disabled_for_one_tool(make_guard: Any, context: Any) -> None:
    guard = make_guard(max_attempts=1, timeout_seconds=0.01, tool_timeouts={"sample_tool": None})

    async def slow(_: Any) -> str:
        await asyncio.sleep(0.02)
        return "finished"

    assert await guard.on_call_tool(context, slow) == "finished"
