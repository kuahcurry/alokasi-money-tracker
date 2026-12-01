export type AppLanguage = "en" | "id";

const DICTIONARY = {
  en: {
    "nav.home": "Home",
    "nav.buckets": "Buckets",
    "nav.activity": "Activity",
    "nav.insights": "Insights",
    "nav.plan": "Plan",
    "tab.expense": "Expense",
    "tab.income": "Income",
    "tab.transfer": "Transfer",
    "home.remaining": "Remaining Allowance",
    "home.target": "Monthly Target",
    "home.received": "Received",
    "home.extra": "Bonus Income",
    "home.fixed": "Fixed Costs",
    "home.spentRate": "Spent Rate",
    "settings.title": "Settings",
    "settings.appearance": "Appearance, Feedback & Language",
  },
  id: {
    "nav.home": "Beranda",
    "nav.buckets": "Pos",
    "nav.activity": "Aktivitas",
    "nav.insights": "Analisa",
    "nav.plan": "Rencana",
    "tab.expense": "Keluar",
    "tab.income": "Masuk",
    "tab.transfer": "Pindah",
    "home.remaining": "Sisa Anggaran",
    "home.target": "Target Bulanan",
    "home.received": "Diterima",
    "home.extra": "Bonus Masuk",
    "home.fixed": "Biaya Tetap",
    "home.spentRate": "Terpakai",
    "settings.title": "Pengaturan",
    "settings.appearance": "Tampilan, Haptik & Bahasa",
  },
} as const;

export type I18nKey = keyof (typeof DICTIONARY)["en"];

export function t(lang: AppLanguage | undefined, key: I18nKey): string {
  const active: AppLanguage = lang === "id" ? "id" : "en";
  return DICTIONARY[active][key] ?? DICTIONARY.en[key];
}
