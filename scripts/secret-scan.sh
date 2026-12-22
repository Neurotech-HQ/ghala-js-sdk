#!/usr/bin/env bash
# Fails when a tracked file holds something that looks like a real key. Run in CI on every push.
# Placeholders and the documented webhook test vector are allowed by name below.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

patterns='ghala_live_[A-Za-z0-9_]{16,}|whsec_[A-Za-z0-9_]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|npm_[A-Za-z0-9]{36}|pypi-[A-Za-z0-9_-]{50,}|gh[pousr]_[A-Za-z0-9]{36,}'
# One documented example in the API spec, and nothing else.
allowed='ghala_live_k7q2m4x4p6w3n5r6'

hits="$(git grep -nIE "$patterns" -- ':!scripts/secret-scan.sh' | grep -vE "$allowed" || true)"
if [ -n "$hits" ]; then
  echo "Something that looks like a secret is committed:" >&2
  # Print the place, never the value.
  echo "$hits" | cut -d: -f1,2 >&2
  exit 1
fi

if git ls-files | grep -E '(^|/)\.env($|\.)' | grep -vE '\.env\.example$'; then
  echo "An env file is tracked. Only .env.example may be." >&2
  exit 1
fi
echo "No secrets found."
