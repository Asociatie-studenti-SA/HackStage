"""Minimal deterministic YAML emitter (block style) with zero dependencies.

Strings are always written as double-quoted JSON strings, which are valid
YAML 1.2 scalars, so titles with colons, hashes or diacritics never change
meaning. Supported values: dict, list/tuple, str, bool, int, float, None.
"""

from __future__ import annotations

import json
from typing import Any

_INDENT = "  "


def dump_yaml(data: dict[str, Any]) -> str:
    return "\n".join(_mapping_lines(data, 0)) + "\n"


def _scalar(value: Any) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return repr(value)
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    raise TypeError(f"unsupported YAML scalar type: {type(value).__name__}")


def _is_collection(value: Any) -> bool:
    return isinstance(value, (dict, list, tuple)) and len(value) > 0


def _mapping_lines(data: dict[str, Any], depth: int) -> list[str]:
    pad = _INDENT * depth
    lines: list[str] = []
    for key, value in data.items():
        if _is_collection(value):
            lines.append(f"{pad}{key}:")
            lines.extend(_collection_lines(value, depth + 1))
        else:
            lines.append(f"{pad}{key}: {_empty_or_scalar(value)}")
    return lines


def _sequence_lines(items: list[Any] | tuple[Any, ...], depth: int) -> list[str]:
    pad = _INDENT * depth
    lines: list[str] = []
    for item in items:
        if _is_collection(item):
            nested = _collection_lines(item, depth + 1)
            lines.append(f"{pad}- {nested[0].lstrip()}")
            lines.extend(nested[1:])
        else:
            lines.append(f"{pad}- {_empty_or_scalar(item)}")
    return lines


def _collection_lines(value: Any, depth: int) -> list[str]:
    if isinstance(value, dict):
        return _mapping_lines(value, depth)
    return _sequence_lines(value, depth)


def _empty_or_scalar(value: Any) -> str:
    if isinstance(value, dict):
        return "{}"
    if isinstance(value, (list, tuple)):
        return "[]"
    return _scalar(value)
