# Alokasi — Percentage-Based Monthly Allowance Tracker

Mobile-first, offline-first **IDR allowance & money tracker** styled with **Material Design 3 OLED True-Black** (`#000000`) and Google Material Symbols Rounded icons.

## Complete Feature Set (Phases 1–4)
- **Module A — Percentage Allowance Engine:**
  - Dynamic percentage envelopes (`50/30/20`, `70/20/10`, `60/20/20`, or custom splits locked to 100%) using Largest Remainder integer IDR allocation.
  - Nested sub-buckets, Fixed-First monthly deductions, Month-End Rollover Engine (`Carry Over`, `Auto-Sweep to Savings`, `Reset`), mid-month bucket transfers, custom payday / weekly / biweekly cycles, and Daily Safe-to-Spend.
- **Module B — Ultra-Fast Mobile Logging & Smart Input:**
  - 3-Second Quick-Add bottom sheet with custom thumb IDR numpad (`000` + `+`), 1-Tap Templates, Split Receipts, Extra Income auto-split, `#tags`, Multi-Wallet balances, and Recurring Bills.
  - Smart NLP & Voice Input (`id-ID` Speech Recognition) + Receipt Photo & OCR (on-device **Tesseract.js** or optional **Gemini Vision** API key).
- **Module C — Deep Analytics & Insights:**
  - Interactive SVG Spending Breakdown Donut, Daily Spending Calendar Heatmap with No-Spend markers, Burn-Rate Pace bars, 6-Month Spending & Savings Trend chart, Top `#tags`, and Monthly Wrapped Scorecard.
- **Module D — Discipline, Goals & Guardrails:**
  - Threshold alerts (75% / 90% / 100%+), Savings Goals & Sinking Funds, No-Spend Day & Pace Streaks, Impulse-Buy Cooldown Wishlist, and IOU Tracker.
- **Module E & F — Offline Storage, Security, FX, Cloud Sync & Delivery:**
  - 100% offline-first IndexedDB via Dexie.js (v3 schema).
  - 4/6-digit PIN Lock + WebAuthn Biometric Unlock + auto-lock timeout + 1-Tap Privacy Blur.
  - Travel FX converter (`USD`, `SGD`, `MYR`, `JPY`, `EUR`, `AUD` -> `IDR`) with editable offline rates.
  - **Private GitHub Gist Sync** (never pauses, `$0` forever, revision history) + Optional Supabase Cloud Sync.
  - Full JSON Backup/Restore + CSV export, OLED/Light/System themes, PWA + Capacitor Android `.apk` with native haptics & status bar.

---

## Local Setup & Verification

```bash
npm install
npm run test
npm run build
npm run dev
```

---

## Deployment Options ($0 Free Hosting)

### 1. Vercel (Recommended Instant PWA)
1. Push this repository to GitHub.
2. Import the repo in [Vercel](https://vercel.com) (`npm run build`, output `dist`).
3. Open the live URL on your phone in Chrome/Safari and tap **Add to Home Screen / Install App**.

### 2. GitHub Pages (Automatic)
- Push to `main` — [deploy-pages.yml](.github/workflows/deploy-pages.yml) builds with `VITE_BASE_PATH=/<repo>/` and publishes automatically.
- Make sure **Settings -> Pages -> Source** is set to **GitHub Actions** in your repository.

### 3. Android `.apk` via GitHub Actions (No Android Studio Needed)
- Every push to `main` (or tag `v*`) triggers [android-apk.yml](.github/workflows/android-apk.yml), which builds `Alokasi-debug.apk` via Capacitor + Gradle.
- Download it from the GitHub **Actions** workflow artifact (or from **Releases** when you push a `v*` tag).

### 4. Local Capacitor Android Build (Optional)
```bash
npm run cap:add:android
npm run cap:sync
npm run cap:open:android
```

---

## Cloud Sync Options (Both Optional)

### 1. Private GitHub Gist Sync (Recommended — Never Pauses, $0 Forever)
1. On GitHub, go to **Settings -> Developer settings -> Personal access tokens -> Tokens (classic)**.
2. Click **Generate new token (classic)** and check **ONLY** the `gist` scope.
3. Open **Settings -> Cloud Sync -> GitHub Gist** inside Alokasi and paste your token.
4. Tap **Push to Gist** to create/update your private secret Gist (`alokasi-backup.json`), or **Pull from Gist** on another device (with full GitHub revision history). Sensitive tokens and API keys are automatically stripped before upload.

### 2. Optional Supabase Cloud Sync
1. Create a free project at [supabase.com](https://supabase.com).
2. Run [supabase/schema.sql](supabase/schema.sql) in your Supabase **SQL Editor**.
3. Open **Settings -> Cloud Sync -> Supabase** inside Alokasi, enter your **Project URL** + **Anon Public Key** (or set `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` in `.env`), and sign in or create an account.
