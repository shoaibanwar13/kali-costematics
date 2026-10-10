"""Read-only production check for cashier receipt history and online-order separation."""
import json
import os
import urllib.parse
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
khanpur = next(branch for branch in branches if branch["code"] == "main")
query = urllib.parse.urlencode({"branch_id": khanpur["id"], "mine": "false", "limit": 30})
sales = get(f"/admin/pos/sales?{query}", token)
assert isinstance(sales, list)
for sale in sales:
    assert sale["branch_id"] == khanpur["id"]
    assert sale["id"] > 0 and sale["number"].startswith("POS-")
    assert isinstance(sale["items"], list)
orders = get("/admin/orders?limit=30", token)
assert isinstance(orders, list)
assert all(not order["number"].startswith("POS-") for order in orders)
print(f"counter sales live: Khanpur receipts={len(sales)}, online orders checked={len(orders)}, separated=true")
