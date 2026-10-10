#!/bin/sh
set -eu

cd "$(dirname "$0")/.."

if [ ! -f .env.production ]; then
  echo "Missing .env.production. Copy .env.production.example and fill in production values." >&2
  exit 1
fi

docker compose --env-file .env.production config --quiet
docker compose --env-file .env.production build --pull
docker compose --env-file .env.production up -d --remove-orphans
docker compose --env-file .env.production ps

echo "Waiting for the gateway health endpoint..."
attempts=0
until docker compose --env-file .env.production exec -T gateway wget -qO- http://127.0.0.1:8080/healthz >/dev/null 2>&1; do
  attempts=$((attempts + 1))
  if [ "$attempts" -ge 30 ]; then
    echo "Deployment started but health verification timed out. Check: docker compose --env-file .env.production logs" >&2
    exit 1
  fi
  sleep 2
done
echo "Kali gateway is healthy."
