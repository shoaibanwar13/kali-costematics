"""Read-only business-state smoke test for a deployed paired POS scanner.

Creates and closes a temporary pairing and scan event, but never creates a sale.
Run inside the backend container so credentials remain in production env vars.
"""
import json
import os
import urllib.request


BASE = "http://127.0.0.1:8000/api/v1"


def request(path, *, token=None, data=None):
    headers = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if data is not None:
        headers["Content-Type"] = "application/json"
    raw = json.dumps(data).encode() if data is not None else None
    response = urllib.request.urlopen(
        urllib.request.Request(BASE + path, data=raw, headers=headers), timeout=10
    )
    return json.load(response)


login = request("/auth/login", data={
    "email": os.environ["ADMIN_EMAIL"], "password": os.environ["ADMIN_PASSWORD"]
})
token = login["access_token"]
branch = next(row for row in request("/admin/branches", token=token) if row["active"])
branch_id = branch["id"]
inventory = request(f"/admin/inventory?branch_id={branch_id}&limit=200", token=token)["items"]
item = next(row for row in inventory if row["active"] and row["barcode"] and row["branch_stock"] > 0)
lookup = f"/admin/pos/lookup?branch_id={branch_id}&code={item['barcode']}"
stock_before = request(lookup, token=token)["branch_stock"]
sales_before = request(f"/admin/pos/sales?branch_id={branch_id}&limit=1", token=token)
session = request("/admin/pos/scanner/sessions", token=token, data={"branch_id": branch_id})
session_id = session["session_id"]
try:
    joined = request("/admin/pos/scanner/join", token=token, data={"code": session["code"]})
    assert joined["session_id"] == session_id and joined["paired"]
    endpoint = f"/admin/pos/scanner/sessions/{session_id}"
    event = {"code": item["barcode"], "event_key": "production-smoke-scanner-20261009"}
    first = request(endpoint + "/scan", token=token, data=event)
    replay = request(endpoint + "/scan", token=token, data=event)
    assert first["id"] == replay["id"]
    queued = request(endpoint + "/events", token=token)["events"]
    assert len(queued) == 1 and queued[0]["item"]["variant_id"] == item["variant_id"]
    assert request(lookup, token=token)["branch_stock"] == stock_before
    assert request(f"/admin/pos/sales?branch_id={branch_id}&limit=1", token=token) == sales_before
    print(f"paired scanner smoke passed: branch={branch_id}, variant={item['variant_id']}, one idempotent event, no sale or stock change")
finally:
    request(f"/admin/pos/scanner/sessions/{session_id}/close", token=token, data={})
