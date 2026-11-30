---
name: mcp-guard
description: Add and configure mcp-guard resilience middleware in Python projects that use FastMCP. Use when retries, tool timeouts, JSON call logs, or circuit-breaker protection are needed.
---

# mcp-guard

## When to use

Use for Python MCP servers built with FastMCP that need resilience around tool execution: transient-error retries, per-tool timeouts, structured logging, or circuit breaking. Do not apply to non-FastMCP servers unless the user requests an adaptation.

## Instructions

1. Inspect the project entry point, dependency manager, Python version, FastMCP version and existing middleware. Do not overwrite existing configuration.
2. Install the published distribution into the active environment with: `python -m pip install ClaudeMCPGuard`. For a local checkout, use `python -m pip install -e .`.
3. Import MCPGuard and MCPGuardConfig from `mcp_guard`. Register the middleware before the server starts using `server.add_middleware(MCPGuard(...))`.
4. Configure a small retry budget (usually 2–4 attempts), a realistic initial delay, and an exponential multiplier.
5. Set `timeout_seconds` to a safe default. Use `tool_timeouts` for slow tools or `None` to disable a timeout for a specific tool.
6. Leave `breaker_failure_threshold` as `None` to disable the breaker. Otherwise choose a threshold and recovery timeout suitable for the tool.
7. Review retry safety: retries can repeat side effects. Enable them only for idempotent tools or operations protected by idempotency keys. A timeout does not guarantee a remote side effect was cancelled.
8. Run the existing test suite and add tests for transient failure, exhausted retries, timeout behavior, JSON log fields, breaker isolation and recovery.
9. Verify logs do not contain credentials, raw arguments or sensitive tool output.
10. Document the selected settings and why retries are safe for any non-read-only operation.

## Example

~~~python
from fastmcp import FastMCP
from mcp_guard import MCPGuard, MCPGuardConfig

server = FastMCP("my-server")
server.add_middleware(
    MCPGuard(
        MCPGuardConfig(
            max_attempts=3,
            initial_delay=0.25,
            timeout_seconds=15,
            tool_timeouts={"generate_report": 90},
            breaker_failure_threshold=5,
            breaker_recovery_timeout=45,
        )
    )
)
~~~

## Expected result

All tool calls passing through this middleware receive bounded retry and timeout handling. One JSON record is emitted per call. When enabled, the circuit breaker temporarily blocks repeated failures for one tool without blocking other tools.
