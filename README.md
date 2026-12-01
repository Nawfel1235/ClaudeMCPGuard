# ClaudeMCPGuard

Resilience controls for MCP integrations: a reusable TypeScript middleware and a standalone MCP server.
[![MCP Guard MCP server – quality and maintenance score on Glama](https://glama.ai/mcp/servers/Nawfel1235/ClaudeMCPGuard/badges/card.svg)](https://glama.ai/mcp/servers/Nawfel1235/ClaudeMCPGuard)

## Standalone MCP server

The server exposes three working tools:

- `guard_http_request`: makes an HTTP request through bounded retries, a timeout and a per-tool circuit breaker.
- `guard_status`: reports request counts and the active resilience configuration.
- `guard_reset`: clears runtime counters and circuit-breaker state.

The HTTP tool only connects to HTTPS hosts explicitly listed in `MCP_GUARD_ALLOWED_HOSTS`. This is intentional: it prevents the server from becoming an unrestricted network proxy.

### Run

```bash
npm install
npm run build
npm start
```

For a hosted MCP runtime, use:

- Build command: `npm install && npm run build`
- Start command: `node dist/server.js`
- Transport: STDIO

### Environment

| Variable | Default | Description |
| --- | --- | --- |
| `MCP_GUARD_ALLOWED_HOSTS` | required | Comma-separated HTTPS hostnames allowed by `guard_http_request`. |
| `MCP_GUARD_MAX_ATTEMPTS` | `3` | Total attempts for retry-safe HTTP methods. |
| `MCP_GUARD_TIMEOUT_MS` | `30000` | Per-request timeout. |
| `MCP_GUARD_BREAKER_THRESHOLD` | `5` | Consecutive failed calls before the circuit opens. |
| `MCP_GUARD_BREAKER_RECOVERY_MS` | `30000` | Circuit recovery interval. |

Only GET, HEAD and OPTIONS requests are retried automatically. Other methods run once to avoid repeating non-idempotent side effects.

## Middleware

Use the library inside an existing MCP server to protect its own tool handlers:

```ts
import { createMCPGuard } from "claudemcpguard";

const guard = createMCPGuard({
  maxAttempts: 3,
  initialDelayMs: 250,
  timeoutMs: 30_000,
  breakerFailureThreshold: 5,
});

const guardedLookup = guard.wrapToolHandler(
  async (args: { userId: string }, context) => lookupUser(args.userId, context?.signal),
  "lookup_user",
);

// Register guardedLookup as the handler for lookup_user in your MCP server.
```

The middleware remains transport- and SDK-agnostic. It does not automatically intercept tools belonging to other MCP servers; wrap the handlers in the server where those tools are registered.

## Safety and behavior

- Retries apply to thrown errors, not returned error-shaped values.
- A timeout aborts the supplied handler signal. Handlers must observe that signal; JavaScript cannot forcibly stop an uncooperative promise.
- Retrying can repeat side effects. The standalone server therefore retries only GET, HEAD and OPTIONS.
- The standalone server is a small allowlisted HTTP utility, not a transparent MCP proxy.

## API

- `createMCPGuard(options)` / `new MCPGuard(options)`
- `guard.wrapToolHandler(handler, toolName)`
- `CircuitBreaker`
- `CircuitBreakerOpenError`

## Development

```bash
npm test
npm pack --dry-run
```

Node.js 20+ · TypeScript · MIT
