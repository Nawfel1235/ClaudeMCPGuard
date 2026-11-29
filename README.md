# mcp-guard

Resilience middleware for FastMCP: exponential-backoff retries, per-tool timeouts, structured JSON logs and an optional per-tool circuit breaker.

## Features

- Bounded retries with configurable exponential backoff.
- Default timeout plus per-tool overrides (including None to disable).
- One JSON record per call: tool name, UTC timestamp, duration, success, attempts and error.
- Optional circuit breaker with independent consecutive-failure state for each tool.
- Python 3.10+ and typed public interfaces.

## Installation

~~~bash
pip install mcp-guard
~~~

Development install:

~~~bash
git clone https://github.com/Nawfel1235/mcp-guard.git
cd mcp-guard
python -m pip install -e ".[dev]"
pytest
~~~

## Basic usage

~~~python
from fastmcp import FastMCP
from mcp_guard import MCPGuard

mcp = FastMCP("example")
mcp.add_middleware(MCPGuard())

@mcp.tool
async def lookup_user(user_id: str) -> dict[str, str]:
    return {"user_id": user_id, "status": "active"}

if __name__ == "__main__":
    mcp.run()
~~~

## Configuration

~~~python
from fastmcp import FastMCP
from mcp_guard import MCPGuard, MCPGuardConfig

mcp = FastMCP("production-tools")
mcp.add_middleware(
    MCPGuard(
        MCPGuardConfig(
            max_attempts=4,
            initial_delay=0.2,
            backoff_multiplier=2.0,
            timeout_seconds=20.0,
            tool_timeouts={"slow_report": 60.0, "no_timeout": None},
            breaker_failure_threshold=5,
            breaker_recovery_timeout=30.0,
        )
    )
)
~~~

| Option | Default | Meaning |
|---|---:|---|
| max_attempts | 3 | Total attempts, including the first |
| initial_delay | 0.25 | Initial retry delay in seconds |
| backoff_multiplier | 2.0 | Exponential delay multiplier |
| timeout_seconds | 30.0 | Default timeout; None disables it |
| tool_timeouts | {} | Per-tool timeout overrides |
| breaker_failure_threshold | None | Consecutive failed calls before opening |
| breaker_recovery_timeout | 30.0 | Seconds before the circuit permits a probe |

Retries apply to exceptions raised by the downstream FastMCP pipeline. A timeout counts as a failed attempt. The circuit breaker counts one failed tool call after retries are exhausted. Cancellation is propagated and never retried.

**Important:** retries may repeat side effects. Enable them only for idempotent operations or tools protected by idempotency keys.

## JSON logging

The middleware uses Python's standard logging package and the logger named mcp_guard. Arguments and result payloads are intentionally excluded to reduce accidental data leakage.

Example:

~~~json
{"tool_name":"lookup_user","timestamp":"2026-11-29T20:00:00+00:00","duration_seconds":0.0142,"success":true,"attempts":2}
~~~

Failure records include an error field.

## Claude Code skill

Copy skills/SKILL.md into .claude/skills/mcp-guard/SKILL.md in your project.

## Development

~~~bash
python -m pip install -e ".[dev]"
pytest
ruff check .
mypy
~~~

## Compatibility

Targets FastMCP's public Middleware and MiddlewareContext API; dependency range is fastmcp>=2.14,<4. Consult FastMCP's middleware documentation when upgrading major versions.

## License

MIT. See LICENSE.
