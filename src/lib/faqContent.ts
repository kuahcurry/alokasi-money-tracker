export type FaqPageId =
  | "home"
  | "buckets"
  | "activity"
  | "insights"
  | "plan"
  | "settings";

export interface FaqEntry {
  q: string;
  a: string;
}

export interface PageFaqContent {
  title: string;
  subtitle: string;
  items: FaqEntry[];
}

export const PAGE_FAQ_CONTENT: Record<FaqPageId, PageFaqContent> = {
  home: {
    title: "Home Dashboard Guide",
    subtitle: "How envelopes, container progress & targets work",
    items: [
      {
        q: "What does Remaining Allowance vs Received mean?",
        a: "Monthly Target is your planned spending budget divided across your buckets. When salary or allowance arrives into BRI, BSI, or other accounts, log it under Quick Log -> Income -> Allowance Payment so Received tracks total incoming funds against your target without inflating your spending limits.",
      },
      {
        q: "How do the container-fill bucket cards work?",
        a: "The colored gradient inside each bucket card fills from left to right based on your spent percentage (amber at 75%+, red at 100%+). The thin vertical line marks where the current billing cycle is in time (cycle pace).",
      },
      {
        q: "What is Safe / day?",
        a: "Remaining money in non-savings buckets (or total remaining) divided by days left in the current cycle—telling you how much you can safely spend per day without going over budget.",
      },
      {
        q: "Why does 'Moved +Rp' appear on a bucket card?",
        a: "Bucket-to-bucket transfers move budget limits between envelopes (for example shifting Wants into Needs) instead of counting as real spending.",
      },
    ],
  },
  buckets: {
    title: "Buckets, Fixed-First & Daily Caps",
    subtitle: "Configuring percentage splits, nominals, bills & limits",
    items: [
      {
        q: "By % vs Nominal (Rp) mode?",
        a: "Switch to Nominal when you know an exact amount (like Rp 1.500.000 for Foods) and Alokasi automatically converts it to exact percentages locked to 100%.",
      },
      {
        q: "How do Fixed-First Bills & Subscriptions work?",
        a: "Enable Fixed-First Deductions so recurring bills (rent, Wi-Fi) and subscriptions (Spotify, Netflix) are subtracted from your Gross Allowance before your buckets split the remaining distributable amount by percentage.",
      },
      {
        q: "What is the Daily Spending Limit toggle inside a bucket?",
        a: "Turning on Daily Spending Limit (e.g. Rp 50.000/day on Foods) monitors daily spending per cycle day—warning you live in Quick Log, showing 'Today Rp X / Rp cap' on Home, and reporting cycle compliance inside Insights.",
      },
      {
        q: "What happens during Month-End Rollover?",
        a: "Carry Over moves leftover balance into the same bucket next cycle, Auto-Sweep moves positive surplus into your Savings bucket, and Reset starts cleanly at 0.",
      },
    ],
  },
  activity: {
    title: "Activity & Wallets Guide",
    subtitle: "Filtering transactions & live account balances",
    items: [
      {
        q: "How are wallet balances calculated?",
        a: "Each wallet card starts from its initial balance, adds Income and incoming Wallet Transfers, and subtracts Expenses and outgoing Wallet Transfers across all logged history.",
      },
      {
        q: "How do I filter or edit an entry?",
        a: "Tap any wallet card at the top, pick a transaction type/bucket/tag chip, or search by merchant note or #tag. Tap any row to edit amounts, splits, receipts, or delete it.",
      },
    ],
  },
  insights: {
    title: "Insights & Health Score Guide",
    subtitle: "Exact formulas behind every score and forecast metric",
    items: [
      {
        q: "Savings Score (0-30 points)",
        a: "Compares your Projected End-of-Cycle Balance against Total Available allowance. Reaching a >= 25% projected savings/surplus rate earns the full 30 points.",
      },
      {
        q: "Pacing Score (0-25 points)",
        a: "Compares how much of your allowance you have spent vs how much time has elapsed in the cycle. Spending at or slower than cycle time earns 25/25; running ahead reduces the score proportionally.",
      },
      {
        q: "Buckets Score (0-25 points)",
        a: "Measures envelope discipline across active buckets. Hitting 75% (warn75), 90% (warn90), or exceeding 100% (over) deducts points; staying inside every bucket limit earns 25/25.",
      },
      {
        q: "Habits Score (0-20 points)",
        a: "Awards up to 10 pts for your consecutive Under-Budget Streak days, up to 6 pts for marked No-Spend Days (2 pts each), and 4 pts when skipping impulse purchases in the Cooldown Wishlist.",
      },
      {
        q: "Projected Spend, Closing & Balance Runway",
        a: "Current Burn Rate is Total Spent / Days Elapsed. Projected Spend = Burn Rate x Total Cycle Days, and Projected Closing = Total Available - Projected Spend. Balance Runway estimates how many more days your remaining cash lasts at today's burn rate.",
      },
      {
        q: "Weekday vs Weekend Multiplier & Daily Guardrails",
        a: "Compares average daily spend on Sat-Sun vs Mon-Fri (1.5x means weekends cost 50% more per day). If any bucket has a Daily Spending Limit enabled, Daily Limit Guardrails tracks how many elapsed cycle days stayed under the cap.",
      },
    ],
  },
  plan: {
    title: "Discipline & Plan Guide",
    subtitle: "Streaks, Goals, Cooldown Wishlist, IOUs & Recurring Bills",
    items: [
      {
        q: "How do Pace Streak & No-Spend Days work?",
        a: "Pace Streak counts consecutive days where your daily spend stays below your average allowance per day. Tap Mark No-Spend on zero-spend days to boost your Habits score.",
      },
      {
        q: "What is Cooldown Wishlist?",
        a: "Add tempting non-essential buys with a 24h-72h cooldown timer. Once unlocked, choose Skip & Save (credited toward impulse savings) or Buy & Log.",
      },
      {
        q: "How do IOUs stay separate from bucket spending?",
        a: "Split-bill Patungan shares and friend loans recorded in IOUs do not distort your personal bucket spending charts until you settle them.",
      },
    ],
  },
  settings: {
    title: "Settings, Cloud Sync & Privacy",
    subtitle: "Accounts, GitHub Gist, Google Drive & Security",
    items: [
      {
        q: "Where is my data stored? Is there a server?",
        a: "Alokasi is 100% offline-first—your financial records stay exclusively inside your phone's private IndexedDB database. Only you control backups.",
      },
      {
        q: "GitHub Gist vs Google Drive Backup vs Supabase?",
        a: "GitHub Gist stores automatic encrypted-transport revisions in your own secret Gist ($0 forever). Google Drive exports/shares your sanitized JSON snapshot straight to your Drive app. Supabase lets you connect your own PostgreSQL project with Row-Level Security.",
      },
      {
        q: "Are my tokens or API keys ever included in backups?",
        a: "No. Both JSON backups and cloud sync automatically strip GitHub tokens, Supabase tokens, and Gemini API keys before saving or uploading.",
      },
    ],
  },
};
