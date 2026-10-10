# Kali Cosmetics UI/UX Kit

A complete, responsive ecommerce experience for a modern colour-and-skincare brand. The direction is editorial, product-led and deliberately avoids generic template patterns: asymmetric compositions, sharp information hierarchy, controlled motion, compact commerce flows and brand-specific copy are used throughout.

## What is included

- 34 connected screens across commerce, customer account, brand, editorial, support and legal journeys
- Responsive desktop, tablet and mobile layouts
- Working mobile navigation, search overlay, cart drawer, product filters, shade selection, checkout steps and shade-finder quiz
- Eight realistic sample products with reusable product-card and CSS product-art components
- Complete colour, type, spacing, button, form, commerce and accessibility foundations
- Reduced-motion support, keyboard focus states, labelled controls and semantic page structure
- No external image dependencies; the product still lifes and campaign artwork are built into the visual system

## Monorepo structure

- `app/` — Next.js storefront and all 34 frontend routes, reading every product, price, bag, order and content row from the API
- `backend/` — FastAPI commerce API + content layer, SQLite/Postgres, seed catalog and tests
- `mobile/` — React Native + Expo app covering the same 34 routes
- `worker/` — existing frontend hosting adapter

## Start locally

Requirements: Node.js 22.13 or newer for the storefront, and Python for the API.

The storefront has no hardcoded catalog or content: it needs the API running. Start the API first:

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Then, in a second terminal, start the storefront:

```bash
npm install
npm run dev
```

Set `NEXT_PUBLIC_SITE_URL` to the storefront's public origin in every deployed environment; canonical URLs, `/sitemap.xml`, `/robots.txt`, share images and structured data are built from it.

Open `http://localhost:3000`. The storefront calls `http://localhost:8000/api/v1` by default. To point it elsewhere, copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_API_URL`, then add the site's origin to `FRONTEND_ORIGINS` in `backend/.env`.

API documentation is available at `http://localhost:8000/docs`. See `backend/README.md` for endpoints, tests, and production configuration.

For a production Docker deployment where the storefront, API and media share one domain, follow [DEPLOYMENT.md](DEPLOYMENT.md). The Compose stack builds both applications, runs PostgreSQL, persists uploads and exposes only the Caddy HTTPS gateway.

### What the website does against the API

| Area | Endpoints |
| --- | --- |
| Home, header, footer | `/app/home`, `/app/config`, `/app/announcements` |
| Shop, collections, search, product | `/products`, `/products/{slug}`, `/app/banners?placement=shop_banner` |
| Bag and cart drawer | `/cart`, `/cart/items`, `/cart/merge` (guest bag is moved onto the account at sign-in) |
| Checkout | `/checkout` (cash on delivery), `/payments/intents` + Stripe Payment Element when Stripe keys are set |
| Account | `/auth/register`, `/auth/login`, `/auth/me`, `/auth/forgot-password`, `/auth/reset-password`, `/orders`, `/orders/{number}` |
| Guest order tracking | `/orders/lookup` at `/account/orders` |
| Wishlist | `/wishlist` |
| Brand, journal, stores, FAQ, policies | `/app/pages/{slug}`, `/app/journal`, `/app/stores`, `/app/faq` |
| Forms | `/contact`, `/newsletter`, `/shade-finder` |

Any other single-segment URL is looked up as a CMS page, so a page published through `/api/v1/admin/pages` is live on the website at `/{slug}` with no code change.

> The API migrates its database on startup with Alembic: an empty database is created and stamped, an older one (including a `kali.db` made before Alembic was wired in) is upgraded in place. To run migrations by hand instead: `cd backend; alembic upgrade head`.

## Admin dashboard

The store is managed at `http://localhost:3000/admin`. Sign in with an administrator account (set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `backend/.env`; the API creates or promotes that user on startup). The dashboard covers the overview, orders and shipping labels, products with variants, stock and images, customers, reviews, returns, the inbox, discount codes, gift cards, subscribers, storefront content, media, settings and an activity log of every admin change. It is not indexed by search engines.

## Going-live checklist

Everything in the codebase is built. These steps need your accounts, keys or devices:

1. **Keys in `backend/.env`**: `SECRET_KEY`, `ADMIN_EMAIL`/`ADMIN_PASSWORD`, `SMTP_*` (transactional email), `STRIPE_*` (card and wallet payments), `EASYPOST_API_KEY` (shipping labels), `ANTHROPIC_API_KEY` (AI beauty advisor), and optionally `EXPO_ACCESS_TOKEN` (push).
2. **URLs**: `PUBLIC_URL` (backend, used in emails and referral links), `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_API_URL` (website), `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_SITE_URL` (app), plus `FRONTEND_ORIGINS` and `ALLOWED_HOSTS`.
3. **Stripe wallets**: enable Apple Pay and Google Pay in the Stripe Dashboard and verify your website domain; for the iOS app, create an Apple merchant ID and add it to the Stripe plugin config.
4. **Content**: replace the sample products, ingredient lists, policies, stores and customer-facing copy (all fictional), and set the menu labels and settings in the admin.
5. **App build**: push notifications, Face ID and wallets need a development or store build (`eas build`); Expo Go covers everything else. Live camera inside the app WebView needs the website on HTTPS; photo capture works on HTTP.
6. **Background jobs**: keep `JOBS_ENABLED=true` on exactly one API process.
7. **Test on real devices**: checkout (card, cash on delivery, gift card, points), Shade Passport selfie, try-on, the advisor, push notifications, dark mode and Arabic.


## Mobile app

```powershell
cd mobile
npm install
npx expo start --lan
```

Scan the QR code with Expo Go. The app needs `mobile/.env.local` pointing at your machine's LAN IP — `localhost` on a phone means the phone. See `mobile/README.md` for the full setup, including the two firewall rules and the `ALLOWED_HOSTS` setting that otherwise makes a working API look broken.

The app renders **nothing hardcoded**: the home slider, offers, announcement bar, categories, journal, stores, FAQ, policy pages, theme colours, product artwork and every UI string come from `/api/v1/app/*` and are editable through `/api/v1/admin/*`. Cash-on-delivery checkout works end to end in Expo Go; card payment needs an EAS dev build.

## Content layer

The backend stores the merchandising content both the website and the mobile app render:

| Table | What it drives |
| --- | --- |
| `banners` | Home slider slides and the shop banner, with scheduling windows |
| `offers` | The offer carousel |
| `announcements` | The announcement bar and the marquee ticker |
| `categories` | The Face / Lips / Eyes / Skin tiles |
| `journal_articles`, `stores`, `faq_entries`, `content_pages` | Editorial, stockists, FAQs and the policy/brand pages |
| `app_settings` | Theme tokens, feature flags, commerce constants, UI strings, home rails |
| `media_assets`, `product_images` | Uploaded imagery, served from `/media` |

Change a slide's headline or colour, reorder the carousel, or upload a photo, and the app picks it up on the next refresh with no rebuild.

Build and validate:

```bash
npm run build
npm run validate:artifact
```

## Main files

- `app/ui/KaliSite.tsx` — route table, header, footer and cart drawer
- `app/ui/commerce.tsx`, `app/ui/account.tsx`, `app/ui/content.tsx` — the pages, grouped by journey
- `app/ui/shared.tsx` — product card, product art, and the loading, error and empty states
- `app/lib/api.ts` — typed client for every endpoint the website calls
- `app/lib/store.tsx` — session, bag, wishlist and config state shared across routes
- `app/globals.css` — full design system, responsive layout, product artwork and motion
- `app/page.tsx` — home route
- `app/[...slug]/page.tsx` — all connected inner routes
- `KIT-GUIDE.md` — page inventory, design tokens and customization notes

## Brand direction

Kali is positioned as an intelligent, expressive cosmetics brand: high-performance colour, skin-first formulas and no beauty rules. The system uses Kali Plum, Lacquer Red, Powder Pink and warm Ivory, balanced by an ink-black functional layer. Editorial serif display type is paired with a precise sans-serif interface type.

All sample names, policies, addresses and customer data are fictional and should be replaced before production use.
