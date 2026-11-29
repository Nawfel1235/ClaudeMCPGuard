from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import pytest

from mcp_guard import MCPGuard, MCPGuardConfig


@dataclass
class FakeMessage:
    name: str


@dataclass
class FakeContext:
    message: FakeMessage


@pytest.fixture
def context() -> FakeContext:
    return FakeContext(FakeMessage("sample_tool"))


@pytest.fixture
def make_guard() -> Any:
    def factory(**kwargs: Any) -> MCPGuard:
        return MCPGuard(MCPGuardConfig(initial_delay=0, **kwargs))
    return factory
