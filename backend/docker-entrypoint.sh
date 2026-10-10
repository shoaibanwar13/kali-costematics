#!/bin/sh
set -eu

media_dir="${MEDIA_DIR:-/app/media}"
mkdir -p "$media_dir"

# -n keeps administrator uploads and replacements authoritative across image upgrades.
if [ -d /opt/kali-seed-media ]; then
  cp -a -n /opt/kali-seed-media/. "$media_dir"/
fi

python -c 'from app.database import engine; from app.migrate import ensure_schema; ensure_schema(engine)'

exec uvicorn app.main:app \
  --host 0.0.0.0 \
  --port 8000 \
  --proxy-headers \
  --forwarded-allow-ips="${TRUSTED_PROXY_IPS:-127.0.0.1}"
