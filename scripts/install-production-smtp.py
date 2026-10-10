"""Install SMTP-only dotenv entries from stdin on the Kali deployment host.

Run from /home/ubuntu/kali-store. Never print credential values. The caller is
responsible for supplying only the SMTP_* lines from a trusted local env file.
"""
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path


ROOT = Path("/home/ubuntu/kali-store")
TARGET = ROOT / ".env.production"
BACKUP = ROOT / "backups" / "env-before-smtp-2026-10-09"
KEYS = {"SMTP_HOST", "SMTP_PORT", "SMTP_USERNAME", "SMTP_PASSWORD", "SMTP_FROM"}
REQUIRED = {"SMTP_HOST", "SMTP_USERNAME", "SMTP_PASSWORD", "SMTP_FROM"}

if Path.cwd().resolve() != ROOT or not TARGET.is_file() or TARGET.is_symlink():
    raise SystemExit("Refusing to modify an unexpected production environment file")

updates = {}
for raw in sys.stdin:
    line = raw.rstrip("\r\n")
    match = re.fullmatch(r"(SMTP_[A-Z_]+)=(.*)", line)
    if match and match.group(1) in KEYS and match.group(2).strip():
        updates[match.group(1)] = line
if not REQUIRED.issubset(updates):
    raise SystemExit("The local SMTP settings are incomplete; production was not changed")

prior = TARGET.read_text(encoding="utf-8").splitlines()
merged = [line for line in prior if not re.match(r"^SMTP_[A-Z_]+=", line)]
merged.extend(updates[key] for key in sorted(updates))
content = "\n".join(merged) + "\n"

fd, temp_name = tempfile.mkstemp(prefix=".env.smtp-", dir=ROOT)
try:
    os.chmod(temp_name, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as stream:
        stream.write(content)
    subprocess.run(["docker", "compose", "--env-file", temp_name, "config", "--quiet"],
                   cwd=ROOT, check=True, stdout=subprocess.DEVNULL)
    with BACKUP.open("xb") as stream:
        stream.write(TARGET.read_bytes())
    BACKUP.chmod(0o600)
    os.replace(temp_name, TARGET)
    print("SMTP settings installed; credential values hidden. Previous environment backed up.")
finally:
    Path(temp_name).unlink(missing_ok=True)
