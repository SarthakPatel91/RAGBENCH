import re
from typing import Any


class JsonPathError(Exception):
    """Raised when a JSON path expression is invalid or cannot be resolved."""


_TOKEN_RE = re.compile(r"([^.\[\]]+)|\[(\*|\d+)\]")


def _parse_path(path: str) -> list[tuple[str, str | int]]:
    cleaned = path.strip()
    if cleaned.startswith("$."):
        cleaned = cleaned[2:]
    elif cleaned.startswith("$"):
        cleaned = cleaned[1:]

    if not cleaned:
        raise JsonPathError("JSON path cannot be empty.")

    tokens: list[tuple[str, str | int]] = []
    pos = 0
    for match in _TOKEN_RE.finditer(cleaned):
        # Allow dots between tokens
        gap = cleaned[pos : match.start()]
        if gap and gap != ".":
            raise JsonPathError(f"Invalid syntax near '{gap}' in path '{path}'.")
        pos = match.end()

        key, index = match.groups()
        if key is not None:
            tokens.append(("key", key))
        elif index == "*":
            tokens.append(("wildcard", "*"))
        else:
            tokens.append(("index", int(index)))

    trailing = cleaned[pos:]
    if trailing:
        raise JsonPathError(f"Invalid syntax near '{trailing}' in path '{path}'.")

    if not tokens:
        raise JsonPathError(f"Could not parse JSON path '{path}'.")
    return tokens


def _resolve(data: Any, tokens: list[tuple[str, str | int]]) -> list[Any]:
    current = [data]
    for kind, value in tokens:
        next_items: list[Any] = []
        for item in current:
            if kind == "key":
                if isinstance(item, dict) and value in item:
                    next_items.append(item[value])
            elif kind == "index":
                if isinstance(item, list) and isinstance(value, int) and 0 <= value < len(item):
                    next_items.append(item[value])
            elif kind == "wildcard":
                if isinstance(item, list):
                    next_items.extend(item)
        current = next_items
        if not current:
            break
    return current


def extract_json_path(data: Any, path: str) -> Any:
    """Extract a value (or list of values if wildcard is used) from parsed JSON."""
    tokens = _parse_path(path)
    has_wildcard = any(kind == "wildcard" for kind, _ in tokens)
    matches = _resolve(data, tokens)

    if not matches:
        raise JsonPathError(f"Path '{path}' did not match any value in response.")

    if has_wildcard:
        return matches
    return matches[0]


def extract_answer(data: Any, path: str) -> str:
    val = extract_json_path(data, path)
    if isinstance(val, list):
        val = val[0] if val else ""
    if val is None:
        raise JsonPathError(f"Answer at path '{path}' is null.")
    text = str(val).strip()
    if not text:
        raise JsonPathError(f"Answer at path '{path}' is empty.")
    return text


def extract_contexts(data: Any, path: str) -> list[str]:
    val = extract_json_path(data, path)
    if isinstance(val, list):
        contexts: list[str] = []
        for item in val:
            if item is None:
                continue
            if isinstance(item, str):
                s = item.strip()
            else:
                s = str(item).strip()
            if s:
                contexts.append(s)
        return contexts
    if isinstance(val, str):
        s = val.strip()
        return [s] if s else []
    return [str(val)]
