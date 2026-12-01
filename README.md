# ClaudeMCPGuard

A standalone Model Context Protocol server and embeddable TypeScript middleware for safer HTTP/tool execution. It provides bounded retries, timeouts, circuit breakers, allowlisted HTTPS requests and request-policy inspection.

[![Glama MCP server](https://glama.ai/mcp/servers/Nawfel1235/ClaudeMCPGuard/badges/card.svg)](https://glama.ai/mcp/servers/Nawfel1235/ClaudeMCPGuard)

## MCP server tools

| Tool | Purpose |
|---|---|
| `guard_http_request` | Make an allowlisted HTTPS request with timeout and circuit-breaker protection; retries only safe methods |
| `guard_status` | Read request counters and active protection state |
| `guard_reset` | Reset counters and all breaker state |
| `guard_validate_url` | Check HTTPS, embedded credentials and hostname allowlist without making a request |
| `guard_retry_preview` | Preview whether a method can be retried and how many attempts it receives |
| `guard_policy` | Inspect active host, retry, timeout and breaker policy |
| `guard_breaker_reset` | Clear breaker state while preserving request counters |

## Install and build

Requires Node.js 20+.

```bash
git clone https://github.com/Nawfel1235/ClaudeMCPGuard.git
cd ClaudeMCPGuard
npm install
npm run build
npm test
npm start
```

MCP STDIO command after building: `node /absolute/path/to/ClaudeMCPGuard/dist/server.js`.

## MCP client configuration

```json
{
  "mcpServers": {
    "claude-mcp-guard": {
      "command": "node",
      "args": ["/absolute/path/to/ClaudeMCPGuard/dist/server.js"],
      "env": {
        "MCP_GUARD_ALLOWED_HOSTS": "api.github.com,example.com",
        "MCP_GUARD_MAX_ATTEMPTS": "3",
        "MCP_GUARD_TIMEOUT_MS": "30000",
        "MCP_GUARD_BREAKER_THRESHOLD": "5",
        "MCP_GUARD_BREAKER_RECOVERY_MS": "30000"
      }
    }
  }
}
```

## Configuration

| Variable | Default | Description |
|---|---:|---|
| `MCP_GUARD_ALLOWED_HOSTS` | required | Comma-separated HTTPS hostnames accepted by `guard_http_request` |
| `MCP_GUARD_MAX_ATTEMPTS` | 3 | Total attempts for retry-safe methods |
| `MCP_GUARD_TIMEOUT_MS` | 30000 | Timeout per attempt |
| `MCP_GUARD_BREAKER_THRESHOLD` | 5 | Consecutive failed guarded calls before opening the circuit |
| `MCP_GUARD_BREAKER_RECOVERY_MS` | 30000 | Circuit recovery interval |

Only GET, HEAD and OPTIONS are retried. POST, PUT, PATCH and DELETE run once to avoid replaying side effects. Redirects are not followed automatically. The server requires HTTPS and an exact allowlisted hostname; it is not an unrestricted network proxy.

## Middleware API

Embed protections in your own MCP server:

```ts
import { createMCPGuard } from "claudemcpguard";

const guard = createMCPGuard({
  maxAttempts: 3,
  initialDelayMs: 250,
  timeoutMs: 30_000,
  breakerFailureThreshold: 5
});

const guardedLookup = guard.wrapToolHandler(
  async (args: { userId: string }, context) => lookupUser(args.userId, context?.signal),
  "lookup_user"
);

// Register guardedLookup in your own MCP server.
```

The middleware does not intercept unrelated MCP servers automatically. A timeout aborts the supplied signal; handlers must observe it because JavaScript cannot forcibly stop an uncooperative promise.

## Development

```bash
npm test
npm pack --dry-run
```

Node.js 20+ · TypeScript · MIT
