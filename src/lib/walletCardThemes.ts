import type { WalletCategory } from "@/db/types";

export interface WalletCardTheme {
  id: string;
  gradient: string;
  textClass: string;
  mutedTextClass: string;
  chipBgClass: string;
  accentColor: string;
  subtitle?: string;
}

const BRAND_THEMES: Array<{ keywords: string[]; theme: WalletCardTheme }> = [
  {
    keywords: ["shopeepay", "shopee pay", "spay"],
    theme: {
      id: "shopeepay",
      gradient: "linear-gradient(135deg, #EE4D2D 0%, #FF7337 100%)",
      textClass: "text-white",
      mutedTextClass: "text-white/80",
      chipBgClass: "bg-white/20 text-white",
      accentColor: "#EE4D2D",
      subtitle: "E-Wallet",
    },
  },
  {
    keywords: ["seabank", "sea bank"],
    theme: {
      id: "seabank",
      gradient: "linear-gradient(135deg, #F96302 0%, #FF8B2E 100%)",
      textClass: "text-white",
      mutedTextClass: "text-white/80",
      chipBgClass: "bg-white/20 text-white",
      accentColor: "#F96302",
      subtitle: "Digital Bank",
    },
  },
  {
    keywords: ["dana"],
    theme: {
      id: "dana",
      gradient: "linear-gradient(135deg, #108EE9 0%, #0072CE 100%)",
      textClass: "text-white",
      mutedTextClass: "text-white/80",
      chipBgClass: "bg-white/20 text-white",
      accentColor: "#108EE9",
      subtitle: "E-Wallet",
    },
  },
  {
    keywords: ["gopay", "go-pay", "gojek"],
    theme: {
      id: "gopay",
      gradient: "linear-gradient(135deg, #00AED6 0%, #0078A8 100%)",
      textClass: "text-white",
      mutedTextClass: "text-white/80",
      chipBgClass: "bg-white/20 text-white",
      accentColor: "#00AED6",
      subtitle: "E-Wallet",
    },
  },
  {
    keywords: ["jago"],
    theme: {
      id: "jago",
      gradient: "linear-gradient(135deg, #FDB913 0%, #F59E0B 100%)",
      textClass: "text-zinc-950",
      mutedTextClass: "text-zinc-900/75",
      chipBgClass: "bg-zinc-950/12 text-zinc-950",
      accentColor: "#FDB913",
      subtitle: "Bank Jago",
    },
  },
  {
    keywords: ["bni", "wondr"],
    theme: {
      id: "bni",
      gradient: "linear-gradient(135deg, #F15A22 0%, #C84010 100%)",
      textClass: "text-white",
      mutedTextClass: "text-white/80",
      chipBgClass: "bg-white/20 text-white",
      accentColor: "#F15A22",
      subtitle: "Bank BNI",
    },
  },
  {
    keywords: ["xpresi"],
    theme: {
      id: "bca_xpresi",
      gradient: "linear-gradient(135deg, #A7F3D0 0%, #6EE7B7 100%)",
      textClass: "text-zinc-950",
      mutedTextClass: "text-zinc-900/75",
      chipBgClass: "bg-zinc-950/12 text-zinc-950",
      accentColor: "#6EE7B7",
      subtitle: "Tahapan Xpresi",
    },
  },
  {
    keywords: ["bca", "blu"],
    theme: {
      id: "bca",
      gradient: "linear-gradient(135deg, #0060AF 0%, #003A70 100%)",
      textClass: "text-white",
      mutedTextClass: "text-white/80",
      chipBgClass: "bg-white/20 text-white",
      accentColor: "#0060AF",
      subtitle: "Bank BCA",
    },
  },
  {
    keywords: ["bri", "brimo"],
    theme: {
      id: "bri",
      gradient: "linear-gradient(135deg, #00529B 0%, #003366 100%)",
      textClass: "text-white",
      mutedTextClass: "text-white/80",
      chipBgClass: "bg-white/20 text-white",
      accentColor: "#00529B",
      subtitle: "Bank BRI",
    },
  },
  {
    keywords: ["mandiri", "livin"],
    theme: {
      id: "mandiri",
      gradient: "linear-gradient(135deg, #003D79 0%, #0B2240 100%)",
      textClass: "text-white",
      mutedTextClass: "text-amber-200/85",
      chipBgClass: "bg-amber-400/20 text-amber-200",
      accentColor: "#003D79",
      subtitle: "Bank Mandiri",
    },
  },
  {
    keywords: ["bsi", "byond"],
    theme: {
      id: "bsi",
      gradient: "linear-gradient(135deg, #00A39D 0%, #007570 100%)",
      textClass: "text-white",
      mutedTextClass: "text-white/80",
      chipBgClass: "bg-white/20 text-white",
      accentColor: "#00A39D",
      subtitle: "Bank Syariah",
    },
  },
  {
    keywords: ["ovo"],
    theme: {
      id: "ovo",
      gradient: "linear-gradient(135deg, #4C3494 0%, #6D47C4 100%)",
      textClass: "text-white",
      mutedTextClass: "text-white/80",
      chipBgClass: "bg-white/20 text-white",
      accentColor: "#4C3494",
      subtitle: "E-Wallet",
    },
  },
  {
    keywords: ["linkaja", "link aja"],
    theme: {
      id: "linkaja",
      gradient: "linear-gradient(135deg, #E31E24 0%, #B31217 100%)",
      textClass: "text-white",
      mutedTextClass: "text-white/80",
      chipBgClass: "bg-white/20 text-white",
      accentColor: "#E31E24",
      subtitle: "E-Wallet",
    },
  },
  {
    keywords: ["cimb", "octo"],
    theme: {
      id: "cimb",
      gradient: "linear-gradient(135deg, #9E1B32 0%, #6E0F20 100%)",
      textClass: "text-white",
      mutedTextClass: "text-white/80",
      chipBgClass: "bg-white/20 text-white",
      accentColor: "#9E1B32",
      subtitle: "CIMB Niaga",
    },
  },
  {
    keywords: ["jenius", "btpn"],
    theme: {
      id: "jenius",
      gradient: "linear-gradient(135deg, #00AEEF 0%, #0077B6 100%)",
      textClass: "text-white",
      mutedTextClass: "text-white/80",
      chipBgClass: "bg-white/20 text-white",
      accentColor: "#00AEEF",
      subtitle: "Digital Bank",
    },
  },
];

const FALLBACK_DECK: WalletCardTheme[] = [
  {
    id: "slate",
    gradient: "linear-gradient(135deg, #1E293B 0%, #0F172A 100%)",
    textClass: "text-white",
    mutedTextClass: "text-white/75",
    chipBgClass: "bg-white/15 text-white",
    accentColor: "#1E293B",
  },
  {
    id: "emerald",
    gradient: "linear-gradient(135deg, #059669 0%, #047857 100%)",
    textClass: "text-white",
    mutedTextClass: "text-white/80",
    chipBgClass: "bg-white/20 text-white",
    accentColor: "#059669",
  },
  {
    id: "indigo",
    gradient: "linear-gradient(135deg, #4F46E5 0%, #3730A3 100%)",
    textClass: "text-white",
    mutedTextClass: "text-white/80",
    chipBgClass: "bg-white/20 text-white",
    accentColor: "#4F46E5",
  },
  {
    id: "teal",
    gradient: "linear-gradient(135deg, #0D9488 0%, #115E59 100%)",
    textClass: "text-white",
    mutedTextClass: "text-white/80",
    chipBgClass: "bg-white/20 text-white",
    accentColor: "#0D9488",
  },
  {
    id: "rose",
    gradient: "linear-gradient(135deg, #E11D48 0%, #9F1239 100%)",
    textClass: "text-white",
    mutedTextClass: "text-white/80",
    chipBgClass: "bg-white/20 text-white",
    accentColor: "#E11D48",
  },
];

export function resolveWalletCardTheme(
  walletName: string,
  category: WalletCategory,
  fallbackIndex = 0
): WalletCardTheme {
  const lower = walletName.toLowerCase();
  for (const entry of BRAND_THEMES) {
    if (entry.keywords.some((k) => lower.includes(k))) {
      return entry.theme;
    }
  }
  if (category === "cash") {
    return {
      ...FALLBACK_DECK[1],
      subtitle: "Cash",
    };
  }
  if (category === "paylater") {
    return {
      ...FALLBACK_DECK[0],
      subtitle: "PayLater",
    };
  }
  return FALLBACK_DECK[Math.abs(fallbackIndex) % FALLBACK_DECK.length];
}
