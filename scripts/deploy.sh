#!/bin/sh
# Deploy ke Cloudflare dari laptop: sh scripts/deploy.sh
set -e
cd "$(dirname "$0")/.."
DB_ID="ef2a7ede-1464-422a-ae9e-1f9083fe41fe" # ID database tabungan-db di Cloudflare

# Coba ulang sampai 3 kali kalau koneksi ke Cloudflare putus di tengah jalan.
retry() {
	n=1
	until "$@"; do
		[ "$n" -ge 3 ] && return 1
		n=$((n + 1))
		echo "Gagal, coba lagi ($n/3)..."
		sleep 3
	done
}

npm install
# Kalau belum login, deploy pertama gagal; login dulu lalu coba sekali lagi.
npm run deploy || { npx cf auth login && npm run deploy; }
echo "Menerapkan migrasi database"
retry npx cf d1 migrations apply "$DB_ID"
echo "Selesai. Buka https://tabungan.ryoodesign.com"
