# Roti Manis

## Deploy (PENTING)
Backend ada di `netlify/functions/api.js`. Drag & drop biasa hanya memasang file statis, jadi backend tidak ikut dan muncul error `Unexpected token '<'`.
Cara yang benar, pilih salah satu:
1. **GitHub**: upload isi zip ini ke repo (index.html, netlify.toml, folder netlify di root repo). Di Netlify: Add new site, Import from Git, pilih repo. Kosongkan build command.
2. **Netlify CLI**: di folder ini jalankan `npx netlify-cli deploy --prod`.

Tes backend: buka `https://NAMASITEMU.netlify.app/.netlify/functions/api?a=video&q=x`. Kalau muncul teks JSON (`{"error":...}`) backend sudah hidup. Kalau muncul halaman HTML, backend belum terpasang.

## Bawaan (tanpa setting)
- TikTok: video tanpa/dengan watermark, HD, foto slideshow, MP3, profil + postingan.
- Story TikTok: endpoint publik, dengan tombol eksternal bila sumber tidak tersedia.
- TikTok LIVE publik: pemantau aktivitas gift, like, follow, share, anggota bergabung, dan penonton melalui layanan Node.js terpisah (folder `live-service/`).
- Profil Instagram (best effort; IG kadang memblokir IP server).

## Opsional (Site settings → Environment variables)
- `COBALT_API_URL` (+ `COBALT_API_KEY` bila perlu): aktifkan download Instagram, YouTube, X, Facebook, Pinterest, dll. Pakai instance Cobalt milikmu sendiri.
- `APIFY_TOKEN`: aktifkan story Instagram anonim (memakai actor instagram-stories-highlights-scraper, berbayar per pemakaian).

Edit teks developer di `index.html` bagian "Dari developer".

## Instagram tanpa setting
Download postingan, Reel, dan carousel Instagram sekarang jalan langsung (logika diport dari OmniGet: API mobile lalu halaman embed). Hanya untuk akun publik. Kalau IG memblokir server Netlify, muncul pesan jelas dan bisa dicoba lagi.

## Pantau akun (terinspirasi instagram_monitor)
Tab **Pantau** menyimpan daftar akun TikTok/IG di browser pengguna (localStorage) dan menunjukkan perubahan pengikut, mengikuti, jumlah postingan, bio, nama, dan status privat saat tombol "Cek" ditekan. Hanya data publik, tanpa login, tanpa server pemantau 24 jam.

## Platform yang jalan tanpa setting tambahan
TikTok, Instagram (post/Reel/carousel), X/Twitter, Pinterest. Link platform lain butuh `COBALT_API_URL` (opsional).

## Story Instagram anonim (satu kali setup)
1. Daftar di apify.com, ambil Personal API token (Settings → API & Integrations).
2. Netlify → Site configuration → Environment variables → tambah `APIFY_TOKEN`.
3. Deploys → Trigger deploy → Deploy site.
Pengambilan story memakai polling (15–40 detik), jadi aman dari batas waktu fungsi Netlify.

## Story Instagram gratis (tanpa Apify)
Buka `index.html`, cari baris `const IG_VIEWER='';` lalu isi dengan alamat web viewer story anonim yang kamu percaya. Cara: buka viewer itu, cari satu username, lihat alamat di browser, ganti username-nya dengan `{user}`. Contoh: `const IG_VIEWER='https://situs-viewer.com/stories/{user}';`
Tab Story Instagram lalu membuka viewer itu di tab baru (web pihak ketiga, bisa ada iklan). Kalau `APIFY_TOKEN` terpasang, tab Story tetap memakai Apify di dalam webmu.

## Tambahan opsional: Instagrapi untuk Instagram

Paket ini sekarang juga menyertakan `instagrapi-service/` sebagai layanan Python opsional. UI `index.html` tidak diubah. Jika layanan tersebut dihubungkan, backend akan mencoba Instagrapi sebagai cadangan untuk:
- Download Instagram post, Reel, dan carousel saat jalur bawaan gagal.
- Data Profil Instagram dan daftar postingan, termasuk sebagai cadangan untuk menu Pantau.

**Penting:** Netlify Functions di proyek ini tetap berjalan dengan JavaScript. Instagrapi yang kamu kirim adalah library Python, jadi ia tidak bisa langsung dijalankan hanya dengan menaruh ZIP-nya ke folder Netlify. Jalankan `instagrapi-service/` sebagai layanan Python terpisah, lalu isi `INSTAGRAPI_API_URL` dan `INSTAGRAPI_API_KEY` di Environment variables Netlify. Petunjuk langkah demi langkah ada di `instagrapi-service/README.md`.

Layanan ini memerlukan akun Instagram yang kamu kendalikan dan dapat terkena verifikasi, batas permintaan, atau perubahan API Instagram. Akses ke akun privat tetap mengikuti izin akun layanan; ia tidak membobol akun privat. Menu Story tetap menggunakan mekanisme Story lama, tidak dialihkan diam-diam ke sesi login Instagrapi.

## Tambahan opsional: Bibliogram untuk Instagram

Logika scraping dari [Bibliogram](https://github.com/cloudrac3r/bibliogram) sekarang ikut terpasang di `netlify/functions/api.js` sebagai **cadangan tanpa setting** (tanpa env baru, tanpa login). `index.html`, `netlify.toml`, tampilan, tombol, dan label tidak diubah sama sekali.

Yang ditambahkan:
- **Download post/Reel/carousel**: urutannya sekarang API mobile → halaman embed → Instagrapi (kalau dipasang) → Bibliogram (GraphQL `shortcode_media`).
- **Profil (dan Pantau)**: kalau jalur bawaan gagal total, dicoba lewat halaman profil (`_sharedData`). Kalau profil terbaca tapi daftar postingannya kosong, daftar itu diisi dari Bibliogram. Jalur Bibliogram juga mengambil halaman ke-2, jadi bisa sampai 24 postingan.
- **RSS profil** (fitur asli Bibliogram, 12 postingan terbaru): buka `https://NAMASITEMU.netlify.app/.netlify/functions/api?a=rss&q=USERNAME` di pembaca RSS. Tidak ada tombolnya di UI.

Batasan yang perlu diketahui:
- Kode Bibliogram yang dipakai adalah snapshot Januari 2020 dan proyeknya sudah dihentikan sejak September 2022 karena Instagram terus memblokirnya. Jalur ini hanya dipakai paling akhir, jadi kalau gagal hasilnya sama persis dengan sebelumnya (pesan error lama tidak berubah). Jangan berharap ia berhasil di semua kondisi.
- Bibliogram tidak mendukung Story dan tidak bisa membuka akun privat. Story Instagram tetap lewat Apify atau `IG_VIEWER` seperti biasa.
- Server Bibliogram aslinya (Pinski, pug, GraphicsMagick) tidak disertakan karena tidak bisa berjalan di Netlify Functions; hanya logika pengambilan datanya yang diport.
- Lisensi Bibliogram adalah AGPL-3.0. Lihat `BIBLIOGRAM-NOTICE.md`.


## Pemantau aktivitas TikTok LIVE tanpa login

Tab **TikTok → LIVE** memantau aktivitas gift, like, follow, share, anggota yang bergabung, dan jumlah penonton dari siaran publik berdasarkan `@username`. Komentar LIVE sengaja tidak diproses atau ditampilkan. Situs tidak mengirim gift, follow, atau tindakan ke akun TikTok.

Layanan pemantau LIVE berjalan sebagai layanan Node.js terpisah karena koneksi TikTok harus tetap hidup dan Netlify Functions bukan tempat untuk menyimpan koneksi LIVE berjam-jam.

1. Deploy folder `live-service/` ke host yang menjalankan Node.js 20 atau lebih baru. Bisa memakai Dockerfile: `docker build -t roti-manis-live ./live-service` lalu `docker run -p 8787:8787 -e LIVE_ALLOWED_ORIGINS='https://nama-situs.netlify.app' roti-manis-live`. Perintah lokal: `cd live-service`, `npm install`, lalu `npm start`.
2. Pastikan endpoint `https://URL-LAYANAN/health` membalas JSON dengan `"ok":true`.
3. Di Netlify → Site configuration → Environment variables, tambahkan `LIVE_SERVICE_URL` dengan URL dasar layanan LIVE (tanpa `/events` atau `/health`).
4. Deploy ulang situs Netlify. Buka **TikTok → LIVE**, masukkan akun yang sedang siaran, lalu tekan **Sambungkan LIVE**.

Variabel layanan LIVE opsional:
- `PORT`: port server (default `8787`).
- `LIVE_ALLOWED_ORIGINS`: daftar origin situs yang diizinkan, pisahkan dengan koma. Atur ke URL situs Netlify-mu agar tidak terbuka untuk origin lain; default `*` memudahkan uji coba.
- `MAX_ACTIVE_STREAMS`, `MAX_TOTAL_CLIENTS`, `MAX_CLIENTS_PER_STREAM`: pembatas kapasitas proses.
- `SIGN_API_KEY`: API key signing opsional jika provider penandatangan meminta key atau batas gratisnya tercapai. Jangan pernah menaruh key ini di `index.html` atau Environment Variables publik.

Koneksi ini memakai `tiktok-live-connector`, proyek tidak resmi yang membaca Webcast LIVE publik melalui provider signing pihak ketiga. Tidak perlu login TikTok, tetapi protokol TikTok dapat berubah dan provider signing memiliki batas pemakaian. LIVE yang tidak sedang aktif, privat, dibatasi wilayah, atau ditolak provider tidak dapat dibaca. Lihat dokumentasi konektor: https://ttlc.docs.isaackogan.com/ .

## Catatan untuk ZIP referensi tambahan

- `offtiktok-main` menyatakan proyeknya sudah dihentikan dan situsnya offline, jadi tidak dipakai sebagai mesin utama. Downloader TikTok yang sudah ada di Roti Manis tetap digunakan.
- `instagram-private-api-main` adalah API mobile tidak resmi yang membutuhkan sesi akun yang sah; bukan cara untuk membaca data akun privat tanpa izin.
- `aiograpi-main` memiliki jalur profil web publik, tetapi dokumentasinya menyatakan beberapa query tetap bisa membutuhkan cookie sesi dan akses anonim tidak dijamin. Karena permintaan ini mengutamakan akses tanpa login, jalur profil Instagram publik yang ada tetap dipertahankan; akun privat dan Story Instagram tidak dijanjikan dapat dibuka tanpa izin/login.

## Cek versi yang terpasang dan status setup

Buka `https://NAMASITEMU.netlify.app/.netlify/functions/api?a=ping`. Harus muncul `"versi":"2026-12-20e-live-activity-only"`. Kalau yang muncul `{"error":"Aksi tidak dikenal"}`, yang terpasang di Netlify masih kode lama: upload isi zip ini ke repo GitHub lalu deploy ulang. Bagian `env` menunjukkan mana yang sudah terpasang (`true`/`false`) tanpa menampilkan isinya.

## Kalau ada yang gagal: penyebab dan jalan keluarnya

- **TikTok membalas HTML / `Unexpected token '<'`**: tikwm kadang memblokir server Netlify. Pesannya sekarang jelas, dan untuk Download serta Profil TikTok, backend otomatis menyerahkan ke jalur langsung dari browser pengunjung yang sudah ada di `index.html`. tikwm juga dibatasi sekitar 1 permintaan per detik, jadi backend menunggu lalu mencoba sekali lagi.
- **Story TikTok**: sekarang dicoba di dalam web lewat endpoint publik tikwm. Kalau endpoint itu gagal atau bentuk datanya tidak dikenal, barulah kembali ke tombol TikViewer seperti dulu.
- **Instagram `429`**: Instagram memblokir alamat IP server Netlify. Tidak ada perubahan kode (termasuk Bibliogram) yang bisa menembusnya tanpa akun login atau proxy. Pilihannya: jalankan `instagrapi-service/` (profil dan download) atau pasang `APIFY_TOKEN` (Story Instagram).
- **Story Instagram**: Instagram mewajibkan login, jadi tanpa `APIFY_TOKEN` yang tampil adalah kartu setup.
- **Link di tab Lainnya selain X dan Pinterest** (misalnya YouTube atau Facebook): butuh `COBALT_API_URL` milikmu sendiri.
