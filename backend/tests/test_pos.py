"""Counter sales must identify the exact shade and debit only the assigned branch."""
import uuid


def test_variant_barcodes_scan_labels_and_atomic_sale(client, admin_headers):
    branch = client.get("/api/v1/admin/branches", headers=admin_headers).json()[0]
    inventory = client.get("/api/v1/admin/inventory", headers=admin_headers,
                           params={"branch_id": branch["id"], "limit": 200}).json()["items"]
    item = next(row for row in inventory if row["active"] and row["branch_stock"] >= 3)
    assert item["barcode"]
    scan = client.get("/api/v1/admin/pos/lookup", headers=admin_headers,
                      params={"branch_id": branch["id"], "code": item["barcode"]})
    assert scan.status_code == 200, scan.text
    assert scan.json()["variant_id"] == item["variant_id"]
    sku = client.get("/api/v1/admin/pos/lookup", headers=admin_headers,
                     params={"branch_id": branch["id"], "code": item["sku"]})
    assert sku.status_code == 200 and sku.json()["variant_id"] == item["variant_id"]
    found = client.get("/api/v1/admin/pos/search", headers=admin_headers,
                       params={"branch_id": branch["id"], "q": item["variant_name"]})
    assert found.status_code == 200
    assert any(row["variant_id"] == item["variant_id"] for row in found.json())
    another = next(row for row in inventory if row["variant_id"] != item["variant_id"])
    duplicate = client.patch(f"/api/v1/admin/variants/{another['variant_id']}", headers=admin_headers,
                             json={"barcode": item["barcode"]})
    assert duplicate.status_code == 409

    quote = client.post("/api/v1/admin/pos/quote", headers=admin_headers,
                        json={"branch_id": branch["id"], "items": [{"variant_id": item["variant_id"], "quantity": 2}]})
    assert quote.status_code == 200, quote.text
    assert quote.json()["total_cents"] == round(scan.json()["price"] * 200)
    body = {"branch_id": branch["id"], "request_key": uuid.uuid4().hex, "payment_method": "cash",
            "expected_total_cents": quote.json()["total_cents"],
            "tendered": scan.json()["price"] * 2 + 10,
            "items": [{"variant_id": item["variant_id"], "quantity": 2}]}
    sale = client.post("/api/v1/admin/pos/sales", headers=admin_headers, json=body)
    assert sale.status_code == 201, sale.text
    receipt = sale.json()
    assert receipt["number"].startswith("POS-")
    assert receipt["items"][0]["barcode"] == item["barcode"]
    assert receipt["items"][0]["quantity"] == 2
    assert receipt["change"] == 10
    assert receipt["branch_name"] == branch["name"]
    remaining = client.get("/api/v1/admin/pos/lookup", headers=admin_headers,
                           params={"branch_id": branch["id"], "code": item["barcode"]}).json()["branch_stock"]
    assert remaining == item["branch_stock"] - 2
    replay = client.post("/api/v1/admin/pos/sales", headers=admin_headers, json=body)
    assert replay.status_code == 201 and replay.json()["number"] == receipt["number"]
    changed_retry = client.post("/api/v1/admin/pos/sales", headers=admin_headers,
                                json={**body, "tendered": body["tendered"] + 1})
    assert changed_retry.status_code == 409
    assert client.get("/api/v1/admin/pos/lookup", headers=admin_headers,
                      params={"branch_id": branch["id"], "code": item["barcode"]}).json()["branch_stock"] == remaining
    assert client.get(f"/api/v1/admin/pos/sales/{receipt['number']}", headers=admin_headers).status_code == 200
    too_many = {**body, "request_key": uuid.uuid4().hex,
                "expected_total_cents": round(scan.json()["price"] * (remaining + 1) * 100),
                "tendered": scan.json()["price"] * (remaining + 1) + 10,
                "items": [{"variant_id": item["variant_id"], "quantity": remaining + 1}]}
    assert client.post("/api/v1/admin/pos/sales", headers=admin_headers, json=too_many).status_code == 409
    assert client.get("/api/v1/admin/pos/lookup", headers=admin_headers,
                      params={"branch_id": branch["id"], "code": item["barcode"]}).json()["branch_stock"] == remaining


def test_quote_price_guard_and_external_payment_confirmation(client, admin_headers):
    branch = client.get("/api/v1/admin/branches", headers=admin_headers).json()[0]
    inventory = client.get("/api/v1/admin/inventory", headers=admin_headers,
                           params={"branch_id": branch["id"], "limit": 200}).json()["items"]
    item = next(row for row in inventory if row["active"] and row["branch_stock"] >= 2)
    item_input = [{"variant_id": item["variant_id"], "quantity": 1}]
    quote = client.post("/api/v1/admin/pos/quote", headers=admin_headers,
                        json={"branch_id": branch["id"], "items": item_input})
    assert quote.status_code == 200
    total = quote.json()["total_cents"]
    starting = item["branch_stock"]
    base = {"branch_id": branch["id"], "items": item_input, "request_key": uuid.uuid4().hex,
            "payment_method": "transfer", "expected_total_cents": total}
    assert client.post("/api/v1/admin/pos/sales", headers=admin_headers, json=base).status_code == 422
    assert client.post("/api/v1/admin/pos/sales", headers=admin_headers,
                       json={**base, "payment_confirmed": True, "expected_total_cents": total + 1}).status_code == 409
    assert client.get("/api/v1/admin/pos/lookup", headers=admin_headers,
                      params={"branch_id": branch["id"], "code": item["barcode"]}).json()["branch_stock"] == starting
    paid = client.post("/api/v1/admin/pos/sales", headers=admin_headers,
                       json={**base, "payment_confirmed": True, "payment_reference": "BANK-123"})
    assert paid.status_code == 201, paid.text
    assert paid.json()["payment_method"] == "transfer"
    assert paid.json()["payment_reference"] == "BANK-123"
    assert paid.json()["payment_confirmed_at"]
    assert paid.json()["branch_name"] == branch["name"]
    assert client.get("/api/v1/admin/pos/lookup", headers=admin_headers,
                      params={"branch_id": branch["id"], "code": item["barcode"]}).json()["branch_stock"] == starting - 1


def test_cashier_is_branch_scoped_and_cannot_edit_stock(client, admin_headers):
    main = client.get("/api/v1/admin/branches", headers=admin_headers).json()[0]
    other = client.post("/api/v1/admin/branches", headers=admin_headers,
                        json={"name": "POS test branch"}).json()
    roles = client.get("/api/v1/admin/staff/roles", headers=admin_headers).json()
    cashier = next(role for role in roles if role["code"] == "cashier")
    invite = client.post("/api/v1/admin/staff/invitations", headers=admin_headers,
                         json={"email": "cashier-pos@example.com", "role_id": cashier["id"],
                               "branch_ids": [main["id"]]})
    assert invite.status_code == 201, invite.text
    token = invite.json()["link"].split("#token=", 1)[1]
    accepted = client.post("/api/v1/staff/invitations/accept", json={"token": token,
                           "name": "Counter Staff", "password": "counter-password-123"})
    assert accepted.status_code == 200, accepted.text
    headers = {"Authorization": f"Bearer {accepted.json()['access_token']}"}
    assert client.get("/api/v1/admin/pos/search", headers=headers,
                      params={"branch_id": main["id"], "q": "lip"}).status_code == 200
    assert client.get("/api/v1/admin/pos/search", headers=headers,
                      params={"branch_id": other["id"], "q": "lip"}).status_code == 403
    assert client.get("/api/v1/admin/orders", headers=headers).status_code == 403
    assert client.post("/api/v1/admin/inventory/adjust", headers=headers,
                       json={"branch_id": main["id"], "variant_id": 1,
                             "delta": 1, "reason": "correction"}).status_code == 403
    assert client.post("/api/v1/admin/pos/sales", headers=headers,
                       json={"branch_id": other["id"], "request_key": uuid.uuid4().hex,
                             "payment_method": "cash", "tendered": 100,
                                 "expected_total_cents": 100,
                             "items": [{"variant_id": 1, "quantity": 1}]}).status_code == 403
