export interface ChangelogEntry {
  version: string;
  date: string;
  en: {
    features: string[];
    fixes: string[];
  };
  id: {
    features: string[];
    fixes: string[];
  };
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: "0.1.7.1",
    date: "Dec 2026",
    en: {
      features: [],
      fixes: [
        "Restored the original blue Android app launcher icon.",
        "Updated the Home page top-left logo to match the blue app icon.",
        "Added 4-part version support (e.g. 0.1.7.1) to the in-app update checker.",
      ],
    },
    id: {
      features: [],
      fixes: [
        "Mengembalikan ikon aplikasi Android biru seperti sebelumnya.",
        "Menyamakan logo di pojok kiri atas halaman Beranda dengan ikon aplikasi biru.",
        "Mendukung pengecekan versi 4-bagian (misal 0.1.7.1) di fitur Cek Update.",
      ],
    },
  },
  {
    version: "0.1.7",
    date: "Dec 2026",
    en: {
      features: [
        "Tap any date's transaction count in the Insights Spending Heatmap to jump straight into Activity filtered to that exact day.",
        "Unified Insights Overview Hub combining Net Liquid Balance, Biaya Admin & Parkir, Daily Guardrails, and Weekly/Monthly Email Reports into one clean card.",
        "One-time What's New changelog pop-up after every update (also accessible anytime from Settings).",
        "Natural, conversational Bahasa Indonesia copy across every screen.",
      ],
      fixes: [
        "Aligned dropdown and date/time picker arrows cleanly away from input borders across the entire app.",
        "Moved the transaction Note & Date row to the top of Quick Log (with Quick Templates placed below) so labeling expenses is effortless.",
        "Matched the Home page header logo to the blue Alokasi app icon.",
      ],
    },
    id: {
      features: [
        "Ketuk jumlah transaksi di Peta Belanja Harian (Analisa) untuk langsung buka halaman Aktivitas yang sudah terfilter ke tanggal tersebut.",
        "Kartu Ringkasan Terpadu di Analisa yang menggabungkan Saldo Bersih, Biaya Admin & Parkir, Batas Harian, dan Laporan Email biar tampilan makin rapi.",
        "Pop-up 'Yang Baru' otomatis sekali setelah update supaya kamu langsung tahu perubahan terbaru tanpa perlu buka GitHub.",
        "Pembaruan bahasa Indonesia yang lebih santai, natural, dan enak dibaca di semua halaman.",
      ],
      fixes: [
        "Merapikan posisi ikon panah dropdown dan kalender/jam di seluruh kolom input agar tidak mepet ke pinggir garis.",
        "Memindahkan kolom Catatan & Tanggal ke bagian atas Catat Cepat (dan Pintasan Cepat ke bawah) biar memberi judul transaksi makin gampang.",
        "Menyamakan logo di pojok kiri atas beranda agar persis sama dengan ikon aplikasi biru Alokasi.",
      ],
    },
  },
  {
    version: "0.1.6",
    date: "Dec 2026",
    en: {
      features: [
        "Upgraded Can I Afford? with Save For It multi-month savings study, Bucket Trim Simulator (+5%/+10%/+15%), and 1-tap Create Savings Goal.",
        "Weekly & Monthly Email Reports in Insights (1-tap pre-filled email) plus optional automated GitHub Actions scheduled emails.",
      ],
      fixes: [
        "Added Sunday 20:00 local reminder option for weekly spending check-ins.",
      ],
    },
    id: {
      features: [
        "Upgrade fitur Cek Mampu Beli dengan mode Nabung Dulu, simulasi geser porsi tabungan, dan tombol 1-ketuk simpan jadi Target Tabungan.",
        "Laporan Email Mingguan & Bulanan langsung dari Analisa plus opsi pengiriman otomatis terjadwal via GitHub Actions.",
      ],
      fixes: [
        "Menambahkan pengingat lokal setiap hari Minggu jam 20:00 untuk cek laporan mingguan.",
      ],
    },
  },
];

export function getLatestChangelog(): ChangelogEntry {
  return CHANGELOG[0];
}
