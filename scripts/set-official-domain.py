"""Switch production's public hostname while retaining the prior app/API host."""
import os
import re
import sys
import tempfile
from pathlib import Path


def main():
    if len(sys.argv) != 4:
        raise SystemExit("Usage: set-official-domain.py ENV_FILE NEW_HOST OLD_HOST")
    path = Path(sys.argv[1]).resolve()
    new, old = sys.argv[2:]
    hostname = re.compile(r"^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$")
    if not hostname.fullmatch(new) or not hostname.fullmatch(old) or new == old:
        raise SystemExit("Provide two different DNS hostnames without schemes or paths")
    if not path.is_file() or path.name != ".env.production":
        raise SystemExit("Expected an existing .env.production file")
    updates = {
        "APP_HOST": new,
        "PUBLIC_ORIGIN": f"https://{new}",
        "EXTRA_DOMAINS": f", {old}, www.{old}",
        "EXTRA_FRONTEND_ORIGINS": f",https://{old},https://www.{old}",
        "EXTRA_ALLOWED_HOSTS": f",{old},www.{old}",
    }
    lines = path.read_text(encoding="utf-8").splitlines(keepends=True)
    seen = set()
    result = []
    for line in lines:
        key = line.split("=", 1)[0]
        if key in updates:
            if key in seen:
                raise SystemExit(f"Duplicate {key} in .env.production")
            result.append(f"{key}={updates[key]}\n")
            seen.add(key)
        else:
            result.append(line)
    for key, value in updates.items():
        if key not in seen:
            result.append(f"{key}={value}\n")
    fd, temporary = tempfile.mkstemp(prefix=".env.production.", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as stream:
            stream.writelines(result)
        os.chmod(temporary, 0o600)
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)
    print(f"Official host set to {new}; legacy app host {old} retained")


if __name__ == "__main__":
    main()
