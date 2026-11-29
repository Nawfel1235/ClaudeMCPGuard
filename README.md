# 🛡️ MCP GUARD

**Production-minded resilience middleware for FastMCP.**

MCP GUARD helps make FastMCP tool calls more reliable with bounded retries, exponential backoff, per-tool timeouts, structured JSON logs, and an optional circuit breaker.

<p align="center">
  <strong>RETRIES · TIMEOUTS · STRUCTURED LOGGING · CIRCUIT BREAKER</strong>
</p>

<p align="center">
  <a href="https://github.com/Nawfel1235/mcp-guard">GitHub Repository</a>
  ·
  <a href="https://github.com/Nawfel1235/mcp-guard/issues">Report an Issue</a>
  ·
  <a href="LICENSE">MIT License</a>
</p>

<p align="center">
  <img alt="Python 3.10+" src="https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white">
  <img alt="FastMCP" src="https://img.shields.io/badge/FastMCP-2.x%20%7C%203.x-5B6CFF">
  <img alt="License MIT" src="https://img.shields.io/badge/License-MIT-20A464">
  <img alt="Status" src="https://img.shields.io/badge/Status-Pre--release-orange">
</p>

---

## ✨ Features

| Feature | What it does |
|---|---|
| **Exponential retries** | Retries failed calls with configurable backoff and a maximum attempt count. |
| **Per-tool timeouts** | Configure a global timeout and override it for individual tools. |
| **Structured JSON logs** | Emits one structured record per completed tool call, including duration and attempts. |
| **Circuit breaker** | Optionally blocks calls to tools that repeatedly fail, then allows a recovery probe. |
| **Typed API** | Includes typing information and targets Python 3.10+. |
| **Privacy-conscious logs** | Does not include tool arguments or result payloads in log records. |

## 📦 Installation

**PyPI release is not published yet.** The GitHub repository is the source of truth for now.

Install directly from this repository:

```bash
python -m pip install "git+https://github.com/Nawfel1235/mcp-guard.git"
```

For development:

```bash
git clone https://github.com/Nawfel1235/mcp-guard.git
cd mcp-guard
python -m pip install -e ".[dev]"
```

## ⚡ Quick Start

```python
from fastmcp import FastMCP
from mcp_guard import MCPGuard

mcp = FastMCP("example")
mcp.add_middleware(MCPGuard())

@mcp.tool
async def lookup_user(user_id: str) -> dict[str, str]:
    return {"user_id": user_id, "status": "active"}

if __name__ == "__main__":
    mcp.run()
```

## ⚙️ Configuration

```python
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
            tool_timeouts={
                "slow_report": 60.0,
                "no_timeout": None,
            },
            breaker_failure_threshold=5,
            breaker_recovery_timeout=30.0,
        )
    )
)
```

### Configuration reference

| Option | Default | Description |
|---|---:|---|
| `max_attempts` | `3` | Total attempts, including the first call. |
| `initial_delay` | `0.25` | Initial retry delay, in seconds. |
| `backoff_multiplier` | `2.0` | Multiplier applied to the delay after each failed attempt. |
| `timeout_seconds` | `30.0` | Default timeout. Set to `None` to disable. |
| `tool_timeouts` | `{}` | Per-tool timeout overrides. A value of `None` disables the timeout for that tool. |
| `breaker_failure_threshold` | `None` | Consecutive failed calls required to open the circuit. Disabled when `None`. |
| `breaker_recovery_timeout` | `30.0` | Seconds before the circuit allows a recovery probe. |

Retries apply to exceptions raised by the downstream FastMCP pipeline. A timeout counts as a failed attempt. The circuit breaker counts one failed tool call after retries are exhausted. Cancellation is propagated and is never retried.

> [!WARNING]
> Retries can repeat side effects. Enable them only for idempotent operations or tools protected by idempotency keys.

## 📋 Structured Logging

MCP GUARD uses Python's standard logging package and the logger named `mcp_guard`.

Example record:

```json
{
  "tool_name": "lookup_user",
  "timestamp": "2026-11-29T20:00:00+00:00",
  "duration_seconds": 0.0142,
  "success": true,
  "attempts": 2
}
```

Failure records include an `error` field. Tool arguments and result payloads are intentionally excluded.

## 🧩 Claude Code Skill

A ready-to-use skill is included at `skills/SKILL.md`.

Copy it into your project:

```text
.claude/skills/mcp-guard/SKILL.md
```

## 🧪 Development & Tests

```bash
python -m pip install -e ".[dev]"
pytest
ruff check .
mypy
```

## 🔧 Compatibility

MCP GUARD targets FastMCP's public `Middleware` and `MiddlewareContext` APIs. The dependency range is `fastmcp>=2.14,<4`. Review FastMCP's middleware documentation when upgrading across major versions.

## 📄 License

MCP GUARD is released under the **MIT License**. See [LICENSE](LICENSE).

---

<p align="center">
  <sub>Built for dependable FastMCP tool execution · Maintained by <a href="https://github.com/Nawfel1235">Nawfel</a></sub>
</p>
