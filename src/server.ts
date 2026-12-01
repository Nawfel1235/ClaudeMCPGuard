import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { createMCPGuard } from "./index.js";

const allowedHosts = new Set(
  (process.env.MCP_GUARD_ALLOWED_HOSTS ?? "")
    .split(",").map(value => value.trim().toLowerCase()).filter(Boolean)
);
const maxAttempts = Number.parseInt(process.env.MCP_GUARD_MAX_ATTEMPTS ?? "3", 10);
const timeoutMs = Number.parseInt(process.env.MCP_GUARD_TIMEOUT_MS ?? "30000", 10);
const breakerThreshold = Number.parseInt(process.env.MCP_GUARD_BREAKER_THRESHOLD ?? "5", 10);
const breakerRecoveryMs = Number.parseInt(process.env.MCP_GUARD_BREAKER_RECOVERY_MS ?? "30000", 10);

const guard = createMCPGuard({
  maxAttempts,
  timeoutMs,
  breakerFailureThreshold: breakerThreshold,
  breakerRecoveryMs,
  initialDelayMs: 250,
  backoffMultiplier: 2,
});
const metrics = { requests: 0, successes: 0, failures: 0 };
const mutationGuard = createMCPGuard({
  maxAttempts: 1, timeoutMs, breakerFailureThreshold: breakerThreshold, breakerRecoveryMs
});

const server = new Server(
  { name: "claude-mcp-guard", version: "1.1.0" },
  { capabilities: { tools: {} } },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "guard_http_request",
      description: "Send an HTTPS request to an allowlisted host with retries, timeout and circuit-breaker protection.",
      inputSchema: {
        type: "object",
        properties: {
          url: { type: "string", description: "HTTPS URL on a host listed in MCP_GUARD_ALLOWED_HOSTS." },
          method: { type: "string", enum: ["GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"], default: "GET" },
          headers: { type: "object", additionalProperties: { type: "string" }, description: "Optional request headers." },
          body: { type: "string", description: "Optional text request body. Use only with methods that accept a body." }
        },
        required: ["url"],
        additionalProperties: false
      }
    },
    {
      name: "guard_status",
      description: "Show request counters, circuit-breaker state and active server settings.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false }
    },
    {
      name: "guard_reset",
      description: "Reset request counters and clear all circuit-breaker state.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false }
    },
    {
      name: "guard_validate_url",
      description: "Validate that a URL uses HTTPS and its hostname is explicitly allowlisted, without making a network request.",
      inputSchema: { type: "object", properties: { url: { type: "string" } }, required: ["url"], additionalProperties: false }
    },
    {
      name: "guard_retry_preview",
      description: "Explain the retry plan for a request method, including whether automatic retries are safe under this server policy.",
      inputSchema: { type: "object", properties: { method: { type: "string", enum: ["GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"] } }, required: ["method"], additionalProperties: false }
    },
    {
      name: "guard_policy",
      description: "Return the active allowlist, retry, timeout and circuit-breaker policy.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false }
    },
    {
      name: "guard_breaker_reset",
      description: "Clear circuit-breaker state without resetting request counters.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false }
    }
  ]
}));

server.setRequestHandler(CallToolRequestSchema, async request => {
  const { name, arguments: args = {} } = request.params;
  try {
    if (name === "guard_status") {
      return { content: [{ type: "text", text: JSON.stringify({
        ...metrics,
        allowed_hosts: [...allowedHosts],
        max_attempts: maxAttempts,
        timeout_ms: timeoutMs,
        breaker_failure_threshold: breakerThreshold,
        breaker_recovery_ms: breakerRecoveryMs,
        http_circuit_open: guard.circuitBreaker?.isOpen("http_request") ?? false,
        mutation_circuit_open: mutationGuard.circuitBreaker?.isOpen("http_request_mutation") ?? false
      }, null, 2) }] };
    }

    if (name === "guard_reset") {
      metrics.requests = 0;
      metrics.successes = 0;
      metrics.failures = 0;
      guard.circuitBreaker?.reset();
      mutationGuard.circuitBreaker?.reset();
      return { content: [{ type: "text", text: "Runtime counters and circuit-breaker state cleared." }] };
    }

    if (name === "guard_breaker_reset") {
      guard.circuitBreaker?.reset();
      mutationGuard.circuitBreaker?.reset();
      return { content: [{ type: "text", text: "Circuit-breaker state cleared; request counters were preserved." }] };
    }

    if (name === "guard_policy") {
      return { content: [{ type: "text", text: JSON.stringify({
        allowed_hosts: [...allowedHosts], max_attempts: maxAttempts, timeout_ms: timeoutMs,
        breaker_failure_threshold: breakerThreshold, breaker_recovery_ms: breakerRecoveryMs,
        retry_methods: ["GET", "HEAD", "OPTIONS"], redirect_policy: "manual"
      }, null, 2) }] };
    }

    if (name === "guard_validate_url") {
      if (typeof args.url !== "string") throw new Error("url must be a string");
      const candidate = new URL(args.url);
      const valid = candidate.protocol === "https:" && !candidate.username && !candidate.password && allowedHosts.has(candidate.hostname.toLowerCase());
      return { content: [{ type: "text", text: JSON.stringify({
        valid, protocol: candidate.protocol, hostname: candidate.hostname,
        allowlisted: allowedHosts.has(candidate.hostname.toLowerCase()),
        reason: valid ? "HTTPS URL is allowlisted." : "URL must use HTTPS, contain no embedded credentials and match MCP_GUARD_ALLOWED_HOSTS."
      }, null, 2) }] };
    }

    if (name === "guard_retry_preview") {
      const method = typeof args.method === "string" ? args.method.toUpperCase() : "";
      if (!["GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"].includes(method)) throw new Error("Unsupported HTTP method");
      const retryable = ["GET", "HEAD", "OPTIONS"].includes(method);
      return { content: [{ type: "text", text: JSON.stringify({
        method, retryable, max_attempts: retryable ? maxAttempts : 1,
        timeout_ms: timeoutMs,
        explanation: retryable ? "Safe method: bounded retries with exponential backoff." : "Mutation method: one attempt only to avoid replaying side effects."
      }, null, 2) }] };
    }

    if (name !== "guard_http_request") {
      return { isError: true, content: [{ type: "text", text: `Unknown tool: ${name}` }] };
    }

    const urlValue = args.url;
    const methodValue = args.method ?? "GET";
    const headersValue = args.headers ?? {};
    const bodyValue = args.body;
    if (typeof urlValue !== "string") throw new Error("url must be a string");
    if (typeof methodValue !== "string" || !["GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"].includes(methodValue.toUpperCase())) {
      throw new Error("Unsupported HTTP method");
    }
    if (headersValue === null || typeof headersValue !== "object" || Array.isArray(headersValue) ||
        !Object.entries(headersValue).every(([key, value]) => key.length > 0 && typeof value === "string")) {
      throw new Error("headers must be an object containing string values");
    }
    if (bodyValue !== undefined && typeof bodyValue !== "string") throw new Error("body must be a string");

    const url = new URL(urlValue);
    if (url.protocol !== "https:" || url.username || url.password) throw new Error("Only HTTPS URLs without embedded credentials are allowed");
    if (!allowedHosts.has(url.hostname.toLowerCase())) throw new Error(`Host '${url.hostname}' is not in MCP_GUARD_ALLOWED_HOSTS`);
    const method = methodValue.toUpperCase();
    if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
      // Safe methods may be retried after transient failures.
    } else {
      // The guard instance is configured globally; use a one-attempt wrapper for mutations below.
    }

    metrics.requests += 1;
    const execute = async (_input: Record<string, unknown>, context?: { signal?: AbortSignal }) => {
      const response = await fetch(url, {
        method,
        headers: headersValue as Record<string, string>,
        ...(bodyValue === undefined || method === "GET" || method === "HEAD" ? {} : { body: bodyValue as string }),
        signal: context?.signal,
        redirect: "manual"
      });
      const responseText = method === "HEAD" ? "" : await response.text();
      const clipped = responseText.length > 100_000 ? responseText.slice(0, 100_000) + "\\n[response truncated at 100 KB]" : responseText;
      if (response.status >= 500) throw new Error(`Upstream returned HTTP ${response.status}: ${clipped.slice(0, 1000)}`);
      return { status: response.status, status_text: response.statusText, headers: Object.fromEntries(response.headers.entries()), body: clipped };
    };

    let result;
    if (["GET", "HEAD", "OPTIONS"].includes(method)) {
      result = await guard.wrapToolHandler(execute, "http_request")({});
    } else {
      result = await mutationGuard.wrapToolHandler(execute, "http_request_mutation")({});
    }
    metrics.successes += 1;
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  } catch (error) {
    metrics.failures += 1;
    return { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }] };
  }
});

const transport = new StdioServerTransport();
await server.connect(transport);
