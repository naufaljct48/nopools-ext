<!-- Generated from README.md on branch omakase by scripts/generate-site.js. Edit README.md on branch omakase instead. -->
# Nopools: komik bahasa Indonesia di Paperback

Baca manga, manhwa, dan manhua bahasa Indonesia di iPhone dan iPad lewat aplikasi [Paperback](https://apps.apple.com/app/id1626613373). Repo ini berisi source untuk situs komik Indonesia, ditambah Comick yang punya banyak bahasa.

**[Buka halaman pemasangan](https://naufaljct48.github.io/nopools-ext/)** dari iPhone atau iPad kamu, lalu pilih tombol untuk Paperback 0.9 atau 0.8.

## Cara pasang
1. Pasang Paperback dari App Store.
2. Buka [halaman pemasangan](https://naufaljct48.github.io/nopools-ext/) di iPhone atau iPad, lalu tekan tombol sesuai versi Paperback kamu. Versinya tertulis di Settings Paperback, di bawah logo.
3. Di Paperback, buka Settings, lalu Extensions. Pilih Nopools dan pasang source yang kamu mau.

Kalau tombolnya tidak membuka Paperback, tambahkan alamatnya sendiri di Settings, lalu Extensions:

| Paperback | Alamat repo |
|-----------|-------------|
| 0.9 (versi App Store) | `https://naufaljct48.github.io/nopools-ext/0.9` |
| 0.8 | `https://naufaljct48.github.io/nopools-ext/omakase` |

Masih memakai repo lama Nopools Mangastream? Tambahkan alamat di atas, repo lama sudah tidak diperbarui.

## Daftar source
<!-- SOURCES:BEGIN - auto-synced from versioning.json by scripts/generate-site.js; do not edit between markers -->
| Source | Status | Rating |
|--------|:------:|:------:|
| AinzScans 🇮🇩 | ✅ Jalan | Semua umur |
| APKOMIK 🇮🇩 | ✅ Jalan | Mature |
| BacaKomik 🇮🇩 | ✅ Jalan | Mature |
| Comick 🌐 | ✅ Jalan | Mature |
| DoujinDesu 🇮🇩 | ✅ Jalan | 18+ |
| Ikiru 🇮🇩 | ✅ Jalan | Mature |
| Kanzenin 🇮🇩 | ✅ Jalan | 18+ |
| Kiryuu 🇮🇩 | ✅ Jalan | Mature |
| KomikIndoTop 🇮🇩 | ✅ Jalan | 18+ |
| KomikStation 🇮🇩 | ✅ Jalan | Mature |
| KomikTap 🇮🇩 | ✅ Jalan | 18+ |
| Komiku 🇮🇩 | ✅ Jalan | Mature |
| KomikuAsia 🇮🇩 | ✅ Jalan | Semua umur |
| LumosKomik 🇮🇩 | ✅ Jalan | Mature |
| Mangasusu 🇮🇩 | ✅ Jalan | 18+ |
| Manhwalist 🇮🇩 | ✅ Jalan | Mature |
| MG Komik 🇮🇩 | ✅ Jalan | Mature |
| Shinigami 🇮🇩 | ✅ Jalan | Semua umur |
| Voratoon 🇮🇩 | ✅ Jalan | Mature |
| WestManga 🇮🇩 | ✅ Jalan | Semua umur |

### Pembaruan terakhir
29 Desember 2026

Semua 20 source jalan.
<!-- SOURCES:END -->

## Source tidak kebuka?
- Coba ganti DNS dulu. Beberapa provider internet di Indonesia memblokir situs komik, jadi source terlihat mati padahal situsnya hidup. Aplikasi 1.1.1.1 dari Cloudflare biasanya cukup.
- Muncul pesan Cloudflare? Di Paperback 0.9, tekan banner di bagian atas. Di 0.8, buka halaman depan source itu, lalu tekan ikon awan.
- Masih error? Tulis di [GitHub Issues](https://github.com/naufaljct48/nopools-ext/issues): nama source, judul komik, chapter yang bermasalah, dan versi Paperback kamu.

## Pindah dari source 0.8?
1. Backup library kamu dulu.
2. Di Paperback, buka Settings, lalu Extensions. Hapus source Nopools yang lama dan repo Nopools Omakase (0.8).
3. Buka [halaman pemasangan](https://naufaljct48.github.io/nopools-ext/), tekan **Pasang untuk Paperback 0.9**, lalu pasang lagi source-nya.

Kalau source lama tidak dihapus dulu, bisa muncul error `Can't find variable: Sources`.

## Sampul buram di Paperback 0.9?
Paperback 0.9 memburamkan sampul Mature, sampul 18+, dan judul lama yang dulu dibuka lewat source 0.8. Gambarnya tidak rusak.

Untuk membukanya, buka Settings iPhone, lalu Apps, lalu Paperback, dan nyalakan Content Settings. Setelah itu buka Settings di Paperback, lalu General Settings, dan nyalakan semua pilihan di Library Content Settings dan Search Content Settings.

Kalau semua sampul di halaman depan source buram, kamu masih memakai source 0.8. Ikuti langkah pindah di atas.

## Minta source atau lapor error
Buka [Issues](https://github.com/naufaljct48/nopools-ext/issues). Untuk error, tulis nama source, judul komik, chapter, dan versi Paperback kamu.

## Buat pengembang
Folder `src/` berisi source untuk Paperback 0.8. Folder `paperback-0.9/` membungkus class yang sama untuk Paperback 0.9, jadi perbaikan di `src/` berlaku untuk keduanya. Hasil build ada di branch `gh-pages`.

```bash
npm install
npm run bundle -- --folder=omakase
npm run test <NamaSource>
npm run domains
```

Bagian 0.9 membutuhkan Node 24:

```bash
cd paperback-0.9
npm install
npm run bundle
npm run test <NamaSource>
```

Alamat situs terbaru dicatat di [DOMAINS.md](https://github.com/naufaljct48/nopools-ext/blob/omakase/DOMAINS.md).

Berawal dari repo [TheNetsky](https://github.com/TheNetsky).

## English
Indonesian manga, manhwa and manhua sources for Paperback 0.9 and 0.8 on iOS, plus multi-language Comick. Open the [install page](https://naufaljct48.github.io/nopools-ext/) on your device and tap the button for your Paperback version.

## Catatan
Repo ini hanya berisi extension. Tidak ada komik yang disimpan atau diunggah di sini, dan hak cipta tetap milik pemegang aslinya.

Lisensi [GPL-3.0](https://github.com/naufaljct48/nopools-ext/blob/omakase/LICENSE).
