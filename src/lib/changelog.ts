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
    version: "0.2.2",
    date: "Dec 2026",
    en: {
      features: [
        "Direct Savings Wallet: mark any bank or wallet as a Savings Account so transfers into it automatically credit your Savings bucket (and optionally a Savings Goal) in a single entry — no more logging twice.",
        "Upgraded Natural-Language Quick Input: write sentences like '15 Ribu Pentol Brimo Makan' or '15k Pentol Sopay Wants' or '500rb brimo ke seabank' with ribu/juta/rb/k/jt shorthand, live parsed preview chips, and 1-tap Save.",
      ],
      fixes: [
        "Added smarter Indonesian bank & e-wallet aliases (brimo, sopay/spay, livin, wondr, byond, blu, seabank, jago) and clean note extraction.",
      ],
    },
    id: {
      features: [
        "Rekening Tabungan Langsung: tandai bank atau akun apa saja sebagai Rekening Tabungan supaya setiap transfer masuk otomatis menambah progres pos Tabungan (dan bisa sekalian ke Target Tabungan) cukup 1x catat.",
        "Input Kalimat Pintar yang makin fleksibel: cukup ketik seperti '15 Ribu Pentol Brimo Makan', '15k Pentol Sopay Wants', atau '500rb brimo ke seabank' lengkap dengan pratinjau otomatis dan tombol Simpan 1-ketuk.",
      ],
      fixes: [
        "Menambahkan alias bank & e-wallet Indonesia lebih lengkap (brimo, sopay/spay, livin, wondr, byond, blu, seabank, jago) dan pembersihan judul catatan otomatis.",
      ],
    },
  },
  {
    version: "0.2.1",
    date: "Dec 2026",
    en: {
      features: [
        "Desktop App Settings card with Custom Frameless Windows Title Bar, Minimize to System Quit Tray, Always on Top, Start with Sidebar Collapsed, and Quit button.",
        "Custom Notion-style draggable Windows title bar with crisp minimize, maximize/restore, and close controls.",
        "Native Windows system tray icon with right-click Open Alokasi and Quit Alokasi menu.",
        "Updated Desktop publisher and author metadata to KuahCurry.",
      ],
      fixes: [
        "Connecting an existing GitHub Gist now automatically pulls and imports your mobile data immediately instead of waiting for a manual Pull.",
        "Added 30-second background 2-way sync polling while the app is open and visible, and preserved Desktop preferences when pulling mobile backups.",
        "Hidden mobile-only settings (Receipt OCR, Tactile Haptics, Swipe Gestures, Google Drive share sheet, and Android APK installer) on Desktop.",
      ],
    },
    id: {
      features: [
        "Kartu Pengaturan Aplikasi Desktop berisi Title Bar Windows Kustom, Minimalkan ke System Tray, Selalu di Atas (Always on Top), Mulai dengan Sidebar Terlipat, dan tombol Keluar.",
        "Title bar Windows kustom bergaya Notion yang bisa diseret lengkap dengan tombol minimize, maximize/restore, dan tutup.",
        "Ikon system tray Windows native dengan menu klik kanan Buka Alokasi dan Keluar Alokasi.",
        "Memperbarui informasi pembuat dan penerbit versi Desktop menjadi KuahCurry.",
      ],
      fixes: [
        "Menghubungkan GitHub Gist yang sudah ada sekarang langsung menarik dan mengimpor data HP otomatis tanpa perlu klik Pull manual.",
        "Menambahkan pengecekan sync 2 arah otomatis tiap 30 detik selama aplikasi terbuka dan aktif, serta menjaga pengaturan Desktop agar tidak tertimpa data HP.",
        "Menyembunyikan pengaturan khusus HP (OCR Struk, Getar Haptik, Gestur Geser, Backup Google Drive mobile, dan installer APK Android) di versi Desktop.",
      ],
    },
  },
  {
    version: "0.2.0",
    date: "Dec 2026",
    en: {
      features: [
        "Native Windows Desktop App powered by Tauri v2 (~4-6 MB installer, ultra-low RAM/CPU via WebView2).",
        "True 2-Way Mobile <-> Desktop Auto-Sync via GitHub Gist — automatically pulls newer changes on open/focus before pushing so devices never overwrite each other.",
        "Notion-inspired Desktop Workspace UI with collapsible left sidebar (Ctrl+\\), sticky breadcrumb top bar, wide multi-column layouts, database filter toolbar, centered pop-in dialogs, live Sync button, and keyboard shortcuts (N / Ctrl+K for Quick Log, 1-6 for tabs).",
      ],
      fixes: [
        "Preserved local sync credentials and device preferences cleanly when pulling cloud backups from another device.",
      ],
    },
    id: {
      features: [
        "Aplikasi Desktop Windows native berbasis Tauri v2 (installer ringan ~4-6 MB, hemat RAM & CPU pakai WebView2).",
        "Auto-Sync 2 Arah (HP <-> Desktop) via GitHub Gist — otomatis menarik data terbaru saat aplikasi dibuka/difokuskan sebelum mendorong perubahan agar tidak saling menimpa.",
        "Antarmuka Desktop ala Notion dengan sidebar kiri yang bisa dilipat (Ctrl+\\), top bar breadcrumb, layout lebar multi-kolom, toolbar filter database, dialog pop-in di tengah layar, tombol Sync cepat, dan pintasan keyboard (N / Ctrl+K untuk Catat Cepat, 1-6 untuk pindah tab).",
      ],
      fixes: [
        "Menjaga token sinkronisasi dan preferensi perangkat tetap aman saat menarik cadangan cloud dari perangkat lain.",
      ],
    },
  },
  {
    version: "0.1.9",
    date: "Dec 2026",
    en: {
      features: [
        "Apple Wallet-style stacked card deck for Bank & E-Wallet accounts with brand themes, mini card previews on Home, and 1-tap expand to copy account numbers.",
        "Interactive FX Rates Trend Line Chart (7D / 30D / 90D) powered by live ECB historical data in Travel FX Rates.",
        "Attach up to 5 store/e-commerce links (Shopee, Tokopedia, etc.) on Park Impulse Purchase items for 1-tap product access.",
        "Online brand logo auto-search for Subscriptions & Recurring Bills (Netflix, Spotify, YouTube, ChatGPT, and more).",
        "Tap-to-inspect interactive tooltips on the 6-Month Spend Trend chart in Insights.",
      ],
      fixes: [
        "Fixed shared receipts occasionally not saving after OCR when background sync refreshed while Quick Log was open.",
        "Redesigned Alerts & Warnings into a compact expandable bar and excluded E-Wallets from low-balance warnings by default.",
        "Streamlined the Home screen top summary so Wallets and Buckets appear with less scrolling.",
      ],
    },
    id: {
      features: [
        "Tampilan tumpukan kartu (stacked card deck) bergaya Apple Wallet untuk akun Bank & E-Wallet lengkap dengan warna brand, preview kartu mini di Beranda, dan ketuk 1x untuk salin nomor rekening.",
        "Grafik tren kurs mata uang (7H / 30H / 90H) interaktif dengan data historis ECB di menu Kurs Mata Uang.",
        "Tambahkan hingga 5 link e-commerce (Shopee, Tokopedia, dll.) di fitur Tahan Belanja Impulsif supaya tinggal klik langsung ke produk.",
        "Pencarian otomatis logo brand online untuk Langganan & Tagihan Rutin (Netflix, Spotify, YouTube, ChatGPT, dll.).",
        "Tooltip interaktif saat mengetuk batang di grafik Tren Belanja 6 Bulan pada halaman Analisa.",
      ],
      fixes: [
        "Memperbaiki bug struk yang dibagikan (Share) kadang tidak tersimpan setelah OCR saat sinkronisasi berjalan di latar belakang.",
        "Merapikan Peringatan & Notifikasi jadi 1 baris ringkas yang bisa dibuka-tutup, serta mengecualikan E-Wallet dari peringatan saldo tipis secara default.",
        "Membuat ringkasan atas Beranda lebih padat dan lega sehingga Akun dan Pos terlihat dengan scroll lebih sedikit.",
      ],
    },
  },
  {
    version: "0.1.8",
    date: "Dec 2026",
    en: {
      features: [
        "Quick Date & Period Filter in Activity (Today, 7 Days, This Cycle, or Pick Date) right alongside search.",
        "Receipt Filter & Gallery in Activity — filter transactions with attached receipts and browse them in a visual gallery.",
        "1-Tap Cover Deficit Rebalance — cover an over-budget bucket directly from a surplus bucket with one tap.",
        "Smart Spend Callouts in Insights & Home highlighting category spikes, hidden fee totals, and savings wins.",
        "Expandable Version History inside What's New so you can browse past release notes anytime.",
      ],
      fixes: [
        "Restored the original blue Android app launcher icon and matched the Home header logo to it.",
        "Moved Quick Log 1-tap suggestions right below the Note & Date row for faster logging.",
        "Completed Bahasa Indonesia localization across Insights, Heatmap, Monthly Wrapped, and Activity.",
        "Added 4-part version support to the in-app update checker.",
      ],
    },
    id: {
      features: [
        "Filter Tanggal & Periode Cepat di Aktivitas (Hari Ini, 7 Hari, Siklus Ini, atau Pilih Tanggal).",
        "Filter & Galeri Struk di Aktivitas — cari transaksi berstruk dan lihat semua foto struk dalam galeri.",
        "Tombol 1-Ketuk Tutup Defisit Pos — langsung geser sisa dari pos lain yang masih surplus saat ada pos lewat batas.",
        "Sorotan Pintar (Smart Callouts) di Analisa & Beranda untuk mendeteksi lonjakan belanja, akumulasi biaya admin/parkir, dan rekor hemat.",
        "Riwayat Versi di pop-up Yang Baru supaya kamu bisa lihat catatan rilis versi-versi sebelumnya.",
      ],
      fixes: [
        "Mengembalikan ikon aplikasi Android biru seperti sebelumnya dan menyamakan logo di pojok kiri atas Beranda.",
        "Memindahkan pintasan cepat Catat Cepat tepat di bawah kolom Catatan & Tanggal.",
        "Melengkapi terjemahan Bahasa Indonesia di Analisa, Peta Belanja, Kilas Bulanan, dan Aktivitas.",
        "Menambahkan dukungan perbandingan versi 4-bagian di fitur Cek Update.",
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
