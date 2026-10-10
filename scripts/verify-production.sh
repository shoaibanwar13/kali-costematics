#!/bin/sh
set -eu

cd "$(dirname "$0")/.."

compose="docker compose --env-file .env.production"

$compose ps
$compose exec -T gateway wget -qO- http://127.0.0.1:8080/healthz >/dev/null

product_count=$($compose exec -T db psql -U kali -d kali -tAc "select count(*) from products")
variant_count=$($compose exec -T db psql -U kali -d kali -tAc "select count(*) from product_variants")
media_count=$($compose exec -T backend sh -c 'find "$MEDIA_DIR" -type f | wc -l')
api_health=$($compose exec -T backend python -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8000/api/v1/health', timeout=5).read().decode())")
admin_login_status=$($compose exec -T backend python -c "import json, os, urllib.request; payload=json.dumps({'email': os.environ['ADMIN_EMAIL'], 'password': os.environ['ADMIN_PASSWORD']}).encode(); request=urllib.request.Request('http://127.0.0.1:8000/api/v1/auth/login', data=payload, headers={'Content-Type': 'application/json'}); print(urllib.request.urlopen(request, timeout=5).status)")
frontend_bytes=$($compose exec -T gateway wget -qO- http://frontend:3000/ | wc -c)
catalog_bytes=$($compose exec -T gateway wget -qO- http://backend:8000/api/v1/products | wc -c)
sample_image_bytes=$($compose exec -T gateway wget -qO- http://backend:8000/media/products/bags/saffron-arc-tote-wine.webp | wc -c)

echo "products=$product_count variants=$variant_count media_files=$media_count"
echo "api=$api_health"
echo "admin_login_status=$admin_login_status"
echo "frontend_bytes=$frontend_bytes catalog_bytes=$catalog_bytes sample_image_bytes=$sample_image_bytes"
