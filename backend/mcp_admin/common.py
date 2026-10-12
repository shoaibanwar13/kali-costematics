from datetime import date, datetime, timezone
from typing import Any

from mcp.server.fastmcp.exceptions import ToolError
from mcp.types import ToolAnnotations

READ = ToolAnnotations(read_only_hint=True, open_world_hint=False)
WRITE = ToolAnnotations(read_only_hint=False, destructive_hint=False, open_world_hint=False)
DESTRUCTIVE = ToolAnnotations(read_only_hint=False, destructive_hint=True, open_world_hint=False)
# Reaches outside the store: emails a customer, or spends money with a carrier.
EXTERNAL = ToolAnnotations(read_only_hint=False, destructive_hint=True, open_world_hint=True)


def confirmation(action: str, preview: Any, warning: str | None = None) -> dict:
    """What a guarded tool returns when called without confirm=true. Nothing has changed yet."""
    result = {"status": "confirmation_required", "action": action, "preview": preview,
              "next_step": "Nothing was changed. Show this preview to the user and repeat the call with confirm=true only after they approve."}
    if warning: result["warning"] = warning
    return result


def done(action: str, result: Any = None) -> dict:
    return {"status": "done", "action": action, "result": result}


def items(rows: list, **extra: Any) -> dict:
    return {"count": len(rows), "items": rows, **extra}


def pick(row: dict, *keys: str) -> dict:
    return {key: row.get(key) for key in keys}


def parse_day(value: str | None, field: str) -> datetime | None:
    """Accepts YYYY-MM-DD or a full ISO timestamp; a bare date means midnight UTC."""
    if not value: return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00")) if "T" in value else datetime.combine(date.fromisoformat(value), datetime.min.time())
    except ValueError as exc:
        raise ToolError(f"{field} must be YYYY-MM-DD or an ISO timestamp") from exc
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def when(row: dict, key: str = "created_at") -> datetime:
    return parse_day(row[key], key)
