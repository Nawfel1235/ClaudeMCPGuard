import { performance } from "node:perf_hooks";

export interface MCPGuardOptions {
  maxAttempts?: number;
  initialDelayMs?: number;
  backoffMultiplier?: number;
  timeoutMs?: number | null;
  toolTimeouts?: Record<string, number | null>;
  breakerFailureThreshold?: number;
  breakerRecoveryMs?: number;
  logger?: (record: GuardLogRecord) => void;
}
export interface GuardLogRecord {
  tool_name: string; timestamp: string; duration_seconds: number;
  success: boolean; attempts: number; error?: string;
}
export type ToolHandler<A = unknown, R = unknown, C extends object = Record<string, unknown>> =
  (args: A, context?: C) => R | Promise<R>;

interface CircuitState { failures: number; openedUntil: number; }
export class CircuitBreakerOpenError extends Error {
  constructor(public readonly toolName: string, public readonly retryAfterMs: number) {
    super(`Circuit breaker open for '${toolName}' (retry in ${(retryAfterMs / 1000).toFixed(2)}s)`);
    this.name = "CircuitBreakerOpenError";
  }
}
export class CircuitBreaker {
  private readonly states = new Map<string, CircuitState>();
  constructor(readonly failureThreshold = 5, readonly recoveryMs = 30_000) {
    if (!Number.isInteger(failureThreshold) || failureThreshold < 1) throw new RangeError("failureThreshold must be at least 1");
    if (!(recoveryMs > 0)) throw new RangeError("recoveryMs must be greater than 0");
  }
  beforeCall(name: string): void {
    const state = this.states.get(name);
    if (!state?.openedUntil) return;
    const remaining = state.openedUntil - Date.now();
    if (remaining > 0) throw new CircuitBreakerOpenError(name, remaining);
    state.failures = 0;
    state.openedUntil = 0;
  }
  recordSuccess(name: string): void { this.states.set(name, { failures: 0, openedUntil: 0 }); }
  recordFailure(name: string): void {
    const state = this.states.get(name) ?? { failures: 0, openedUntil: 0 };
    state.failures += 1;
    if (state.failures >= this.failureThreshold) state.openedUntil = Date.now() + this.recoveryMs;
    this.states.set(name, state);
  }
  failureCount(name: string): number { return this.states.get(name)?.failures ?? 0; }
  isOpen(name: string): boolean { return (this.states.get(name)?.openedUntil ?? 0) > Date.now(); }
  reset(): void { this.states.clear(); }
}

function delay(ms: number): Promise<void> { return new Promise(resolve => setTimeout(resolve, ms)); }

export class MCPGuard {
  readonly options: Required<Pick<MCPGuardOptions, "maxAttempts" | "initialDelayMs" | "backoffMultiplier" | "breakerRecoveryMs">> & MCPGuardOptions;
  readonly circuitBreaker?: CircuitBreaker;
  constructor(options: MCPGuardOptions = {}) {
    this.options = {
      maxAttempts: options.maxAttempts ?? 3,
      initialDelayMs: options.initialDelayMs ?? 250,
      backoffMultiplier: options.backoffMultiplier ?? 2,
      breakerRecoveryMs: options.breakerRecoveryMs ?? 30_000,
      ...options
    };
    const o = this.options;
    if (!Number.isInteger(o.maxAttempts) || o.maxAttempts < 1) throw new RangeError("maxAttempts must be at least 1");
    if (o.initialDelayMs < 0) throw new RangeError("initialDelayMs cannot be negative");
    if (o.backoffMultiplier < 1) throw new RangeError("backoffMultiplier must be at least 1");
    if (o.timeoutMs !== null && o.timeoutMs !== undefined && !(o.timeoutMs > 0)) throw new RangeError("timeoutMs must be positive or null");
    for (const [name, timeout] of Object.entries(o.toolTimeouts ?? {})) {
      if (!name || (timeout !== null && !(timeout! > 0))) throw new RangeError("tool timeout keys must be non-empty and values positive or null");
    }
    if (o.breakerFailureThreshold !== undefined) this.circuitBreaker = new CircuitBreaker(o.breakerFailureThreshold, o.breakerRecoveryMs);
  }

  wrapToolHandler<A, R, C extends object = Record<string, unknown>>(
    handler: ToolHandler<A, R, C>,
    toolName: string | ((args: A, context?: C) => string) = "unknown"
  ): ToolHandler<A, R, C> {
    return async (args, context) => {
      const name = typeof toolName === "function" ? toolName(args, context) : toolName;
      const started = performance.now();
      const timestamp = new Date().toISOString();
      let attempts = 0;
      const log = (success: boolean, error?: unknown) => {
        const record: GuardLogRecord = {
          tool_name: name, timestamp,
          duration_seconds: Number(((performance.now() - started) / 1000).toFixed(6)),
          success, attempts,
          ...(error === undefined ? {} : { error: error instanceof Error ? `${error.name}: ${error.message}` : String(error) })
        };
        (this.options.logger ?? (r => console.info(JSON.stringify(r))))(record);
      };
      try {
        this.circuitBreaker?.beforeCall(name);
        let lastError: unknown;
        for (let attempt = 0; attempt < this.options.maxAttempts; attempt++) {
          attempts = attempt + 1;
          const controller = new AbortController();
          let timer: ReturnType<typeof setTimeout> | undefined;
          try {
            const timeout = Object.prototype.hasOwnProperty.call(this.options.toolTimeouts ?? {}, name) ? this.options.toolTimeouts![name]! : (this.options.timeoutMs ?? null);
            const callContext = ({ ...(context ?? {}), signal: controller.signal } as C);
            const operation = Promise.resolve(handler(args, callContext));
            const result = timeout === null
              ? await operation
              : await Promise.race([
                  operation,
                  new Promise<never>((_, reject) => {
                    timer = setTimeout(() => {
                      controller.abort(new Error("Tool call timed out"));
                      reject(new Error(`Tool call timed out after ${timeout}ms`));
                    }, timeout);
                  })
                ]);
            this.circuitBreaker?.recordSuccess(name);
            log(true);
            return result as R;
          } catch (error) {
            if (context && "signal" in context && (context as {signal?:AbortSignal}).signal?.aborted) throw error;
            lastError = error;
            if (attempt + 1 < this.options.maxAttempts) {
              const wait = this.options.initialDelayMs * this.options.backoffMultiplier ** attempt;
              if (wait) await delay(wait);
            }
          } finally { if (timer) clearTimeout(timer); }
        }
        this.circuitBreaker?.recordFailure(name);
        log(false, lastError);
        throw lastError;
      } catch (error) {
        if (error instanceof CircuitBreakerOpenError) log(false, error);
        throw error;
      }
    };
  }
}
export function createMCPGuard(options: MCPGuardOptions = {}): MCPGuard { return new MCPGuard(options); }
