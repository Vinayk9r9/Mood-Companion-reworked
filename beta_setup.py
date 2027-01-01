"""Create individual, high-entropy tester credentials (never commit this file)."""
import argparse
import hashlib
import json
import re
import secrets
from pathlib import Path
from urllib.parse import urlsplit

CONFIG = Path(__file__).with_name("beta-config.json")
NAME = re.compile(r"[A-Za-z0-9_-]{1,32}")


def validate_origin(value):
    parsed = urlsplit(value)
    if (parsed.scheme != "https" or not parsed.hostname
            or not parsed.hostname.endswith(".devtunnels.ms")
            or parsed.netloc != parsed.hostname or parsed.path not in ("", "/")
            or parsed.query or parsed.fragment):
        raise ValueError("Use the HTTPS Forwarded Address from VS Code (devtunnels.ms).")
    return "https://" + parsed.hostname


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--origin", required=True)
    parser.add_argument("--tester", action="append", required=True)
    args = parser.parse_args()
    try:
        origin = validate_origin(args.origin)
    except ValueError as exc:
        parser.error(str(exc))
    if (not 1 <= len(args.tester) <= 5 or len(set(args.tester)) != len(args.tester)
            or not all(NAME.fullmatch(name) for name in args.tester)):
        parser.error("Use 1–5 different tester names (letters, digits, underscores, hyphens).")
    passwords = {name: secrets.token_urlsafe(24) for name in args.tester}
    config = {"origin": origin, "testers": {
        name: hashlib.sha256(password.encode()).hexdigest()
        for name, password in passwords.items()
    }}
    try:
        with CONFIG.open("x", encoding="utf-8") as file:
            json.dump(config, file, indent=2)
    except FileExistsError:
        parser.error("beta-config.json already exists. Stop beta server, remove it to revoke all credentials, then rerun.")
    print("Share each tester's username and password privately. Passwords are shown only once.")
    for name, password in passwords.items():
        print(f"{name}: {password}")


if __name__ == "__main__":
    main()
