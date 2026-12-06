"""Creates a developer signing key for .nxvapp packages (ECDSA P-256, docs/NXVAPP_FORMAT.md "Signing").

Usage:
  python tools/nxvapp_keygen.py [key.pem] [--force]
  python tools/nxvapp_keygen.py --show key.pem       print the fingerprint and public key of an existing key

Keep key.pem private and backed up: every update of your apps must be signed with the same key, or Nexvyn OS warns
users that the publisher changed. Sign with: python tools/nxvapp_pack.py MyApp.nxvapp --sign key.pem
"""
import argparse
import base64
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import nxvsign  # noqa: E402


def show(d):
    pub = nxvsign.pub_bytes(nxvsign.mul(d))
    print("fingerprint: " + nxvsign.fingerprint(pub))
    print("public key:  " + base64.b64encode(pub).decode())


def main():
    ap = argparse.ArgumentParser(description="Create an ECDSA P-256 key for signing .nxvapp packages.")
    ap.add_argument("key", nargs="?", default="nxvapp-key.pem")
    ap.add_argument("--force", action="store_true", help="overwrite an existing key file")
    ap.add_argument("--show", action="store_true", help="only print the fingerprint of an existing key")
    a = ap.parse_args()
    if a.show:
        try:
            with open(a.key, encoding="ascii") as f:
                show(nxvsign.key_from_pem(f.read()))
        except (OSError, ValueError) as e:
            print("error: %s" % e, file=sys.stderr)
            sys.exit(1)
        return
    if os.path.exists(a.key) and not a.force:
        print("error: %s exists (use --force to replace it - apps signed with it can then no longer be updated "
              "without a warning)" % a.key, file=sys.stderr)
        sys.exit(1)
    d = nxvsign.new_key()
    pem = nxvsign.key_to_pem(d)
    fd = os.open(a.key, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="ascii") as f:
        f.write(pem)
    print("wrote " + a.key + " (keep it private and backed up)")
    show(d)


if __name__ == "__main__":
    main()
