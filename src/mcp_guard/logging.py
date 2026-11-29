"""Structured JSON logging for tool calls."""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from typing import Any


class JsonCallLogger:
    """Emit one JSON log record for each guarded tool call."""

    def __init__(self, logger: logging.Logger | None = None) -> None:
        self.logger = logger or logging.getLogger("mcp_guard")

    def log_call(
        self,
        *,
        tool_name: str,
        timestamp: datetime,
        duration_seconds: float,
        success: bool,
        error: str | None = None,
        attempts: int = 1,
    ) -> None:
        """Write a JSON record; arguments and results are deliberately omitted."""
        record: dict[str, Any] = {
            "tool_name": tool_name,
            "timestamp": timestamp.astimezone(timezone.utc).isoformat(),
            "duration_seconds": round(duration_seconds, 6),
            "success": success,
            "attempts": attempts,
        }
        if error is not None:
            record["error"] = error
        self.logger.info(json.dumps(record, separators=(",", ":"), ensure_ascii=False))
