import fs from "node:fs";

const GIST_ID = (process.env.ALOKASI_GIST_ID || "").trim();
const GIST_TOKEN = (process.env.ALOKASI_GIST_TOKEN || "").trim();
const REPORT_TYPE = (process.env.REPORT_TYPE || "weekly").trim().toLowerCase();

if (!GIST_ID || !GIST_TOKEN) {
  console.log("[email-report] ALOKASI_GIST_ID or ALOKASI_GIST_TOKEN not configured; skipping.");
  process.exit(0);
}

const idrFormatter = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
function formatIDR(amount) {
  const rounded = Math.round(Number.isFinite(amount) ? amount : 0);
  const sign = rounded < 0 ? "-" : "";
  return `${sign}Rp ${idrFormatter.format(Math.abs(rounded))}`;
}

function toISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDays(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function formatShortDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getFees(tx) {
  const admin = typeof tx.adminFee === "number" && tx.adminFee > 0 ? Math.round(tx.adminFee) : 0;
  const parking =
    tx.type === "expense" && typeof tx.parkingFee === "number" && tx.parkingFee > 0
      ? Math.round(tx.parkingFee)
      : 0;
  return { admin, parking, total: admin + parking };
}

async function fetchBackupFromGist() {
  const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(GIST_ID)}`, {
    headers: {
      Authorization: `Bearer ${GIST_TOKEN}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "Alokasi-Email-Reports",
    },
  });
  if (!res.ok) {
    throw new Error(`GitHub Gist fetch failed (HTTP ${res.status})`);
  }
  const gist = await res.json();
  const file =
    gist.files?.["alokasi-backup.json"] ||
    Object.values(gist.files || {}).find((f) => f && f.filename?.endsWith(".json"));
  if (!file) {
    throw new Error("No alokasi-backup.json found in Gist");
  }
  let raw = file.content || "";
  if (file.truncated && file.raw_url) {
    const rawRes = await fetch(file.raw_url, {
      headers: { Authorization: `Bearer ${GIST_TOKEN}` },
    });
    if (!rawRes.ok) throw new Error(`Failed to fetch full Gist file (HTTP ${rawRes.status})`);
    raw = await rawRes.text();
  }
  return JSON.parse(raw);
}

function summarizeWindow(transactions, startISO, endISO, bucketMap) {
  let expense = 0;
  let income = 0;
  let adminFee = 0;
  let parkingFee = 0;
  let txCount = 0;
  const byBucket = new Map();

  for (const tx of transactions) {
    if (!tx.date || tx.date < startISO || tx.date > endISO) continue;
    const fees = getFees(tx);
    if (tx.type === "expense") {
      const amt = Math.max(0, Math.round(tx.amount || 0)) + fees.total;
      expense += amt;
      adminFee += fees.admin;
      parkingFee += fees.parking;
      txCount += 1;
      if (Array.isArray(tx.splits) && tx.splits.length > 0) {
        tx.splits.forEach((s, idx) => {
          const sAmt = Math.max(0, Math.round(s.amount || 0)) + (idx === 0 ? fees.total : 0);
          byBucket.set(s.bucketId, (byBucket.get(s.bucketId) || 0) + sAmt);
        });
      } else if (tx.bucketId) {
        byBucket.set(tx.bucketId, (byBucket.get(tx.bucketId) || 0) + amt);
      }
    } else if (tx.type === "extra_income") {
      income += Math.max(0, Math.round(tx.amount || 0));
    } else if (tx.type === "wallet_transfer") {
      adminFee += fees.admin;
    }
  }

  const topBuckets = [...byBucket.entries()]
    .map(([id, spent]) => ({
      name: bucketMap.get(id) || "Other",
      spent,
      pct: expense > 0 ? Math.round((spent / expense) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.spent - a.spent);

  return {
    expense,
    income,
    adminFee,
    parkingFee,
    combinedFees: adminFee + parkingFee,
    txCount,
    topBuckets,
  };
}

function computeNetLiquid(wallets, transactions, ious) {
  const bal = new Map();
  for (const w of wallets) {
    bal.set(w.id, Math.round(w.initialBalance || 0));
  }
  for (const tx of transactions) {
    const amt = Math.max(0, Math.round(tx.amount || 0));
    const fees = getFees(tx);
    if (tx.type === "expense") {
      bal.set(tx.walletId, (bal.get(tx.walletId) || 0) - amt - fees.total);
    } else if (tx.type === "extra_income") {
      bal.set(tx.walletId, (bal.get(tx.walletId) || 0) + amt);
    } else if (tx.type === "wallet_transfer") {
      bal.set(tx.walletId, (bal.get(tx.walletId) || 0) - amt - fees.admin);
      if (tx.toWalletId) {
        bal.set(tx.toWalletId, (bal.get(tx.toWalletId) || 0) + amt);
      }
    }
  }

  let walletsTotal = 0;
  for (const v of bal.values()) walletsTotal += v;

  let owedToMe = 0;
  let iOwe = 0;
  for (const iou of ious || []) {
    if (iou.status !== "open") continue;
    const amt = Math.max(0, Math.round(iou.amount || 0));
    if (iou.direction === "owed_to_me") owedToMe += amt;
    else if (iou.direction === "i_owe") iOwe += amt;
  }

  return {
    walletsTotal,
    owedToMe,
    iOwe,
    netLiquid: walletsTotal + owedToMe - iOwe,
  };
}

function formatDeltaBadge(current, prev, lowerIsBetter) {
  if (prev <= 0) {
    return { text: "No previous period baseline", color: "#64748B" };
  }
  const pct = Math.round(((current - prev) / prev) * 1000) / 10;
  const sign = pct > 0 ? "+" : "";
  const good = lowerIsBetter ? pct < 0 : pct > 0;
  const color = pct === 0 ? "#64748B" : good ? "#059669" : "#DC2626";
  return { text: `${sign}${pct}% vs previous period`, color };
}

async function main() {
  const backup = await fetchBackupFromGist();
  const data = backup?.data || {};
  const transactions = Array.isArray(data.transactions) ? data.transactions : [];
  const buckets = Array.isArray(data.buckets) ? data.buckets : [];
  const wallets = Array.isArray(data.wallets) ? data.wallets : [];
  const ious = Array.isArray(data.ious) ? data.ious : [];
  const bucketMap = new Map(buckets.map((b) => [b.id, b.name]));

  // Shift UTC to WIB (UTC+7) so Sunday/1st-of-month boundaries match Indonesia local time
  const nowUtc = new Date();
  const now = new Date(nowUtc.getTime() + 7 * 60 * 60 * 1000);

  let startISO;
  let endISO;
  let prevStartISO;
  let prevEndISO;
  let title;
  let daysInWindow;

  if (REPORT_TYPE === "monthly") {
    const prevMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0);
    const prevMonthStart = new Date(prevMonthEnd.getFullYear(), prevMonthEnd.getMonth(), 1);
    const priorMonthEnd = new Date(prevMonthStart.getFullYear(), prevMonthStart.getMonth(), 0);
    const priorMonthStart = new Date(priorMonthEnd.getFullYear(), priorMonthEnd.getMonth(), 1);

    startISO = toISO(prevMonthStart);
    endISO = toISO(prevMonthEnd);
    prevStartISO = toISO(priorMonthStart);
    prevEndISO = toISO(priorMonthEnd);
    daysInWindow = prevMonthEnd.getDate();
    title = `Alokasi Monthly Report (${prevMonthStart.toLocaleDateString("en-GB", {
      month: "long",
      year: "numeric",
    })})`;
  } else {
    endISO = toISO(now);
    startISO = toISO(addDays(now, -6));
    prevEndISO = toISO(addDays(now, -7));
    prevStartISO = toISO(addDays(now, -13));
    daysInWindow = 7;
    title = `Alokasi Weekly Report (${formatShortDate(startISO)} - ${formatShortDate(endISO)})`;
  }

  const cur = summarizeWindow(transactions, startISO, endISO, bucketMap);
  const prev = summarizeWindow(transactions, prevStartISO, prevEndISO, bucketMap);
  const net = computeNetLiquid(wallets, transactions, ious);
  const expDelta = formatDeltaBadge(cur.expense, prev.expense, true);
  const incDelta = formatDeltaBadge(cur.income, prev.income, false);
  const dailyAvg = Math.round(cur.expense / Math.max(1, daysInWindow));

  const bucketRowsHtml =
    cur.topBuckets.length === 0
      ? `<tr><td colspan="2" style="padding:10px 0;color:#64748B;font-size:13px;">No expenses recorded in this period.</td></tr>`
      : cur.topBuckets
          .map(
            (b) => `
          <tr>
            <td style="padding:8px 0;border-bottom:1px solid #E5E7EB;font-size:13px;color:#0F172A;font-weight:600;">${escapeHtml(
              b.name
            )}</td>
            <td style="padding:8px 0;border-bottom:1px solid #E5E7EB;font-size:13px;color:#0F172A;text-align:right;font-variant-numeric:tabular-nums;">
              ${escapeHtml(formatIDR(b.spent))} <span style="color:#64748B;font-size:12px;">(${b.pct}%)</span>
            </td>
          </tr>`
          )
          .join("");

  const html = `<!doctype html>
<html>
<body style="margin:0;padding:24px;background:#F5F6F8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0F172A;">
  <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E5E7EB;border-radius:20px;overflow:hidden;">
    <div style="background:#0A0A0D;padding:22px 24px;color:#FFFFFF;">
      <p style="margin:0;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#10B981;font-weight:700;">Alokasi Summary</p>
      <h1 style="margin:6px 0 0;font-size:20px;font-weight:700;line-height:1.3;">${escapeHtml(title)}</h1>
    </div>

    <div style="padding:20px 24px;">
      <table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:separate;border-spacing:10px 0;margin:0 -10px;">
        <tr>
          <td width="50%" style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:14px;padding:14px;vertical-align:top;">
            <p style="margin:0;font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#64748B;font-weight:600;">Expenses</p>
            <p style="margin:6px 0 4px;font-size:20px;font-weight:700;font-variant-numeric:tabular-nums;color:#0F172A;">${escapeHtml(
              formatIDR(cur.expense)
            )}</p>
            <p style="margin:0;font-size:12px;font-weight:600;color:${expDelta.color};">${escapeHtml(
    expDelta.text
  )}</p>
          </td>
          <td width="50%" style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:14px;padding:14px;vertical-align:top;">
            <p style="margin:0;font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#64748B;font-weight:600;">Income</p>
            <p style="margin:6px 0 4px;font-size:20px;font-weight:700;font-variant-numeric:tabular-nums;color:#059669;">${escapeHtml(
              formatIDR(cur.income)
            )}</p>
            <p style="margin:0;font-size:12px;font-weight:600;color:${incDelta.color};">${escapeHtml(
    incDelta.text
  )}</p>
          </td>
        </tr>
      </table>

      <div style="margin-top:16px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:14px;padding:14px;">
        <table width="100%" cellspacing="0" cellpadding="0">
          <tr>
            <td style="font-size:12px;color:#64748B;">Daily Average (${cur.txCount} expenses)</td>
            <td style="font-size:13px;font-weight:700;text-align:right;font-variant-numeric:tabular-nums;">${escapeHtml(
              formatIDR(dailyAvg)
            )}/day</td>
          </tr>
          <tr>
            <td style="padding-top:6px;font-size:12px;color:#64748B;">Biaya Admin &amp; Parkir</td>
            <td style="padding-top:6px;font-size:13px;font-weight:700;text-align:right;color:#D97706;font-variant-numeric:tabular-nums;">${escapeHtml(
              formatIDR(cur.combinedFees)
            )}</td>
          </tr>
          <tr>
            <td style="padding-top:6px;font-size:12px;color:#64748B;">Net Liquid Balance</td>
            <td style="padding-top:6px;font-size:13px;font-weight:700;text-align:right;color:#059669;font-variant-numeric:tabular-nums;">${escapeHtml(
              formatIDR(net.netLiquid)
            )}</td>
          </tr>
        </table>
      </div>

      <h2 style="margin:20px 0 8px;font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:#64748B;">Bucket Breakdown</h2>
      <table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">
        ${bucketRowsHtml}
      </table>

      <p style="margin:20px 0 0;font-size:11px;color:#94A3B8;text-align:center;">
        Sent automatically from your private GitHub Gist backup via Alokasi GitHub Actions.
      </p>
    </div>
  </div>
</body>
</html>`;

  fs.writeFileSync("report.html", html, "utf8");
  fs.writeFileSync("report-subject.txt", title, "utf8");
  console.log(`[email-report] Generated ${REPORT_TYPE} report: ${title}`);
}

main().catch((err) => {
  console.error("[email-report] Error:", err.message || err);
  process.exit(1);
});
