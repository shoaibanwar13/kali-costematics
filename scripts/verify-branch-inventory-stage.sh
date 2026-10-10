#!/bin/sh
set -eu

# Run on the deployment host before upgrading the live Kali database.
cd /home/ubuntu/kali-store
backup_file=backups/kali-before-branches-2026-10-09.sql
stage_db=kali_phase1_check

test -s "$backup_file"
docker compose --env-file .env.production exec -T db createdb -U kali "$stage_db"
docker compose --env-file .env.production exec -T db psql -v ON_ERROR_STOP=1 -U kali -d "$stage_db" < "$backup_file" > /dev/null
docker compose --env-file .env.production run --rm --no-deps --entrypoint sh backend -c \
  'DATABASE_URL="${DATABASE_URL%/kali}/kali_phase1_check" python -c "from app.database import engine; from app.migrate import ensure_schema; ensure_schema(engine)"'

docker compose --env-file .env.production exec -T db psql -v ON_ERROR_STOP=1 -U kali -d "$stage_db" -Atc \
  "SELECT version_num FROM alembic_version; SELECT code || ':' || is_online_source FROM branches; SELECT 'variants:' || count(*) || ',stock:' || coalesce(sum(stock),0) FROM product_variants; SELECT 'main_levels:' || count(*) || ',stock:' || coalesce(sum(quantity),0) FROM inventory_levels; SELECT 'mismatches:' || count(*) FROM product_variants v LEFT JOIN inventory_levels l ON l.variant_id=v.id AND l.branch_id=(SELECT id FROM branches WHERE code='main') WHERE l.id IS NULL OR l.quantity <> v.stock;"
