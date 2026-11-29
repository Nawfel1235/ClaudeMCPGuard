"""FastMCP middleware for retries, timeouts, logs and circuit breaking."""

from __future__ import annotations

import asyncio
import time
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, TypeVar

from fastmcp.server.middleware import Middleware, MiddlewareContext

from mcp_guard.breaker import CircuitBreaker, CircuitBreakerOpenError
from mcp_guard.logging import JsonCallLogger

T = TypeVar("T")
CallNext = Callable[[MiddlewareContext[Any]], Awaitable[T]]


@dataclass(slots=True)
class MCPGuardConfig:
    """Configuration for MCPGuard. Per-tool timeout values override the default."""

    max_attempts: int = 3
    initial_delay: float = 0.25
    backoff_multiplier: float = 2.0
    timeout_seconds: float | None = 30.0
    tool_timeouts: Mapping[str, float | None] = field(default_factory=dict)
    breaker_failure_threshold: int | None = None
    breaker_recovery_timeout: float = 30.0

    def __post_init__(self) -> None:
        if self.max_attempts < 1:
            raise ValueError("max_attempts must be at least 1")
        if self.initial_delay < 0:
            raise ValueError("initial_delay cannot be negative")
        if self.backoff_multiplier < 1:
            raise ValueError("backoff_multiplier must be at least 1")
        if self.timeout_seconds is not None and self.timeout_seconds <= 0:
            raise ValueError("timeout_seconds must be greater than 0 or None")
        for name, timeout in self.tool_timeouts.items():
            if not name or (timeout is not None and timeout <= 0):
                raise ValueError("tool timeout keys must be non-empty and values positive or None")
        if self.breaker_failure_threshold is not None and self.breaker_failure_threshold < 1:
            raise ValueError("breaker_failure_threshold must be at least 1")
        if self.breaker_recovery_timeout <= 0:
            raise ValueError("breaker_recovery_timeout must be greater than 0")


class MCPGuard(Middleware):
    """Add resilience to FastMCP tool calls.

    Register with server.add_middleware(MCPGuard()). Only exceptions from the
    downstream call are retried; use retries only for idempotent operations.
    """

    def __init__(
        self,
        config: MCPGuardConfig | None = None,
        *,
        logger: JsonCallLogger | None = None,
        circuit_breaker: CircuitBreaker | None = None,
    ) -> None:
        super().__init__()
        self.config = config or MCPGuardConfig()
        self.call_logger = logger or JsonCallLogger()
        self.circuit_breaker = circuit_breaker
        if self.circuit_breaker is None and self.config.breaker_failure_threshold is not None:
            self.circuit_breaker = CircuitBreaker(
                self.config.breaker_failure_threshold,
                self.config.breaker_recovery_timeout,
            )

    def _timeout_for(self, tool_name: str) -> float | None:
        return self.config.tool_timeouts.get(tool_name, self.config.timeout_seconds)

    async def _invoke(self, context: MiddlewareContext[Any], call_next: CallNext[Any]) -> Any:
        timeout = self._timeout_for(str(context.message.name))
        operation = call_next(context)
        if timeout is None:
            return await operation
        return await asyncio.wait_for(operation, timeout=timeout)

    async def on_call_tool(
        self,
        context: MiddlewareContext[Any],
        call_next: CallNext[Any],
    ) -> Any:
        """Execute a tool with bounded retries and emit one final JSON record."""
        tool_name = str(context.message.name)
        timestamp = datetime.now(timezone.utc)
        started = time.perf_counter()
        attempts = 0
        last_error: Exception | None = None
        try:
            if self.circuit_breaker is not None:
                self.circuit_breaker.before_call(tool_name)
            for attempt in range(self.config.max_attempts):
                attempts = attempt + 1
                try:
                    result = await self._invoke(context, call_next)
                except asyncio.CancelledError:
                    raise
                except Exception as exc:  # noqa: BLE001 - retry the tool's raised failures
                    last_error = exc
                    if attempts < self.config.max_attempts:
                        delay = self.config.initial_delay * (
                            self.config.backoff_multiplier ** (attempts - 1)
                        )
                        if delay:
                            await asyncio.sleep(delay)
                else:
                    if self.circuit_breaker is not None:
                        self.circuit_breaker.record_success(tool_name)
                    self.call_logger.log_call(
                        tool_name=tool_name,
                        timestamp=timestamp,
                        duration_seconds=time.perf_counter() - started,
                        success=True,
                        attempts=attempts,
                    )
                    return result
            if last_error is None:
                raise RuntimeError("Tool call failed without an exception")
            if self.circuit_breaker is not None:
                self.circuit_breaker.record_failure(tool_name)
            self.call_logger.log_call(
                tool_name=tool_name,
                timestamp=timestamp,
                duration_seconds=time.perf_counter() - started,
                success=False,
                error=f"{type(last_error).__name__}: {last_error}",
                attempts=attempts,
            )
            raise last_error
        except CircuitBreakerOpenError as exc:
            self.call_logger.log_call(
                tool_name=tool_name,
                timestamp=timestamp,
                duration_seconds=time.perf_counter() - started,
                success=False,
                error=f"{type(exc).__name__}: {exc}",
                attempts=0,
            )
            raise
        except asyncio.CancelledError:
            raise
