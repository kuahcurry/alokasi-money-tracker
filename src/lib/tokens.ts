export type BucketColorKey =
  | "emerald"
  | "blue"
  | "amber"
  | "rose"
  | "violet"
  | "cyan"
  | "slate";

export interface BucketColorToken {
  key: BucketColorKey;
  label: string;
  hex: string;
  text: string;
  bgSoft: string;
  bgSolid: string;
  border: string;
  ring: string;
}

export const BUCKET_COLOR_TOKENS: Record<BucketColorKey, BucketColorToken> = {
  emerald: {
    key: "emerald",
    label: "Emerald",
    hex: "#10B981",
    text: "text-emerald-400",
    bgSoft: "bg-emerald-500/12",
    bgSolid: "bg-emerald-500",
    border: "border-emerald-500/30",
    ring: "ring-emerald-500/40",
  },
  blue: {
    key: "blue",
    label: "Blue",
    hex: "#3B82F6",
    text: "text-blue-400",
    bgSoft: "bg-blue-500/12",
    bgSolid: "bg-blue-500",
    border: "border-blue-500/30",
    ring: "ring-blue-500/40",
  },
  amber: {
    key: "amber",
    label: "Amber",
    hex: "#F59E0B",
    text: "text-amber-400",
    bgSoft: "bg-amber-500/12",
    bgSolid: "bg-amber-500",
    border: "border-amber-500/30",
    ring: "ring-amber-500/40",
  },
  rose: {
    key: "rose",
    label: "Rose",
    hex: "#F43F5E",
    text: "text-rose-400",
    bgSoft: "bg-rose-500/12",
    bgSolid: "bg-rose-500",
    border: "border-rose-500/30",
    ring: "ring-rose-500/40",
  },
  violet: {
    key: "violet",
    label: "Violet",
    hex: "#8B5CF6",
    text: "text-violet-400",
    bgSoft: "bg-violet-500/12",
    bgSolid: "bg-violet-500",
    border: "border-violet-500/30",
    ring: "ring-violet-500/40",
  },
  cyan: {
    key: "cyan",
    label: "Cyan",
    hex: "#06B6D4",
    text: "text-cyan-400",
    bgSoft: "bg-cyan-500/12",
    bgSolid: "bg-cyan-500",
    border: "border-cyan-500/30",
    ring: "ring-cyan-500/40",
  },
  slate: {
    key: "slate",
    label: "Slate",
    hex: "#94A3B8",
    text: "text-slate-400",
    bgSoft: "bg-slate-500/12",
    bgSolid: "bg-slate-400",
    border: "border-slate-500/30",
    ring: "ring-slate-400/40",
  },
};

export const BUCKET_COLOR_LIST: BucketColorToken[] = Object.values(BUCKET_COLOR_TOKENS);

export type IconCategory = "needs" | "foods" | "wants" | "savings";

export interface IconCatalogItem {
  name: string;
  label: string;
  category: IconCategory;
  keywords: string[];
}

export const ICON_CATEGORY_META: Array<{ id: IconCategory; label: string }> = [
  { id: "needs", label: "Needs" },
  { id: "foods", label: "Foods" },
  { id: "wants", label: "Wants" },
  { id: "savings", label: "Savings & Invest" },
];

export const ICON_CATALOG: IconCatalogItem[] = [
  // Needs
  { name: "home", label: "Housing & Rent", category: "needs", keywords: ["home", "rent", "kos", "house", "needs", "rumah"] },
  { name: "directions_transit", label: "Transit", category: "needs", keywords: ["transit", "bus", "train", "commute", "mrt", "krl", "transport"] },
  { name: "directions_car", label: "Car & Fuel", category: "needs", keywords: ["car", "fuel", "bensin", "grab", "gojek", "mobil"] },
  { name: "two_wheeler", label: "Motorbike", category: "needs", keywords: ["motor", "bike", "ojol", "fuel", "transport"] },
  { name: "bolt", label: "Electricity", category: "needs", keywords: ["electricity", "listrik", "pln", "power", "bill", "utility"] },
  { name: "water_drop", label: "Water", category: "needs", keywords: ["water", "air", "pdam", "utility", "bill"] },
  { name: "wifi", label: "Internet & Wi-Fi", category: "needs", keywords: ["wifi", "internet", "data", "pulsa", "kuota"] },
  { name: "smartphone", label: "Phone Plan", category: "needs", keywords: ["phone", "hp", "pulsa", "mobile", "bill"] },
  { name: "receipt_long", label: "Bills", category: "needs", keywords: ["bill", "invoice", "tagihan", "receipt", "tax"] },
  { name: "health_and_safety", label: "Healthcare", category: "needs", keywords: ["health", "medical", "doctor", "obat", "bpjs", "kesehatan"] },
  { name: "medication", label: "Medicine", category: "needs", keywords: ["medicine", "pharmacy", "apotek", "vitamin", "obat"] },
  { name: "school", label: "Education", category: "needs", keywords: ["school", "kuliah", "course", "book", "education", "belajar"] },
  { name: "local_laundry_service", label: "Laundry", category: "needs", keywords: ["laundry", "wash", "cuci", "clothes", "daily"] },
  { name: "cleaning_services", label: "Household", category: "needs", keywords: ["clean", "toiletries", "sabun", "household", "daily"] },
  { name: "shopping_bag", label: "Daily Needs", category: "needs", keywords: ["shopping", "daily", "kebutuhan", "bag", "supplies"] },
  { name: "pets", label: "Pet Care", category: "needs", keywords: ["pet", "cat", "dog", "hewan", "vet"] },

  // Foods
  { name: "restaurant", label: "Meals", category: "foods", keywords: ["food", "makan", "lunch", "dinner", "meal", "restaurant"] },
  { name: "lunch_dining", label: "Fast Food", category: "foods", keywords: ["burger", "lunch", "food", "makan siang", "dining"] },
  { name: "ramen_dining", label: "Noodles & Rice", category: "foods", keywords: ["ramen", "bakmi", "noodle", "nasi", "warteg", "food"] },
  { name: "rice_bowl", label: "Daily Meals", category: "foods", keywords: ["rice", "nasi", "bowl", "warteg", "catering", "food"] },
  { name: "local_cafe", label: "Coffee & Tea", category: "foods", keywords: ["coffee", "kopi", "cafe", "tea", "boba", "drink"] },
  { name: "bakery_dining", label: "Snacks & Bakery", category: "foods", keywords: ["snack", "bread", "roti", "jajan", "cake", "pastry"] },
  { name: "local_grocery_store", label: "Groceries", category: "foods", keywords: ["grocery", "supermarket", "belanja", "market", "sembako"] },
  { name: "fastfood", label: "Takeout", category: "foods", keywords: ["takeout", "delivery", "gofood", "grabfood", "snack"] },
  { name: "icecream", label: "Dessert", category: "foods", keywords: ["dessert", "ice cream", "sweet", "jajan", "snack"] },
  { name: "local_pizza", label: "Hangout Food", category: "foods", keywords: ["pizza", "share", "patungan", "food", "dinner"] },
  { name: "cooking", label: "Cooking", category: "foods", keywords: ["cook", "masak", "kitchen", "ingredients", "food"] },
  { name: "kitchen", label: "Pantry", category: "foods", keywords: ["pantry", "fridge", "kulkas", "groceries", "food"] },
  { name: "egg_alt", label: "Breakfast", category: "foods", keywords: ["breakfast", "sarapan", "egg", "morning", "food"] },
  { name: "bento", label: "Meal Prep", category: "foods", keywords: ["bento", "meal prep", "bekal", "lunch", "food"] },

  // Wants
  { name: "movie", label: "Movies & Cinema", category: "wants", keywords: ["movie", "cinema", "xxi", "bioskop", "film", "wants"] },
  { name: "sports_esports", label: "Gaming", category: "wants", keywords: ["game", "steam", "ps5", "mobile", "esports", "wants"] },
  { name: "subscriptions", label: "Subscriptions", category: "wants", keywords: ["netflix", "spotify", "youtube", "subscription", "streaming"] },
  { name: "music_note", label: "Music & Concerts", category: "wants", keywords: ["music", "concert", "spotify", "ticket", "hiburan"] },
  { name: "flight", label: "Travel", category: "wants", keywords: ["travel", "flight", "liburan", "vacation", "trip", "hotel"] },
  { name: "luggage", label: "Holiday", category: "wants", keywords: ["holiday", "trip", "vacation", "staycation", "wants"] },
  { name: "shopping_cart", label: "Online Shopping", category: "wants", keywords: ["shopee", "tokopedia", "checkout", "wishlist", "shopping"] },
  { name: "checkroom", label: "Fashion", category: "wants", keywords: ["fashion", "clothes", "baju", "shoes", "outfit"] },
  { name: "devices", label: "Gadgets", category: "wants", keywords: ["gadget", "tech", "laptop", "phone", "camera", "electronics"] },
  { name: "photo_camera", label: "Hobby & Gear", category: "wants", keywords: ["camera", "hobby", "photography", "gear", "lens"] },
  { name: "fitness_center", label: "Gym & Sports", category: "wants", keywords: ["gym", "fitness", "sport", "olahraga", "padel", "badminton"] },
  { name: "spa", label: "Self-Care", category: "wants", keywords: ["spa", "skincare", "grooming", "salon", "barber", "wants"] },
  { name: "card_giftcard", label: "Gifts", category: "wants", keywords: ["gift", "kado", "hadiah", "birthday", "treat"] },
  { name: "celebration", label: "Hangouts", category: "wants", keywords: ["party", "nongkrong", "hangout", "celebration", "fun"] },
  { name: "palette", label: "Creative Hobby", category: "wants", keywords: ["art", "craft", "hobby", "design", "diy"] },
  { name: "nightlife", label: "Social", category: "wants", keywords: ["social", "hangout", "drinks", "weekend", "wants"] },

  // Savings & Investments
  { name: "savings", label: "Savings", category: "savings", keywords: ["saving", "tabungan", "piggy", "stash", "simpan"] },
  { name: "shield", label: "Emergency Fund", category: "savings", keywords: ["emergency", "darurat", "shield", "safety", "buffer"] },
  { name: "trending_up", label: "Growth Invest", category: "savings", keywords: ["invest", "saham", "stocks", "reksadana", "growth", "profit"] },
  { name: "show_chart", label: "Index & ETF", category: "savings", keywords: ["etf", "index", "chart", "reksadana", "invest", "portfolio"] },
  { name: "candlestick_chart", label: "Stocks & Trading", category: "savings", keywords: ["stocks", "saham", "trading", "equity", "invest"] },
  { name: "currency_bitcoin", label: "Crypto", category: "savings", keywords: ["crypto", "bitcoin", "btc", "web3", "invest"] },
  { name: "diamond", label: "Gold & Precious", category: "savings", keywords: ["gold", "emas", "antam", "metal", "wealth", "invest"] },
  { name: "real_estate_agent", label: "Property & DP", category: "savings", keywords: ["property", "house", "dp", "kpr", "real estate", "invest"] },
  { name: "account_balance", label: "Bank Deposit", category: "savings", keywords: ["bank", "deposito", "obligasi", "sbn", "rdn", "savings"] },
  { name: "account_balance_wallet", label: "Cash Reserve", category: "savings", keywords: ["reserve", "wallet", "cash", "sinking", "fund"] },
  { name: "flag", label: "Goal Target", category: "savings", keywords: ["goal", "target", "milestone", "sinking fund", "dream"] },
  { name: "lock", label: "Locked Vault", category: "savings", keywords: ["lock", "vault", "fixed", "deposito", "long term"] },
  { name: "workspace_premium", label: "Retirement", category: "savings", keywords: ["retirement", "pensiun", "freedom", "long term", "invest"] },
  { name: "volunteer_activism", label: "Charity & Zakat", category: "savings", keywords: ["charity", "zakat", "sedekah", "donasi", "giving"] },
  { name: "payments", label: "Sinking Fund", category: "savings", keywords: ["sinking", "reserve", "cash", "fund", "savings"] },
  { name: "category", label: "General", category: "savings", keywords: ["general", "other", "misc", "category"] },
];

export const BUCKET_ICONS: string[] = [
  "home",
  "restaurant",
  "directions_transit",
  "local_cafe",
  "shopping_bag",
  "savings",
  "trending_up",
  "account_balance",
  "bolt",
  "health_and_safety",
  "school",
  "subscriptions",
  "flight",
  "devices",
  "payments",
  "category",
];

export const WALLET_ICONS: string[] = [
  "payments",
  "account_balance",
  "account_balance_wallet",
  "credit_card",
  "qr_code_2",
  "savings",
];

export const SUB_BUCKET_ICONS: string[] = [
  "restaurant",
  "directions_transit",
  "local_cafe",
  "shopping_bag",
  "receipt_long",
  "subscriptions",
  "bolt",
  "shield",
  "trending_up",
  "movie",
  "sports_esports",
  "health_and_safety",
  "category",
];

export const ALLOCATION_PRESETS: Array<{
  id: string;
  label: string;
  description: string;
  splits: number[];
}> = [
  {
    id: "50-30-20",
    label: "50 / 30 / 20",
    description: "Needs, Wants, Savings",
    splits: [50, 30, 20],
  },
  {
    id: "70-20-10",
    label: "70 / 20 / 10",
    description: "Essentials-focused",
    splits: [70, 20, 10],
  },
  {
    id: "60-20-20",
    label: "60 / 20 / 20",
    description: "Balanced buffer",
    splits: [60, 20, 20],
  },
];
