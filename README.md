# Alokasi

**Version `0.1.6`** · Offline-first, mobile-first **IDR allowance & personal finance tracker** for **Android (Capacitor 7 APK)** and **PWA**.

Built around percentage-based budget envelopes, fast receipt capture from Indonesian m-banking and e-wallets, grouped payment accounts, and deep monthly insights—with **OLED True-Black** and **Light** themes and full **English / Bahasa Indonesia** (`EN` / `ID`) support.

---

## Key Features

### Percentage Allowance & Buckets Engine
- **Largest-Remainder Integer IDR Allocation:** Split your monthly, biweekly, or weekly allowance across customizable buckets (`50/30/20`, `70/20/10`, `60/20/20`, or custom splits locked to 100%) using either **Percentage (`%`)** sliders or **Nominal (`Rp`)** entry.
- **Sub-Buckets & Daily Caps:** Nest sub-categories inside any bucket and enforce optional per-bucket daily spending limits with live breach warnings.
- **Fixed-First Deductions:** Automatically deduct active monthly bills and subscriptions before splitting the remaining allowance.
- **Payday Cycle Recap & Rollover:** Close each cycle with per-bucket rollover rules (`Carry Over`, `Auto-Sweep to Savings`, `Reset`) and optional direct credit to a Savings Goal.
- **Past Cycle History Switcher:** Browse previous cycles directly from **Home** and **Insights** and jump back to the current cycle in one tap.
- **Quick Buckets Access:** Manage buckets and splits directly from **Home** (`Manage Buckets` / `Adjust`) or **Settings**.

### Ultra-Fast Logging, Share-to-Alokasi & Indonesian Receipt OCR
- **Centered `+` Quick Log Dock:** Launch Quick Log from the center of the floating glass bottom dock with a custom thumb IDR numpad (`000` + `+`), 1-tap templates, **Merchant Auto-Rules**, **Savings Goal Auto-Link**, and a left-anchored **Hashtag Magnifier Carousel**.
- **Optional `Biaya Admin` & `Biaya Parkir` Toggles:** Toggle optional admin fees (on expenses and wallet-to-wallet transfers) and parking fees (on expenses) with quick presets (`1rb`, `2.5rb`, `6.5rb` and `2rb`, `3rb`, `5rb`). Transfer admin fees deduct accurately from the source wallet while crediting the exact principal to the destination wallet.
- **Android Share-to-Alokasi (`image/*`):** Share payment screenshots directly from **BRImo, BNI/wondr, BSI/BYOND, SeaBank, BCA, Mandiri, DANA, GoPay, OVO, ShopeePay, QRIS**, or Gallery to auto-fill amount, wallet, merchant, admin fee, date, and bucket.
- **Dual OCR Engine:** Choose between 100% on-device offline **Tesseract.js** or your own official **Google Gemini Vision** API key (`generativelanguage.googleapis.com` directly, stored locally only) with automatic offline fallback.
- **Patungan Split-Bill, NLP & Voice:** Split bills equally across 2–6 people (logging your share and optionally creating an IOU for friends), parse natural-language entries (e.g. `lunch 25rb food gopay #work`), or dictate via `id-ID` speech recognition.

### Grouped Accounts, Cashflow Comparison & Alerts
- **4 Payment Method Account Groups (`Cash`, `Bank`, `E-Wallet`, `PayLater`):** View combined remaining balances per payment method on **Home** and **Activity**. Tap any group to inspect every account inside, filter Activity by account, and **1-tap copy** saved account / rekening / virtual account / phone numbers.
- **Cycle-over-Cycle Cashflow Comparison:** Track **Expenses (Pengeluaran)** and **Income (Pemasukan)** side by side with automatic percentage deltas against the previous cycle.
- **Net Liquid Balance:** Live total of `All Accounts + Open Owed to Me - Open I Owe` across Activity and Insights.
- **Low-Balance & Budget Threshold Alerts:** Highlight accounts dipping below your custom threshold and warn when non-savings buckets reach 85%+.

### Insights, Health Score & Built-In Tools
- **Monthly Health Score & Conclusions:** 100-point score across **Savings**, early-cycle-aware **Pacing**, **Bucket Adherence**, and calm-day **Habits**, paired with data-driven Monthly Conclusions and a shareable **Monthly Wrapped** summary.
- **Biaya Admin & Parkir Accumulation:** Dedicated Insights card tracking how much you spend each cycle on transfer, top-up, and parking fees (total, transaction count, and `%` of spend).
- **Visual Analytics:** Interactive SVG Spending Breakdown Donut, Daily Spending Calendar Heatmap with No-Spend markers, Bucket Burn-Rate Pace bars, 6-Month Spending & Savings Trend chart, and Top `#tags`.
- **Money Calculator & Smart Affordability / Savings Study:** Built-in IDR expression calculator (`rb` / `jt` shorthands), dining **Tax (PB1/PPN) & Discount** calculator, and **Can I Afford?** with both **Buy Now** bucket impact preview and **Save For It** multi-month savings study (compares against your real monthly savings capacity, includes a **Bucket Trim Simulator** `+5% / +10% / +15%`, and converts into a tracked Savings Goal in 1 tap).
- **Weekly & Monthly Email Reports:** 1-tap pre-filled **Email Report** (`mailto:`) & copyable summary in Insights + Sunday local reminder + optional automated background HTML emails via [email-reports.yml](.github/workflows/email-reports.yml).

### Discipline, Live FX, Security & Preferences
- **Plan Hub:** Savings Goals & Sinking Funds, Impulse-Buy Cooldown Wishlist (`24h`–`7d`), IOU Ledger, Recurring Bills, and No-Spend Day / Pace Streaks.
- **Live Travel FX Rates (`USD`, `SGD`, `MYR`, `JPY`, `EUR`, `AUD` -> `IDR`):** Fetch live rates with zero API key via `open.er-api.com` (with `api.frankfurter.dev` fallback), cached locally for offline use with an optional **Auto-Refresh Daily** toggle.
- **Universal Settings & Customization:** Reach Settings from any screen to configure **Default Quick-Log Wallet & Bucket**, **Low-Balance Warning Threshold**, **Compact vs. Full IDR Numbers**, **Activity Swipe Gestures**, **4/6-digit PIN + Biometric Unlock**, **1-Tap Privacy Blur**, tactile haptics, and micro sound rewards.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| UI & Framework | React 19, TypeScript 5.7, Vite 6, Tailwind CSS v4 |
| Local Storage | Dexie.js 4 (IndexedDB, offline-first) |
| Mobile Runtime | Capacitor 7 (Android APK, native haptics, biometrics, speech, share intent, in-app updater) |
| Receipt OCR | Tesseract.js (offline) + optional Google Gemini Vision REST API |
| Testing | Vitest 3 + `fake-indexeddb` |

---

## Local Development & Verification

```bash
npm install
npm test
npm run build
npm run dev
```

On Windows PowerShell 5.1 (without `&&`):

```powershell
npm test
if ($LASTEXITCODE -eq 0) { npm run build }
```

---

## Deployment Options ($0 Free Hosting)

### 1. Vercel (Instant PWA)
1. Push this repository to GitHub.
2. Import the repository in [Vercel](https://vercel.com) (`npm run build`, output directory `dist`).
3. Open the deployed URL on your phone in Chrome or Safari and tap **Add to Home Screen / Install App**.

### 2. Android `.apk` via GitHub Actions (No Android Studio Needed)
- Every push to `main` (or tag `v*`) triggers [android-apk.yml](.github/workflows/android-apk.yml), building a release Android `.apk` with native Biometrics, Speech Recognition, Haptics, Status Bar, Home-Screen `+ Rp` Widget, **Share-to-Alokasi**, and a **1-tap In-App APK Updater** backed by **GitHub Releases**.
- **One-Time Permanent Signing Key (enables seamless in-place updates without uninstalling):**
  1. Generate a keystore once locally (requires Java `keytool`):
     ```powershell
     keytool -genkey -v -keystore alokasi-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias alokasi
     [Convert]::ToBase64String([IO.File]::ReadAllBytes("alokasi-release.jks")) | Set-Clipboard
     ```
  2. In your GitHub repo **Settings -> Secrets and variables -> Actions**, add these 4 secrets:
     - `ANDROID_KEYSTORE_BASE64`: clipboard Base64 string
     - `ANDROID_KEYSTORE_PASSWORD`: keystore password
     - `ANDROID_KEY_ALIAS`: `alokasi`
     - `ANDROID_KEY_PASSWORD`: key password
  3. Delete `alokasi-release.jks` from your local workspace (never commit it to git).
  4. Every push to `main` now publishes a consistently signed `Alokasi-vX.Y.Z.apk` that updates cleanly over your existing install while keeping all local data intact.

### 3. Local Capacitor Android Build (Optional)
```bash
npm run cap:add:android
npm run cap:sync
npm run cap:open:android
```

---

## Optional Cloud Sync & Backups

All data stays local on your device by default. You can export full **JSON** backups (including direct **Share to Google Drive** on Android) or **CSV** transaction exports at any time, or enable optional cloud sync:

### 1. Private GitHub Gist Sync (Recommended — Free Forever)
1. On GitHub, go to **Settings -> Developer settings -> Personal access tokens -> Tokens (classic)**.
2. Click **Generate new token (classic)** and check **ONLY** the `gist` scope.
3. Open **Settings -> Cloud Sync -> GitHub Gist** in Alokasi and paste your token.
4. Tap **Push to Gist** to create/update a secret Gist (`alokasi-backup.json`) or **Pull from Gist** on another device. Sensitive tokens and API keys are stripped automatically before upload.

### 2. Optional Supabase Cloud Sync
1. Create a free project at [supabase.com](https://supabase.com).
2. Run [supabase/schema.sql](supabase/schema.sql) in the Supabase **SQL Editor**.
3. Open **Settings -> Cloud Sync -> Supabase** in Alokasi, enter your **Project URL** and **Anon Public Key** (or set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env`), and sign in.

---

## Automated Weekly & Monthly Email Reports (Optional, $0)

If you use **Private GitHub Gist Sync**, [email-reports.yml](.github/workflows/email-reports.yml) can automatically email you a formatted HTML **Weekly Report** (every Sunday 20:00 WIB) and **Monthly Report** (1st of every month 08:00 WIB):

1. Enable **2-Step Verification** on your Google account and create a **Gmail App Password** (16 characters).
2. In your GitHub repo **Settings -> Secrets and variables -> Actions**, add these 5 secrets:
   - `ALOKASI_GIST_ID`: your secret Gist ID (visible in Settings -> Cloud Sync -> GitHub Gist)
   - `ALOKASI_GIST_TOKEN`: your GitHub classic PAT with `gist` scope
   - `GMAIL_USER`: your Gmail address
   - `GMAIL_APP_PASSWORD`: your 16-character Gmail App Password
   - `REPORT_RECIPIENT_EMAIL`: destination email address
3. You can also test either report anytime from **Actions -> Scheduled Email Reports -> Run workflow**.
