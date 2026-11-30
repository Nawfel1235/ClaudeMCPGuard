import test from "node:test";
import assert from "node:assert/strict";
import { createMCPGuard, CircuitBreaker, CircuitBreakerOpenError } from "../dist/index.js";

test("retries failures and returns the successful result", async () => {
  let calls = 0;
  const guard = createMCPGuard({ maxAttempts: 3, initialDelayMs: 0, logger: () => {} });
  const fn = guard.wrapToolHandler(async () => { if (++calls < 3) throw new Error("temporary"); return "ok"; }, "lookup");
  assert.equal(await fn({}), "ok");
  assert.equal(calls, 3);
});
test("applies per-tool timeout and aborts the handler signal", async () => {
  let signal;
  const guard = createMCPGuard({ maxAttempts: 1, timeoutMs: 10, logger: () => {} });
  const fn = guard.wrapToolHandler(async (_args, context) => {
    signal = context.signal;
    return new Promise(resolve => setTimeout(resolve, 50));
  }, "slow");
  await assert.rejects(fn({}), /timed out/i);
  assert.equal(signal.aborted, true);
});
test("a null per-tool timeout disables the default timeout", async () => {
  const guard = createMCPGuard({ maxAttempts: 1, timeoutMs: 5, toolTimeouts: { slow: null }, logger: () => {} });
  const fn = guard.wrapToolHandler(async () => "finished", "slow");
  assert.equal(await fn({}), "finished");
});
test("opens circuit after consecutive failed calls", () => {
  const breaker = new CircuitBreaker(2, 1000);
  breaker.recordFailure("tool"); breaker.recordFailure("tool");
  assert.equal(breaker.isOpen("tool"), true);
  assert.throws(() => breaker.beforeCall("tool"), CircuitBreakerOpenError);
});
