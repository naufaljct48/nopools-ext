# Domain source

Situs komik Indonesia sering pindah domain. Acuan untuk alamat terbaru adalah index Keiyoushi, repo extension Mihon yang aktif diperbarui:

https://raw.githubusercontent.com/keiyoushi/extensions/repo/index.json

## Cara cek

```bash
# Cek domain semua source di repo ini
npm run domains

# Lihat source Indonesia yang belum ada di repo ini
npm run domains -- --new

# Tulis ulang file DOMAINS.md dari index terbaru
npm run domains -- --write
```

Kalau mau mengecek manual dari file index di atas, buka entri di dalam `sources` yang memiliki `"language": "id"` lalu baca nilai `homeUrl`.

Contoh potongan JSON untuk Kiryuu dari index:

```json
{
  "name": "Kiryuu",
  "packageName": "eu.kanade.tachiyomi.extension.id.kiryuu",
  "versionName": "1.6.63",
  "sources": [
    {
      "id": "3639673976007021338",
      "name": "Kiryuu",
      "language": "id",
      "homeUrl": "https://v8.kiryuu.to"
    }
  ]
}
```

## Source di repo ini

| Source | Domain kita | Domain di Keiyoushi | Paket | Hasil |
|--------|-------------|---------------------|-------|-------|
| AinzScan | `v1.ainzscans.uk` | `v1.ainzscans.uk` | `id.ainzscansid` | OK |
| ApKomik | `01.apkomik.com` | `01.apkomik.com` | `id.apkomik` | OK |
| BacaKomik | `bacakomik.cx` | `bacakomik.cx` | `id.bacakomik` | OK |
| Comick | `comick.live` | - | - | SKIP (tidak ada di daftar bahasa Indonesia) |
| DoujinDesu | `doujin.desu.xxx` | `doujin.desu.xxx` | `id.doujindesu` | OK |
| Ikiru | `v1.ikiru.ws` | `v1.ikiru.ws` | `id.mangatale` | OK |
| Kanzenin | `kanzenin.info` | `kanzenin.info` | `id.kanzenin` | OK |
| Kiryuu | `v8.kiryuu.to` | `v8.kiryuu.to` | `id.kiryuu` | OK |
| KomikIndoTop | `komikindo.blog` | `komikindo.blog` | `id.komikindo` | OK |
| KomikStation | `komikstation.org` | `komikstation.org` | `id.komikstation` | OK |
| KomikTap | `komiktap.info` | `komiktap.info` | `id.komiktap` | OK |
| Komiku | `komiku.to` | `komiku.to` | `id.komiku` | OK |
| KomikuAsia | `02.komiku.asia` | `01.komiku.asia` | `id.komikucom` | OK (index masih 01.komiku.asia) |
| LumosKomik | `01.lumosgg.top` | `01.lumosgg.top` | `id.lumoskomik` | OK |
| Mangasusu | `mangasusuku.com` | `mangasusuku.com` | `id.mangasusu` | OK |
| Manhwalist | `m1.manhwalist.my.id` | `m1.manhwalist.my.id` | `id.manhwalistid` | OK |
| MGKomik | `one.mgkomik.to` | `one.mgkomik.to` | `id.mgkomik` | OK |
| Shinigami | `s2.shinigami.mx` | `s1.shinigami.mx` | `id.shinigami` | OK (index masih s1.shinigami.mx) |
| Voratoon | `14.voratoon.com` | `voratoon.co` | `id.komikcast` | OK (index memakai cadangan kita: voratoon.co) |
| WestManga | `v1.westmanga.my` | `v1.westmanga.my` | `id.westmanga` | OK |

## Belum ada di repo ini

| Nama | Domain | Konten | Paket |
|------|--------|--------|-------|
| Aarlas | `arlas.online` | Campuran | `id.aarlas` |
| Asmori | `asmori.my.id` | Campuran | `id.izanamiscans` |
| Bacami | `v1.bacami.site` | Aman | `id.bacami` |
| CGBUM | `cgbum.com` | Campuran | `id.cgbum` |
| Comicaso | `comicaso.co` | Campuran | `id.comicaso` |
| CosmicScans | `04.cosmicscans.to` | Campuran | `id.cosmicscansid` |
| Hatsu | `new.hatsu.to` | Campuran | `id.hatsu` |
| Holotoon | `holodek.run` | Campuran | `id.holotoon` |
| Hwago | `01.hwago.com` | Campuran | `id.hwago` |
| IniOtaku | `iniotaku2.com` | Campuran | `id.iniotaku` |
| Kaguya | `01.kaguya.re` | Campuran | `id.yubikiri` |
| Keikomik | `keikomik.net` | Campuran | `id.keikomik` |
| KlikManga | `klikmanga.org` | Aman | `id.klikmanga` |
| Komik AV | `komikav.net` | Campuran | `id.komikav` |
| Komik Next G Online | `komiknextgonline.com` | Aman | `id.komiknextgonline` |
| KomikDex | `komikdex.net` | Campuran | `id.komikdex` |
| KomikIndoID | `komikindo.sh` | Campuran | `id.komikindoid` |
| KomikNesia | `v2.komiknesiaku.com` | Campuran | `id.komiknesia` |
| KomikRealm | `komikrealm.org` | Campuran | `id.komikrealm` |
| Komikzoid | `01.komikzoid.id` | Aman | `id.komikzoid` |
| KoronaxScan | `project.koronaxscan.my.id` | Campuran | `id.koronaxscan` |
| Kuro Manga | `kuromanga.id` | Aman | `id.kuromanga` |
| LepoyTL | `lepoytl.my.id` | Aman | `id.lepoytl` |
| Luvyaa | `v6.luvyaa.co` | Campuran | `id.Luvyaa` |
| Maid - Manga | `maid.my.id` | Campuran | `id.maidmanga` |
| Manga Can | `mangacanblog.com` | Campuran | `id.mangacan` |
| Mangalay | `mangalay.blogspot.com` | Aman | `id.mangalay` |
| Manhwa Indo | `manhwaindo.my` | Campuran | `id.manhwaindo` |
| MikoRoku | `mikoroku.com` | Campuran | `id.mikoroku` |
| MirrorKomik | `mirrorkomik.info` | Campuran | `id.mirrorkomik` |
| MyNimeku | `mynimeku.com` | Campuran | `id.mynimeku` |
| NarasiNinja | `narasininja.net` | Aman | `id.narasininja` |
| Natsu | `natsu.one` | Aman | `id.natsu` |
| NgamenKomik | `ngamenkomik05.blogspot.com` | Aman | `id.ngamenkomik` |
| Ngomik (unoriginal) | `02.ngomik.cc` | Aman | `id.ngomik` |
| Noromax | `noromax02.my.id` | Aman | `id.noromax` |
| Omicaso | `omicaso.org` | Campuran | `id.omicaso` |
| Ota Scans | `yurilab.top` | Campuran | `id.otascans` |
| Pramramadhan | `01.pramramadhan.my.id` | Campuran | `id.pramramadhan` |
| ReYume | `re-yume.my.id` | Aman | `id.inazumanga` |
| Riztranslation | `riztranslation.pages.dev` | Aman | `id.riztranslation` |
| Roseveil | `roseveil.my.id` | Campuran | `id.roseveil` |
| Rosyscans | `rosyscans.com` | Campuran | `id.rosyscans` |
| Sekte Komik | `01.sektekomik.id` | Aman | `id.sektekomik` |
| ShiyuraSub | `shiyurasub.blogspot.com` | Aman | `id.shiyurasub` |
| Siikomik | `siikomik.com` | Campuran | `id.siimanga` |
| Softkomik | `softkomik.app` | Aman | `id.softkomik` |
| Soul Scans | `s2.soulscans.fit` | Aman | `id.soulscans` |
| TheManga | `themanga.site` | Campuran | `id.themanga` |
| Thrive.moe | `thrive.moe` | Campuran | `id.thrivemoe` |
| Wurmz | `wurmz.net` | Campuran | `id.wurmz` |
| YuKomik | `v1.yukomik.com` | Campuran | `id.yukomik` |

Dibuat otomatis dengan npm run domains -- --write pada 29 Desember 2026. Jangan diedit manual.
