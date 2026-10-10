#!/bin/sh
set -eu

# Restore a fresh copy of the live database and exercise 0019 -> 0020 without
# changing the live database. Run after building the updated backend image.
cd /home/ubuntu/kali-store
backup_file=backups/kali-before-staff-2026-10-09.sql
stage_db=kali_staff_stage_20261009

test -s "$backup_file"
docker compose --env-file .env.production exec -T db createdb -U kali "$stage_db"
docker compose --env-file .env.production exec -T db psql -v ON_ERROR_STOP=1 -U kali -d "$stage_db" < "$backup_file" > /dev/null
docker compose --env-file .env.production run --rm --no-deps --entrypoint sh backend -ec '
  export DATABASE_URL="${DATABASE_URL%/kali}/kali_staff_stage_20261009"
  alembic upgrade head
  python -c "from app.database import SessionLocal; from app.rbac import seed_roles; db = SessionLocal(); seed_roles(db); db.close()"
'
docker compose --env-file .env.production exec -T db psql -v ON_ERROR_STOP=1 -U kali -d "$stage_db" -Atc \
  "SELECT version_num FROM alembic_version; SELECT 'variants:' || count(*) FROM product_variants; SELECT 'roles:' || count(*) FROM staff_roles; SELECT 'owners:' || count(*) FROM users WHERE is_admin;"
