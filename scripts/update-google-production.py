"""Install only the two Google web OAuth settings received on stdin as JSON.

Run on the production host. The values never appear in command arguments or output.
"""
import json
import os
from pathlib import Path
import re
import sys
import tempfile


TARGET = Path("/home/ubuntu/kali-store/.env.production")
KEYS = ("GOOGLE_WEB_CLIENT_ID", "GOOGLE_CLIENT_SECRET")


def main() -> None:
    values = json.load(sys.stdin)
    if not isinstance(values, dict) or set(values) != set(KEYS):
        raise SystemExit("Expected only the Google web client ID and secret")
    client_id = values["GOOGLE_WEB_CLIENT_ID"]
    secret = values["GOOGLE_CLIENT_SECRET"]
    if not isinstance(client_id, str) or not re.fullmatch(
        r"[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com", client_id
    ):
        raise SystemExit("Invalid Google web client ID")
    if not isinstance(secret, str) or len(secret) < 12 or any(c in secret for c in "\r\n\0"):
        raise SystemExit("Invalid Google client secret")
    if not TARGET.is_file() or TARGET.is_symlink():
        raise SystemExit("Production environment file is missing or unsafe")

    original = TARGET.read_text(encoding="utf-8").splitlines()
    written = set()
    updated = []
    for line in original:
        key = line.split("=", 1)[0].strip()
        if key in KEYS:
            if key not in written:
                updated.append(f"{key}={values[key]}")
                written.add(key)
        else:
            updated.append(line)
    for key in KEYS:
        if key not in written:
            updated.append(f"{key}={values[key]}")

    temporary_name = None
    try:
        with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=TARGET.parent, prefix=".google-env-", delete=False) as temporary:
            temporary_name = temporary.name
            os.fchmod(temporary.fileno(), 0o600)
            temporary.write("\n".join(updated) + "\n")
            temporary.flush()
            os.fsync(temporary.fileno())
        os.replace(temporary_name, TARGET)
    finally:
        if temporary_name and os.path.exists(temporary_name):
            os.unlink(temporary_name)
    print("Updated the two production Google OAuth settings.")


if __name__ == "__main__":
    main()
