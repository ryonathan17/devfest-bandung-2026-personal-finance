# Tabungan — Couple Personal Finance

A mobile-first personal finance PWA for couples (Ryo & Listi): one shared balance on the home screen, quick ways to log money in seconds, and a savings goal that stays connected to the real wallet balance. Built on the Cloudflare free tier (Workers, D1, R2, Email Sending).

**Live:** https://tabungan.ryoodesign.com (sign-in is limited to the two of us)

<p align="center">
  <img src="screenshot-iphone-17-bezel.png" alt="Tabungan home screen on iPhone 17" width="320">
</p>

## Highlights

- **One number on Home** — The total of all shared wallets, front and center, with an animated counter, a privacy mask, and this month's net change.
- **Swipe to log** — Swipe the number down for an expense, up for income, left for a QRIS payment, right for a transfer. QRIS is treated as a payment method, so the money still leaves the wallet you scanned with, and each phone remembers its last QRIS wallet.
- **Fast capture** — Type it like a chat (`bakso 22rb qris`), use voice, scan a receipt (OCR runs on the phone), shake to open the keypad, or log from Siri via Shortcuts.
- **Made for two** — Every transaction shows who logged it, filters per person, a spending split, and celebrations when you both like the same option.
- **Plans** — Monthly category budgets, savings goals, and recurring bills or income that post themselves when due.
- **Big goal tracker** — Budget per category, vendor candidates with photos, links, notes and likes, payments that update "still short by" automatically, and an inspiration board. Photos are compressed to WebP on the phone before upload.
- **Private by default** — Email one-time code sign-in for an allowlist of two addresses, optional Face ID / fingerprint lock, CSV export.

## Tech stack

- React + TypeScript (Vite) as an installable PWA
- Cloudflare Workers + [Hono](https://hono.dev) API
- D1 (SQLite) for data, R2 for photos, Cloudflare Email Sending for sign-in codes
- Tesseract.js for on-device receipt OCR, `@jsquash/webp` for WebP encoding on Safari

## Running locally

Requires Node.js 22+.

```sh
npm install
npm run dev          # http://127.0.0.1:8788
npm run db:local     # in a second terminal, once: creates the local tables
```

In local mode the sign-in code is shown on screen instead of being emailed.

## Deploying

1. Copy `.env.example` to `.env` and fill in the two allowed emails and the sender address. `.env` stays out of git.
2. Enable Cloudflare Email Sending for the sender's domain. On the free plan, codes can only go to verified destination addresses (Email Routing › Destination addresses).
3. Run `sh scripts/deploy.sh`. It signs in to Cloudflare if needed, deploys, and applies database migrations. The D1 database and R2 bucket are created on the first deploy.

`sh scripts/migrate.sh` applies migrations only. Update `DB_ID` in both scripts and `domains` in `cloudflare.config.ts` for your own account.

## Project structure

- `src/worker/index.ts` — API (`/api/*`): email-code auth, sessions, transactions, wallets, budgets, goals, recurring, vendors, photos, Siri endpoint
- `src/app/` — React app: `lib.ts` (API, cache, router, formatting, WebP compression, app lock), `ui.tsx` (components), `screens/` (Home, Catat, Riwayat, Rencana, Nikah, Pengaturan)
- `src/shared/parse.ts` — quick-entry and receipt parsers shared by the app and the Siri endpoint
- `migrations/` — D1 schema
- `public/` — PWA manifest, service worker, icons, security headers
- `screenshot-iphone-17.png` — iPhone 17 screen capture (1206 × 2622 px)
- `screenshot-iphone-17-bezel.png` — Framed iPhone 17 bezel render (1302 × 2718 px)
