"""Per-tool circuit breaker."""

from __future__ import annotations

import threading
import time
from dataclasses import dataclass


class CircuitBreakerOpenError(RuntimeError):
    """Raised when a tool is blocked by its open circuit."""

    def __init__(self, tool_name: str, retry_after: float) -> None:
        self.tool_name = tool_name
        self.retry_after = max(0.0, retry_after)
        super().__init__(f"Circuit breaker open for '{tool_name}' (retry in {self.retry_after:.2f}s)")


@dataclass(slots=True)
class _CircuitState:
    failures: int = 0
    opened_until: float = 0.0


class CircuitBreaker:
    """Track consecutive failures independently for each tool."""

    def __init__(self, failure_threshold: int = 5, recovery_timeout: float = 30.0) -> None:
        if failure_threshold < 1:
            raise ValueError("failure_threshold must be at least 1")
        if recovery_timeout <= 0:
            raise ValueError("recovery_timeout must be greater than 0")
        self.failure_threshold = failure_threshold
        self.recovery_timeout = recovery_timeout
        self._states: dict[str, _CircuitState] = {}
        self._lock = threading.Lock()

    def before_call(self, tool_name: str) -> None:
        """Reject calls while the circuit is open; allow a half-open probe after recovery."""
        now = time.monotonic()
        with self._lock:
            state = self._states.get(tool_name)
            if state is None or state.opened_until == 0:
                return
            if now < state.opened_until:
                raise CircuitBreakerOpenError(tool_name, state.opened_until - now)
            state.failures = 0
            state.opened_until = 0.0

    def record_success(self, tool_name: str) -> None:
        """Reset a tool's consecutive failure count."""
        with self._lock:
            self._states[tool_name] = _CircuitState()

    def record_failure(self, tool_name: str) -> None:
        """Record one failed call and open the circuit at the configured threshold."""
        with self._lock:
            state = self._states.setdefault(tool_name, _CircuitState())
            state.failures += 1
            if state.failures >= self.failure_threshold:
                state.opened_until = time.monotonic() + self.recovery_timeout

    def failure_count(self, tool_name: str) -> int:
        """Return the consecutive failure count for a tool."""
        with self._lock:
            state = self._states.get(tool_name)
            return state.failures if state is not None else 0

    def is_open(self, tool_name: str) -> bool:
        """Return whether a tool is currently blocked."""
        with self._lock:
            state = self._states.get(tool_name)
            return state is not None and state.opened_until > time.monotonic()
