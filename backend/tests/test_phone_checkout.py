"""Cash on delivery in Pakistan: the courier calls, so a phone number is what every order has and an email is optional.
An order placed with a phone only can be looked up, returned and limited ("once per customer") by that phone."""
from itertools import count

import pytest

from app import services
from app.config import get_settings
from app.database import SessionLocal
from app.models import DiscountCode, Order

API = "/api/v1"
SERIAL = count(1)
ADDRESS = {"first_name": "Ayesha", "last_name": "Khan", "address": "12 Canal Road", "city": "Lahore", "region": "", "postal_code": "", "country": "PK"}


def bag(client, slug="moon-milk-cleanser"):
    key = f"phone-cart-{next(SERIAL):04d}"
    product = client.get(f"{API}/products/{slug}").json()
    assert client.post(f"{API}/cart/items", headers={"X-Cart-ID": key}, json={"product_id": product["id"], "quantity": 1}).status_code in (200, 201)
    return key


def checkout(client, key, **body):
    return client.post(f"{API}/checkout", json={"cart_key": key, "payment_method": "cod", "shipping_address": ADDRESS, **body})


def test_an_order_needs_only_a_phone(client):
    placed = checkout(client, bag(client), phone="+92 300 1112233")
    assert placed.status_code == 201, placed.text
    order = placed.json()
    assert order["email"] == "" and order["phone"] == "+92 300 1112233" and order["payment_method"] == "cod"
    # An empty province and postal code are fine for a Pakistani address.
    assert order["shipping_address"]["region"] == "" and order["shipping_address"]["postal_code"] == ""


def test_someone_must_be_reachable(client):
    nobody = checkout(client, bag(client))
    assert nobody.status_code == 422 and "phone number" in nobody.text
    assert checkout(client, bag(client), phone="123").status_code == 422  # not a phone number
    assert checkout(client, bag(client), email="not-an-email", phone="+92 300 1112233").status_code == 422
    # An email alone still works (the mobile app and older clients send one).
    assert checkout(client, bag(client), email="only-email@example.com").status_code == 201


def test_a_guest_finds_the_order_by_phone_however_it_is_typed(client):
    order = checkout(client, bag(client), phone="+92 301 4445566").json()
    number = order["number"]
    for typed in ("+92 301 4445566", "0301 4445566", "923014445566", "0092-301-4445566"):
        found = client.get(f"{API}/orders/lookup", params={"number": number, "phone": typed})
        assert found.status_code == 200 and found.json()["number"] == number, typed
    # A single "email or phone" field sends it as `email`.
    assert client.get(f"{API}/orders/lookup", params={"number": number, "email": "0301 4445566"}).status_code == 200
    for wrong in ({"phone": "0301 4445567"}, {"phone": "4445566"}, {"email": "someone@example.com"}, {}):
        assert client.get(f"{API}/orders/lookup", params={"number": number, **wrong}).status_code == 404, wrong
    # Orders placed with an email are still found by it, and not by an empty one.
    with_email = checkout(client, bag(client), email="Lookup.Me@example.com", phone="0302 1234567").json()
    assert client.get(f"{API}/orders/lookup", params={"number": with_email["number"], "email": "lookup.me@example.com"}).status_code == 200
    assert client.get(f"{API}/orders/lookup", params={"number": number, "email": ""}).status_code == 404


def test_returns_accept_the_phone_too(client):
    order = checkout(client, bag(client), phone="0303 7778899").json()
    eligibility = client.get(f"{API}/returns/eligibility", params={"number": order["number"], "email": "+92 303 7778899"})
    assert eligibility.status_code == 200 and eligibility.json()["order_number"] == order["number"]
    assert client.get(f"{API}/returns/eligibility", params={"number": order["number"], "email": "0303 0000000"}).status_code == 404


def test_once_per_customer_counts_a_phone_as_a_customer(client, admin_headers):
    created = client.post(f"{API}/admin/discounts", headers=admin_headers, json={"code": "PHONEONCE", "kind": "percent", "value": 10, "per_customer_limit": 1})
    assert created.status_code == 201, created.text
    first = bag(client)
    client.post(f"{API}/cart/codes", headers={"X-Cart-ID": first}, json={"code": "PHONEONCE"})
    assert checkout(client, first, phone="+92 304 1231234").status_code == 201
    again = bag(client)
    client.post(f"{API}/cart/codes", headers={"X-Cart-ID": again}, json={"code": "PHONEONCE"})
    reused = checkout(client, again, phone="0304 1231234")  # same number, typed differently
    assert reused.status_code == 409 and "already used" in reused.json()["detail"]
    other = bag(client)
    client.post(f"{API}/cart/codes", headers={"X-Cart-ID": other}, json={"code": "PHONEONCE"})
    assert checkout(client, other, phone="0304 9999999").status_code == 201


def test_credit_that_belongs_to_an_email_needs_that_email(client):
    with SessionLocal() as db:
        db.add(DiscountCode(code="OWNEDCREDIT", kind="amount", value=1, owner_email="owner@example.com", usage_limit=1, active=True))
        db.commit()
    key = bag(client)
    assert client.post(f"{API}/cart/codes", headers={"X-Cart-ID": key}, json={"code": "OWNEDCREDIT"}).status_code == 200
    stranger = checkout(client, key, phone="0305 1112222")
    assert stranger.status_code == 409 and "belongs to another account" in stranger.json()["detail"]
    assert checkout(client, key, email="owner@example.com", phone="0305 1112222").status_code == 201


def test_no_email_is_attempted_for_a_phone_only_order(client, monkeypatch):
    # In production without a mailbox, sending raises; an empty address must be skipped before that point.
    monkeypatch.setattr(get_settings(), "environment", "production")
    monkeypatch.setattr(get_settings(), "smtp_host", "")
    assert services.send_email("", "Subject", "Body") is None
    assert services.send_email("   ", "Subject", "Body", channel="orders") is None
    with pytest.raises(RuntimeError):
        services.send_email("someone@example.com", "Subject", "Body")


def test_phone_only_orders_are_stored_without_an_email(client):
    number = checkout(client, bag(client), phone="0306 5556677").json()["number"]
    with SessionLocal() as db:
        order = db.query(Order).filter(Order.number == number).one()
        assert order.email == "" and order.phone == "0306 5556677"


def test_the_admin_handles_orders_without_an_email(client, admin_headers):
    number = checkout(client, bag(client), phone="0307 1212121").json()["number"]
    listed = client.get(f"{API}/admin/orders", headers=admin_headers, params={"limit": 200})
    assert listed.status_code == 200 and any(row["number"] == number and row["email"] == "" for row in listed.json())
    detail = client.get(f"{API}/admin/orders/{number}", headers=admin_headers)
    assert detail.status_code == 200 and detail.json()["phone"] == "0307 1212121"
    assert client.get(f"{API}/admin/dashboard", headers=admin_headers).status_code == 200
    exported = client.get(f"{API}/admin/orders/export.csv", headers=admin_headers)
    assert exported.status_code == 200 and number in exported.text
    status = client.patch(f"{API}/admin/orders/{number}", headers=admin_headers, json={"status": "shipped"})
    assert status.status_code == 200, status.text  # the status email is simply skipped
