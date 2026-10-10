"""Run online-vs-POS last-unit races in a throwaway PostgreSQL database.

Run inside Kali's backend container. It creates and drops only its own random
temporary database, leaving the live catalog and orders untouched.
"""
import os
import secrets
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import psycopg
from fastapi import HTTPException
from psycopg import sql
from sqlalchemy.engine import make_url


live_url = make_url(os.environ["DATABASE_URL"])
temporary_name = "kali_pos_race_" + secrets.token_hex(5)
admin_url = live_url.set(drivername="postgresql", database="postgres").render_as_string(hide_password=False)
with psycopg.connect(admin_url, autocommit=True) as admin:
    admin.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(temporary_name)))

try:
    os.environ["DATABASE_URL"] = live_url.set(database=temporary_name).render_as_string(hide_password=False)
    from app.database import SessionLocal, engine
    from app.inventory import change_stock, ensure_variant_levels, main_branch, take_online_stock
    from app.migrate import ensure_schema
    from app.models import InventoryLevel, Product, ProductVariant

    ensure_schema(engine)
    with SessionLocal() as db:
        product = Product(slug="race-only", name="Race test only", description="Inactive isolated test",
                          product_type="Test", price_cents=100, tone="ink", shape="jar", category="Test",
                          active=False)
        variant = ProductVariant(sku="RACE-ONLY-01", name="Test shade", stock=1, active=False)
        product.variants.append(variant)
        db.add(product)
        db.flush()
        ensure_variant_levels(db, variant)
        branch_id, variant_id = main_branch(db).id, variant.id
        db.commit()

    for attempt in range(20):
        barrier = Barrier(2)

        def online():
            with SessionLocal() as db:
                variant = db.get(ProductVariant, variant_id)
                barrier.wait(timeout=10)
                try:
                    take_online_stock(db, variant, 1, order_number=f"RACE-{attempt}")
                    db.commit()
                    return "sold"
                except HTTPException as exc:
                    db.rollback()
                    return exc.status_code

        def counter():
            with SessionLocal() as db:
                barrier.wait(timeout=10)
                try:
                    change_stock(db, variant_id, branch_id, delta=-1, reason="pos_sale",
                                 reference=f"RACE-{attempt}")
                    db.commit()
                    return "sold"
                except HTTPException as exc:
                    db.rollback()
                    return exc.status_code

        with ThreadPoolExecutor(max_workers=2) as pool:
            first, second = pool.submit(online), pool.submit(counter)
            outcome = sorted((first.result(timeout=20), second.result(timeout=20)), key=str)
        assert outcome == [409, "sold"], (attempt, outcome)
        with SessionLocal() as db:
            stock = db.get(ProductVariant, variant_id).stock
            level = db.query(InventoryLevel).filter_by(variant_id=variant_id, branch_id=branch_id).one().quantity
            assert stock == level == 0, (attempt, stock, level)
            change_stock(db, variant_id, branch_id, stock=1, reason="recount", note="Isolated race reset")
            db.commit()
    print("20 simultaneous online/POS last-unit races passed: exactly one sale each, no negative or divergent stock")
finally:
    if "engine" in globals():
        engine.dispose()
    with psycopg.connect(admin_url, autocommit=True) as admin:
        admin.execute(sql.SQL("DROP DATABASE {} WITH (FORCE)").format(sql.Identifier(temporary_name)))
