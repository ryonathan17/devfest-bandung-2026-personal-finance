#!/bin/sh
# Push project ini ke GitHub: sh scripts/push-github.sh
set -e
cd "$(dirname "$0")/.."
REPO="https://github.com/ryonathan17/devfest-bandung-2026-personal-finance.git"
[ -d .git ] || git init -b main
# Pengaman: jangan pernah ikutkan .env (berisi email) ke git.
git rm -r --cached --quiet .env 2>/dev/null || true
git add -A
if git diff --cached --name-only | grep -qx ".env"; then echo "Berhenti: .env ikut ter-stage." >&2; exit 1; fi
git commit -m "Tabungan: couple personal finance PWA" || echo "Tidak ada perubahan baru untuk di-commit."
git remote get-url origin >/dev/null 2>&1 && git remote set-url origin "$REPO" || git remote add origin "$REPO"
git branch -M main
git push -u origin main
echo "Selesai: https://github.com/ryonathan17/devfest-bandung-2026-personal-finance"
