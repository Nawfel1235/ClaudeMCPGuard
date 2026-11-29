from __future__ import annotations

import asyncio
from typing import Any

import pytest

from mcp_guard import CircuitBreaker, CircuitBreakerOpenError, MCPGuard


def test_breaker_opens_after_consecutive_failures() -> None:
    breaker = CircuitBreaker(failure_threshold=2, recovery_timeout=1)
    breaker.record_failure("alpha")
    assert not breaker.is_open("alpha")
    breaker.record_failure("alpha")
    assert breaker.is_open("alpha")
    with pytest.raises(CircuitBreakerOpenError):
        breaker.before_call("alpha")


def test_breaker_is_isolated_per_tool() -> None:
    breaker = CircuitBreaker(failure_threshold=1, recovery_timeout=1)
    breaker.record_failure("alpha")
    assert breaker.is_open("alpha")
    assert not breaker.is_open("beta")


def test_success_resets_failure_counter() -> None:
    breaker = CircuitBreaker(failure_threshold=2, recovery_timeout=1)
    breaker.record_failure("alpha")
    breaker.record_success("alpha")
    assert breaker.failure_count("alpha") == 0


@pytest.mark.asyncio
async def test_guard_records_failure_and_blocks_next_call(make_guard: Any, context: Any) -> None:
    breaker = CircuitBreaker(failure_threshold=1, recovery_timeout=10)
    guard = MCPGuard(make_guard().config, circuit_breaker=breaker)

    async def broken(_: Any) -> None:
        raise RuntimeError("down")

    with pytest.raises(RuntimeError):
        await guard.on_call_tool(context, broken)
    with pytest.raises(CircuitBreakerOpenError):
        await guard.on_call_tool(context, broken)


@pytest.mark.asyncio
async def test_breaker_recovers_after_timeout() -> None:
    breaker = CircuitBreaker(failure_threshold=1, recovery_timeout=0.01)
    breaker.record_failure("alpha")
    await asyncio.sleep(0.02)
    breaker.before_call("alpha")
    assert not breaker.is_open("alpha")
