# Kali single-domain Docker deployment

The production stack uses four containers on one private Docker network:

- `gateway`: the only public container; Caddy provides automatic HTTPS, sends `/` to Next.js and `/api/*` plus `/media/*` to FastAPI.
- `frontend`: the Next.js standalone production server.
- `backend`: FastAPI, Alembic migrations, scheduled jobs and media serving.
- `db`: PostgreSQL 17 with a persistent named volume.

The browser therefore uses one origin: `https://your-domain.example`, `https://your-domain.example/api/v1`, and `https://your-domain.example/media/...`. The backend and database ports are not published.

## First deployment

Install Docker Engine with the Compose plugin on the server, point the domain's DNS record at the server, then copy the project directory to the server. Do not copy either local `.env` file.

```sh
cp .env.production.example .env.production
chmod 600 .env.production
```

Edit `.env.production`:

- set `APP_HOST` to the hostname only, such as `shop.example.com`;
- set `PUBLIC_ORIGIN` to its public HTTPS origin, such as `https://shop.example.com`;
- when migrating from another hostname, set `EXTRA_DOMAINS` to a comma-prefixed list of the old apex and `www` hosts, `EXTRA_FRONTEND_ORIGINS` to their comma-prefixed HTTPS origins, and `EXTRA_ALLOWED_HOSTS` to their comma-prefixed hostnames. Keep these until old app builds are retired;
- optionally set `PREVIEW_HOST` to the server's public IP to allow a read-only HTTP preview before DNS changes;
- generate different random values for `POSTGRES_PASSWORD` and `SECRET_KEY`;
- set the initial admin credentials and any SMTP/payment/provider credentials being used.

Then deploy:

```sh
chmod +x scripts/deploy.sh
./scripts/deploy.sh
```

The gateway listens on ports 80 and 443 and automatically obtains and renews the TLS certificate. The domain's A/AAAA records must resolve to the server, and the server firewall or cloud security group must allow inbound TCP 80 and TCP/UDP 443.

## Verification

```sh
docker compose --env-file .env.production ps
docker compose --env-file .env.production exec -T gateway wget -qO- http://127.0.0.1:8080/healthz
curl -f -H "Host: shop.example.com" http://127.0.0.1/api/v1/health
docker compose --env-file .env.production logs --tail=100 backend frontend gateway
```

Or run the bundled checks together:

```sh
./scripts/verify-production.sh
```

Open the public domain and verify a product image, login, admin, cart and checkout flow. Configure provider callbacks on the same origin, for example Stripe at `https://your-domain.example/api/v1/payments/webhook`.

## Google sign-in (website and native app)

Set `GOOGLE_WEB_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the server's `.env.production`,
then recreate the backend:

```sh
docker compose --env-file .env.production up -d --no-build backend
```

This ID is public. Google Identity Services supplies an ID token; `/api/v1/auth/google`
verifies its signature, expiry, issuer and audience before issuing a customer session.
The website GIS token flow needs no secret; mobile browser OAuth exchanges Google's
authorization code on the server using the confidential web client secret. Never put
that secret in `EXPO_PUBLIC_*` or `NEXT_PUBLIC_*`. `/api/v1/app/config` exposes the public
ID and `flags.google_login_enabled`; both clients use this configuration for their buttons.

In the Google Cloud project owning the web client, configure:

- Web client Authorized JavaScript origins: `https://kalicosmetic.com` and
  `https://www.kalicosmetic.com` (no paths or trailing slashes). Keep the prior
  `apexionai.art` origins while old links and apps are still used.
- OAuth branding: Kali Cosmetics, domain `kalicosmetic.com`, and the store's published
  homepage, privacy policy and terms links. Check the Audience setting: test users
  must be permitted while the app is in Testing; configure public access before launch.
- Web client Authorized redirect URI:
  `https://kalicosmetic.com/api/v1/auth/google/browser/callback`. This must exactly match
  `PUBLIC_ORIGIN` plus `/api/v1/auth/google/browser/callback`. Keep
  `https://apexionai.art/api/v1/auth/google/browser/callback` authorized while
  previously installed app builds still use that domain.

The mobile app launches the phone's browser app on Android and iOS, with Google's account
picker (`prompt=select_account`). The HTTPS callback verifies cookie-bound state, Google
ID token signature/audience/nonce and verified email. It returns to `kali://login` with
a single-use code valid for two minutes. The app verifies state and exchanges that code
with its device-held PKCE verifier for the customer session. No bearer token is placed
in the deep link. Expo Router saves the return code and device verifier in secure device
storage, then redeems them from the return screen. This also works when Android restarts
the app while the browser is open. Temporary database records expire and are purged when
new logins start.
This flow does not require Android SHA-1 or separate native Google OAuth client IDs.

The Android preview and production EAS profiles use the live HTTPS store API.
Install a newly built APK to replace old tunnel/native-login builds. The `kali` scheme
needs an installed application; Google browser return is disabled in Expo Go.
Build an installable preview from `mobile/`:

```powershell
$env:EAS_NO_VCS='1'
.\node_modules\.bin\eas.cmd build --profile preview --platform android
```

Acceptance check: on `/account/login` and `/account/register`, sign in with a real
Google account; verify the customer profile and persistence after refresh. Repeat in
the installed Android APK, including canceling the picker and signing in to an existing
email account. A visible button or passing token unit tests alone does not establish
that Google Cloud origins, callback URI and confidential client credentials are configured correctly.

References: [Google web setup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid),
[native OAuth configuration](https://react-native-google-signin.github.io/docs/setting-up/get-config-file),
[Expo Google authentication](https://docs.expo.dev/guides/google-authentication/).

## Persistent data and backups

PostgreSQL data lives in `kali_postgres`; administrator uploads and all bundled catalog images live in `kali_media`. Image upgrades copy only missing bundled files, so an administrator's replacement image is not overwritten.

Before every upgrade, back up both volumes:

```sh
mkdir -p backups
docker compose --env-file .env.production exec -T db pg_dump -U kali kali > backups/kali.sql
docker run --rm -v kali-store_kali_media:/data:ro -v "$PWD/backups:/backup" alpine sh -c 'tar czf /backup/kali-media.tgz -C /data .'
```

Never run `docker compose down -v` on production unless the database and media are intentionally being destroyed.

## Updates

Copy the updated code to the same directory and run `./scripts/deploy.sh` again. Alembic migrations run before FastAPI starts; the database and media volumes remain in place.

## Admin MCP connector (AI assistant access to the admin)

The `mcp` service runs `backend/mcp_admin`: the store's admin as tools for an AI assistant such as Claude. It is
published by the gateway on the store's own address, and has its own sign-in.

- **Connector address:** `{PUBLIC_ORIGIN}/mcp` (for example `https://kalicosmetic.com/mcp`). In claude.ai:
  Settings > Connectors > Add custom connector, enter the address, then sign in on the page that opens.
- **Who can connect:** store admin (owner) accounts and staff accounts with an active role. Customer accounts are
  refused. Each person works with their own permissions; a staff member's role and branches apply.
- **Ending access:** switch the staff account off or remove its role in the admin. Their next tool call fails
  and the connection cannot renew. To end every connection at once:
  `docker compose --env-file .env.production stop mcp`, remove the `kali-store_kali_mcp` volume, start it again.
- **What it is given:** only `PUBLIC_ORIGIN` and `SECRET_KEY`. It has no database, payment or mail credentials
  and reaches the store through the backend's API.
- **Gateway paths it owns** (see `deploy/Caddyfile`): `/mcp`, `/mcp-auth/*`, `/authorize`, `/token`, `/register`,
  `/revoke`, `/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource`.

Deploy or update only this service, without touching the others:

```bash
docker compose --env-file .env.production build mcp
docker compose --env-file .env.production up -d --no-deps mcp
# only when deploy/Caddyfile changed (write the file in place so the container sees it):
docker compose --env-file .env.production exec -T gateway caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
docker compose --env-file .env.production exec -T gateway caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
```

Check it: `curl https://<host>/mcp-auth/health` answers `{"status":"ok"}`, and a `POST` to `/mcp` without a token
answers `401`. Every change made through it is recorded, with who made it, in `/data/mcp_audit.log` inside the
service's volume and in the admin's own activity log.

## Ad pixels (Meta and TikTok)

The website carries the Meta (Facebook and Instagram) pixel and the TikTok pixel once their ids are saved in the
admin: Settings > Features and store > Ad pixels. Nothing is loaded until then. Pixel ids are not secrets.

- **In the browser:** page views, product views, add to bag, checkout started, purchase, search, sign-up, wishlist
  and newsletter sign-up. Not loaded in the admin, in the pages the mobile app embeds, or in a browser that sends
  Do Not Track or Global Privacy Control. With "Ask shoppers before loading" on, not until the shopper agrees.
- **From the server:** each purchase is also reported by the backend (Meta Conversions API, TikTok Events API)
  with the order number as the event id, so the platform counts it once and still hears it when the browser
  blocks the script. This needs each platform's access token in `.env.production`:

  ```
  META_CAPI_TOKEN=<Events Manager > your pixel > Settings > Conversions API > Generate access token>
  TIKTOK_EVENTS_TOKEN=<TikTok Ads Manager > Tools > Events > your pixel > Settings > Events API > Generate access token>
  ```

  then `docker compose --env-file .env.production up -d --no-deps backend` (a restart alone does not re-read the file).
  Only orders placed on the website by a shopper whose browser had the pixels running are reported; app and POS
  sales are not. Email, phone and name leave the server as SHA-256 hashes only.
- **Catalogue feed:** `{PUBLIC_ORIGIN}/api/v1/feeds/catalog.xml` lists every product on sale, one entry per shade
  or size, with the same ids the events carry. Add it as a scheduled data feed in Meta Commerce Manager and in
  TikTok Catalog Manager (daily) to run ads that show shoppers the products they looked at.
- **Checking it:** the Ad pixels card shows what is connected and has "Send a test event from the server". Put
  the platform's test event code in the card first to watch events arrive under Test events, and clear it
  afterwards: while a test code is saved, real purchases are marked as tests.
