"""Send one plain test email from the running production backend.

Run inside the backend container with the recipient as argv[1]. Never prints
SMTP credentials or an invitation token.
"""
import sys

from app.config import get_settings
from app.services import send_email


if len(sys.argv) != 2 or "@" not in sys.argv[1]:
    raise SystemExit("A recipient email address is required")
settings = get_settings()
if settings.environment != "production" or not settings.smtp_host:
    raise SystemExit("Production SMTP is not configured")
try:
    send_email(sys.argv[1], "Kali Cosmetics production email test",
               "This is a one-time test of Kali Cosmetics production email delivery. No action is needed.")
except Exception as exc:
    raise SystemExit(f"SMTP test failed: {type(exc).__name__}") from None
print("Production SMTP accepted one test message")
