#!/bin/sh
# Hanya memperbarui tabel database online (tanpa deploy ulang): sh scripts/migrate.sh
set -e
cd "$(dirname "$0")/.."
npx cf d1 migrations apply "ef2a7ede-1464-422a-ae9e-1f9083fe41fe"
echo "Database sudah diperbarui."
