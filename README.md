# Alokasi — Percentage-Based Monthly Allowance Tracker

Mobile-first, offline-first **IDR allowance & money tracker** styled with **Material Design 3 OLED True-Black** (`#000000`) and Google Material Symbols Rounded icons.

## Phases 1–3 Implemented Features
- **Core Percentage Engine (Module A):**
  - Dynamic percentage envelopes (50/30/20, 70/20/10, 60/20/20, or custom splits locked to 100%) using Largest Remainder integer IDR allocation.
  - Nested sub-buckets, Fixed-First monthly deductions, Month-end Rollover Engine (`Carry Over`, `Auto-Sweep to Savings`, `Reset`), mid-month bucket transfers, custom payday / weekly / biweekly cycles, and Daily Safe-to-Spend.
- **Ultra-Fast Mobile Logging + Smart Input (Module B):**
  - 3-Second Quick-Add bottom sheet with custom thumb IDR numpad (`000` + `+`), 1-Tap Templates, Split Receipts, Extra Income auto-split, `#tags`, Multi-Wallet balances, and Recurring Bills.
  - **Smart NLP & Voice Input:** Type or speak Indonesian/English shorthand (e.g., `makan siang 25rb gopay #work`) to auto-fill amount, bucket, wallet, tags, and note.
  - **Receipt Photo & OCR:** Compress & attach receipt photos; extract total, merchant, and date via on-device offline **Tesseract.js** or optional **Gemini Vision** API key in Settings.
- **Deep Analytics & Insights (Module C):**
  - Interactive SVG Spending Breakdown Donut, Daily Spending Calendar Heatmap with No-Spend markers, Burn-Rate Pace bars, 6-Month Spending & Savings Trend chart, Top Tags, and Monthly Wrapped Scorecard.
- **Discipline, Goals & Guardrails (Module D):**
  - Threshold alerts (75% / 90% / 100%+), Savings Goals & Sinking Funds, No-Spend Day & Pace Streaks, Impulse-Buy Cooldown Wishlist, and IOU Tracker.
- **Security, Offline Storage, FX & Polish (Modules E & F):**
  - 100% offline-first IndexedDB via Dexie.js (v3 schema).
  - 4/6-digit PIN Lock + WebAuthn Biometric Unlock + auto-lock timeout + 1-Tap Privacy Blur.
  - Travel FX converter (`USD`, `SGD`, `MYR`, `JPY`, `EUR`, `AUD` -> `IDR`) with editable offline rates.
  - Full JSON Backup/Restore (v1 & v2) + CSV export, OLED/Light/System themes, and installable PWA.

## Local Setup & Verification

```bash
npm install
npm run test
npm run build
npm run dev
```

*(Note: Run `npm install` after pulling Phase 3 to install `tesseract.js`.)*
