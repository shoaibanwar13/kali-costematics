#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

# Read-only authenticated smoke test. It never prints the password or bearer token.
docker compose --env-file .env.production exec -T backend python - <<'PY'
import json
import os
import urllib.request

base = "http://127.0.0.1:8000/api/v1"
body = json.dumps({"email": os.environ["ADMIN_EMAIL"], "password": os.environ["ADMIN_PASSWORD"]}).encode()
login = urllib.request.Request(base + "/auth/login", data=body, headers={"Content-Type": "application/json"})
with urllib.request.urlopen(login, timeout=5) as response:
    token = json.load(response)["access_token"]
headers = {"Authorization": "Bearer " + token}

def read(path):
    with urllib.request.urlopen(urllib.request.Request(base + path, headers=headers), timeout=5) as response:
        return json.load(response)

access = read("/admin/access")
roles = read("/admin/staff/roles")
branches = read("/admin/branches")
assert access["is_admin"] and access["role"] == "Owner", "Owner access changed unexpectedly"
assert len(roles) >= 5 and branches, "Roles or branches are missing"
print(f"owner_access=ok roles={len(roles)} branches={len(branches)}")
PY
