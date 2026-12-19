#!/usr/bin/env bash
# Fails when likely secrets are tracked by git. Run from anywhere inside the repo.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
fail=0
if git ls-files | grep -E '(^|/)\.env($|\.)' | grep -v '\.env\.example$' >/dev/null; then echo "tracked .env file"; fail=1; fi
if git grep -nE 'AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}' -- . ':!scripts/secret_scan.sh' >/dev/null; then echo "AWS access key id pattern found"; fail=1; fi
if git grep -niE 'aws_secret_access_key[[:space:]]*[=:][[:space:]]*[A-Za-z0-9/+]{30,}' -- . ':!scripts/secret_scan.sh' >/dev/null; then echo "AWS secret key assignment found"; fail=1; fi
if git grep -nE -- '-----BEGIN ([A-Z]+ )?PRIVATE KEY-----' -- . ':!scripts/secret_scan.sh' >/dev/null; then echo "private key found"; fail=1; fi
if [ "$fail" -ne 0 ]; then echo "SECRET SCAN FAIL"; exit 1; fi
echo "SECRET SCAN PASS"
