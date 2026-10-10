"""Read-only live check for daily POS operations and online-order separation."""
import json
import os
import urllib.request

BASE = "http://127.0.0.1:8000/api/v1"


def get(path, token=None, body=None):
    headers = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if body is not None:
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(BASE + path, data=json.dumps(body).encode() if body is not None else None,
                                     headers=headers)
    return json.load(urllib.request.urlopen(request, timeout=10))


login = get("/auth/login", body={"email": os.environ["ADMIN_EMAIL"],
                                 "password": os.environ["ADMIN_PASSWORD"]})
token = login["access_token"]
branches = get("/admin/branches", token)
khanpur = next(row for row in branches if row["code"] == "main" and row["name"] == "Khanpur")
ryk = next(row for row in branches if row["code"] == "ryk")
assert not ryk["pos_operations_enabled"]
report = get("/admin/pos/operations/report", token)
assert {row["branch_id"] for row in report["branches"]} == {row["id"] for row in branches}
assert report["online"] is not None
shifts = get(f"/admin/pos/operations/shifts?branch_id={khanpur['id']}", token)
returns = get(f"/admin/pos/operations/returns?branch_id={khanpur['id']}", token)
orders = get("/admin/orders?limit=1", token)
assert isinstance(shifts, list) and isinstance(returns, list) and isinstance(orders, list)
print(f"daily operations live: Khanpur pilot={khanpur['pos_operations_enabled']}, RYK pilot=false, "
      f"branch reports={len(report['branches'])}, online queue readable, shifts and returns readable")
