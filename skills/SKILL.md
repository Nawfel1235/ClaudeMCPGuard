---
name: mcp-guard
description: Add Node.js MCP tool resilience with bounded retries, timeouts, JSON logs, and circuit breaking.
---

# ClaudeMCPGuard

Use this package in Node.js/TypeScript MCP servers that register async tool handlers.

## Integration

1. Install with `npm install claudemcpguard`.
2. Import `createMCPGuard` from `claudemcpguard`.
3. Wrap each handler with `guard.wrapToolHandler(handler, toolName)` before registering it with the MCP server.
4. Configure a small retry budget (usually 2–4 attempts), a realistic initial delay, and exponential backoff.
5. Set `timeoutMs`; use `toolTimeouts` for overrides and `null` to disable a tool timeout.
6. Enable the circuit breaker only when its threshold and recovery interval are appropriate.

## Safety

Retries can repeat side effects. Enable them only for idempotent tools or operations protected by idempotency keys. A timeout aborts the supplied signal but cannot force-stop an uncooperative handler. Keep credentials, arguments, and tool results out of logs.

## Verification

Run `npm test`. Cover transient failures, exhausted retries, timeout behavior, log fields, breaker isolation, and recovery.
