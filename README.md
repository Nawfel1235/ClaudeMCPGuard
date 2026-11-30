# ClaudeMCPGuard

Node.js/TypeScript resilience wrapper for MCP tool handlers. Adds bounded retries, exponential backoff, per-tool timeouts, JSON call logs, and an optional per-tool circuit breaker.

## Install

```bash
npm install claudemcpguard
```

## Quick start

Wrap the handler you register with your MCP server. The library is transport- and SDK-agnostic, so it works with MCP servers that register ordinary async tool handlers.

```ts
import { createMCPGuard } from "claudemcpguard";

const guard = createMCPGuard({
  maxAttempts: 3,
  initialDelayMs: 250,
  backoffMultiplier: 2,
  timeoutMs: 30_000,
  breakerFailureThreshold: 5,
  breakerRecoveryMs: 30_000,
});

const guardedLookup = guard.wrapToolHandler(
  async (args: { userId: string }) => lookupUser(args.userId),
  "lookup_user",
);

// Register guardedLookup as the handler for the lookup_user MCP tool.
```

## Configuration

| Option | Default | Description |
| --- | ---: | --- |
| `maxAttempts` | `3` | Total attempts, including the first call. |
| `initialDelayMs` | `250` | Initial retry delay in milliseconds. |
| `backoffMultiplier` | `2` | Exponential backoff multiplier. |
| `timeoutMs` | `30000` | Default timeout; `null` disables it. |
| `toolTimeouts` | `{}` | Per-tool timeout overrides; `null` disables a tool timeout. |
| `breakerFailureThreshold` | disabled | Consecutive failed tool calls before opening the circuit. |
| `breakerRecoveryMs` | `30000` | Time before a half-open recovery probe is allowed. |
| `logger` | JSON to stdout | Callback receiving sanitized structured records. |

A timeout aborts the signal supplied in the handler context. Handlers should observe that signal to stop underlying work; JavaScript cannot forcibly terminate an uncooperative promise.

**Important:** retries may repeat side effects. Enable them only for idempotent tools or operations protected by idempotency keys. Only thrown errors are retried; returned MCP error objects are treated as successful handler results.

## API

- `createMCPGuard(options)` / `new MCPGuard(options)`
- `guard.wrapToolHandler(handler, toolName)`
- `CircuitBreaker`
- `CircuitBreakerOpenError`

## Development

```bash
npm install
npm test
npm pack --dry-run
```

Node.js 20+ · TypeScript · MIT
