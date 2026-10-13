import asyncio
import logging
from contextlib import asynccontextmanager, suppress
from collections import defaultdict, deque
from pathlib import Path
from time import time

from fastapi import FastAPI
from starlette.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi import Request
from fastapi.staticfiles import StaticFiles
from starlette.responses import JSONResponse

from .admin import admin_router
from .analytics import analytics_router
from .account import account_router
from .advisor import advisor_router
from .beauty import beauty_router
from .branches import branches_router
from .pos import pos_router
from .pos_scanner import scanner_router
from .pos_operations import operations_router
from .loyalty import loyalty_router
from .notifications import notifications_router
from .retention import retention_router, run_all
from .api import router
from .content import content_router
from .dashboard import dashboard_router
from .ai_tryon import ai_tryon_router
from .google_auth import google_router
from .google_browser import browser_google_router
from .inventory import ensure_all_levels
from .purchases import purchases_router
from .privacy import privacy_router
from .reports import reports_router
from .promotions import promotions_router
from .reviews import reviews_router
from .search import search_router
from .skin import skin_router
from .whatsapp import whatsapp_router
from .authenticity import authenticity_router
from .minis import minis_router
from .marketing import marketing_router
from .config import get_settings
from .database import SessionLocal, engine
from .models import AdminAction
from .security import decode_token
from .migrate import ensure_schema
from .seed import seed_admin, seed_brands, seed_content, seed_products, seed_system_products
from .rbac import seed_roles
from .staff import invitation_router, staff_router


def run_jobs_once() -> dict:
    with SessionLocal() as db:
        return run_all(db)


async def job_loop(interval_minutes: int) -> None:
    """Runs cart recovery and Ritual reminders on a timer. With several API processes, enable jobs on
    one only (JOBS_ENABLED=false elsewhere); the jobs are idempotent but would race to send."""
    log = logging.getLogger("kali.jobs")
    while True:
        await asyncio.sleep(interval_minutes * 60)
        try:
            log.info("jobs: %s", await run_in_threadpool(run_jobs_once))
        except Exception:
            log.exception("job run failed")


@asynccontextmanager
async def lifespan(_: FastAPI):
    ensure_schema(engine)
    with SessionLocal() as db:
        seed_products(db)
        seed_brands(db)
        seed_system_products(db)
        seed_content(db)
        seed_admin(db)
        ensure_all_levels(db)
        seed_roles(db)
    settings = get_settings()
    task = asyncio.create_task(job_loop(settings.jobs_interval_minutes)) if settings.jobs_enabled else None
    yield
    if task:
        task.cancel()
        with suppress(asyncio.CancelledError): await task


settings = get_settings()
hosts = settings.host_list
if settings.environment == "production" and "*" in hosts:
    raise RuntimeError("ALLOWED_HOSTS must list exact hosts in production")
media_root = Path(settings.media_dir)
media_root.mkdir(parents=True, exist_ok=True)

app = FastAPI(title=settings.app_name, version="1.0.0", description="Commerce API for the Kali Cosmetics frontend.", lifespan=lifespan)
# X-Total-Count must be exposed or browsers hide it from the admin dashboard's pagination.
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins, allow_credentials=True, allow_methods=["*"], allow_headers=["*"],
                   expose_headers=["X-Total-Count"])
app.add_middleware(TrustedHostMiddleware, allowed_hosts=hosts)

requests_by_ip: dict[str, deque] = defaultdict(deque)


AUDITED_METHODS = {"POST", "PUT", "PATCH", "DELETE"}


def record_admin_action(request: Request, status_code: int) -> None:
    """Writes the audit row for an admin write. Failed auth (401/403) is logged too: it is useful to
    see attempts. Never lets an audit failure break the response."""
    try:
        user_id = None
        header = request.headers.get("authorization", "")
        if header.lower().startswith("bearer "):
            try: user_id = decode_token(header[7:])
            except Exception: user_id = None
        path = request.url.path + (f"?{request.url.query}" if request.url.query else "")
        with SessionLocal() as db:
            db.add(AdminAction(user_id=user_id, method=request.method, path=path[:300], status_code=status_code,
                               source=(request.headers.get("x-admin-source") or "")[:40] or None))
            db.commit()
    except Exception:
        pass


@app.middleware("http")
async def security_middleware(request: Request, call_next):
    static = request.url.path.startswith("/media")
    # The catalogue feed's JPEG copies of those same pictures are fetched in bulk by the ad platforms, like /media.
    if not static and not request.url.path.startswith(f"{settings.api_prefix}/feeds/images/"):
        now = time(); key = request.client.host if request.client else "unknown"; bucket = requests_by_ip[key]
        while bucket and bucket[0] < now - 60: bucket.popleft()
        if len(bucket) >= settings.rate_limit_per_minute:
            return JSONResponse({"detail": "Rate limit exceeded"}, status_code=429, headers={"Retry-After": "60"})
        bucket.append(now)
    response = await call_next(request)
    if request.method in AUDITED_METHODS and "/admin/" in request.url.path and response.status_code < 500:
        await run_in_threadpool(record_admin_action, request, response.status_code)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    if static: response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
    if settings.environment == "production": response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response
app.mount("/media", StaticFiles(directory=media_root), name="media")
app.include_router(router, prefix=settings.api_prefix)
app.include_router(content_router, prefix=settings.api_prefix)
app.include_router(analytics_router, prefix=settings.api_prefix)
app.include_router(search_router, prefix=settings.api_prefix)
app.include_router(promotions_router, prefix=settings.api_prefix)
app.include_router(account_router, prefix=settings.api_prefix)
app.include_router(google_router, prefix=settings.api_prefix)
app.include_router(browser_google_router, prefix=settings.api_prefix)
app.include_router(purchases_router, prefix=settings.api_prefix)
app.include_router(ai_tryon_router, prefix=settings.api_prefix)
app.include_router(reviews_router, prefix=settings.api_prefix)
app.include_router(beauty_router, prefix=settings.api_prefix)
app.include_router(skin_router, prefix=settings.api_prefix)
app.include_router(whatsapp_router, prefix=settings.api_prefix)
app.include_router(authenticity_router, prefix=settings.api_prefix)
app.include_router(minis_router, prefix=settings.api_prefix)
app.include_router(marketing_router, prefix=settings.api_prefix)
app.include_router(advisor_router, prefix=settings.api_prefix)
app.include_router(loyalty_router, prefix=settings.api_prefix)
app.include_router(retention_router, prefix=settings.api_prefix)
app.include_router(notifications_router, prefix=settings.api_prefix)
app.include_router(dashboard_router, prefix=settings.api_prefix)
app.include_router(admin_router, prefix=settings.api_prefix)
app.include_router(branches_router, prefix=settings.api_prefix)
app.include_router(pos_router, prefix=settings.api_prefix)
app.include_router(scanner_router, prefix=settings.api_prefix)
app.include_router(operations_router, prefix=settings.api_prefix)
app.include_router(staff_router, prefix=settings.api_prefix)
app.include_router(invitation_router, prefix=settings.api_prefix)
app.include_router(privacy_router, prefix=settings.api_prefix)
app.include_router(reports_router, prefix=settings.api_prefix)


@app.get("/", include_in_schema=False)
def root():
    return {"name": settings.app_name, "docs": "/docs", "health": f"{settings.api_prefix}/health"}
