# Roti Manis — versi perbaikan deploy dan layanan

Paket ini mempertahankan UI, warna, susunan halaman, tombol, dan alur menu Roti Manis. Perubahan utamanya ada di konfigurasi deploy, penghubung backend, cadangan Instagram, serta pemeriksaan kesehatan layanan LIVE.

## 1. Struktur proyek

```text
roti-manis/
├── public/
│   └── index.html                 # halaman web
├── netlify/
│   └── functions/
│       └── api.js                 # backend API
├── live-service/                  # server TikTok LIVE (Node.js)
├── instagrapi-service/            # adapter Instagram opsional (Python)
├── netlify.toml                   # konfigurasi build Netlify
├── package.json
└── README.md
```

**Penting:** Netlify harus menerima seluruh isi proyek di atas. Jangan hanya mengunggah `public/` atau `index.html`, karena fungsi server berada di `netlify/functions/api.js`.

## 2. Deploy dari GitHub ke Netlify

1. Ekstrak ZIP ini di komputer.
2. Buka repository GitHub yang terhubung ke situs Netlify.
3. Unggah/ganti file dan folder proyek ke **root repository**. Pastikan `netlify.toml`, `package.json`, `public/`, dan `netlify/` berada langsung di root, bukan tersarang di folder `Roti_Manis.../`.
4. Commit dan push perubahan ke branch yang dipakai Netlify.
5. Di Netlify → **Site configuration → Build & deploy → Build settings**, pastikan Base directory kosong (root repository). Biarkan konfigurasi dari `netlify.toml`: Publish directory `public`, Functions directory `netlify/functions`, Node.js 20.
6. Jalankan deploy baru.

Alternatif dari komputer yang sudah memasang Node.js 20 atau lebih baru:

```bash
npx netlify-cli login
npx netlify-cli link
npx netlify-cli deploy --prod
```

Jalankan perintah dari root folder proyek ini. Deploy drag-and-drop biasa tidak menjalankan Netlify Functions, sehingga tidak cukup untuk website ini.

## 3. Tes apakah backend sudah terpasang

Setelah deploy, buka:

```text
https://roti-manis.netlify.app/.netlify/functions/api?a=ping
```

Backend yang benar akan mengembalikan JSON dengan versi:

```json
{
  "ok": true,
  "versi": "2026-12-20f-apify-fallback-health",
  "live_service_url": "",
  "env": {
    "COBALT_API_URL": false,
    "APIFY_TOKEN": false,
    "INSTAGRAPI": false,
    "LIVE_SERVICE_URL": false
  }
}
```

Nilai `true/false` hanya menunjukkan apakah variabel sudah dipasang; nilainya tidak pernah dikirim ke browser. Jika yang tampil HTML Netlify/404, fungsi belum ikut ter-deploy atau Base directory/struktur repository salah.

## 4. Fitur yang berjalan tanpa pengaturan layanan tambahan

- **TikTok Download:** video, slideshow/foto, pilihan watermark, HD, dan MP3 sesuai data yang dikembalikan sumber.
- **TikTok Profil:** informasi profil dan daftar video publik.
- **Story TikTok:** mencoba endpoint publik; jika format story tidak tersedia, web dapat membuka viewer eksternal.
- **X/Twitter dan Pinterest:** pengambilan media publik sesuai ketersediaan endpoint platform.
- **Pantau:** menyimpan daftar akun di browser pengguna (`localStorage`) dan membandingkan data publik ketika tombol Cek digunakan.

Sumber tidak resmi dapat berubah, membatasi IP, atau memutus endpoint tanpa pemberitahuan. Karena itu tidak ada implementasi downloader publik yang dapat menjamin setiap tautan selalu tersedia.

## 5. Aktifkan cadangan Instagram (disarankan untuk error 429)

Instagram sering membatasi permintaan yang berasal dari server Netlify. Paket ini menambahkan cadangan menggunakan dua Actor Apify, dengan token hanya berada di backend:

- **Profil Instagram:** mengambil informasi profil publik dan posting terbaru.
- **Download post/Reel/carousel:** mencoba cadangan ketika jalur Instagram bawaan gagal.
- **Story Instagram:** mengambil Story aktif akun publik tanpa login ke akun Instagram.

Langkah pemasangan:

1. Buat akun di [Apify](https://apify.com/) dan ambil Personal API token dari Settings → API & Integrations.
2. Netlify → Site configuration → Environment variables → Add a variable.
3. Tambahkan key `APIFY_TOKEN` dan masukkan token sebagai value. Pastikan variable tersedia untuk Functions/runtime.
4. Trigger deploy ulang.
5. Buka endpoint `?a=ping` dan periksa `env.APIFY_TOKEN` menjadi `true`.

Actor yang dipakai:
- Story: `coregent/instagram-stories-highlights-scraper`.
- Profil dan post/Reel: `apify/instagram-scraper`.

**Biaya dan batas:** Actor Story mengenakan biaya berdasarkan akun dan Story yang berhasil dikumpulkan; periksa harga serta kuota terbaru pada halaman Actor sebelum digunakan. Konten privat, Close Friends, dan Story akun yang tidak dapat diakses tidak akan terbuka. Story aktif umumnya hanya tersedia selama 24 jam. URL file yang diberikan Instagram dapat kedaluwarsa, jadi unduh segera. Actor Story: https://apify.com/coregent/instagram-stories-highlights-scraper . Actor profil/media: https://apify.com/apify/instagram-scraper .

Untuk penggunaan gratis tanpa Apify, `IG_VIEWER` di `public/index.html` dapat diisi URL viewer eksternal dengan placeholder `{user}`. Ini hanya membuka situs pihak ketiga; tidak menjamin viewer itu masih berfungsi atau aman.

## 6. Aktifkan link platform lain (YouTube/Facebook/dll.)

Tab **Lainnya** membutuhkan server Cobalt yang kamu kelola atau layanan yang memang memberi izin penggunaan API. Tambahkan di Netlify:

- `COBALT_API_URL` = URL endpoint instance Cobalt milikmu/yang mengizinkan penggunaan.
- `COBALT_API_KEY` = opsional, jika instance tersebut meminta API key.

Jangan asal memakai endpoint API publik yang tidak memberi izin penggunaan. Dokumentasi Cobalt menjelaskan bahwa layanan API yang mereka host dilindungi dan bukan endpoint publik bebas untuk dipakai aplikasi pihak ketiga. Pilihan yang lebih tepat adalah deploy instance sendiri atau gunakan provider yang memberi izin dan kredensial API. Dokumentasi: https://github.com/imputnet/cobalt .

## 7. Aktifkan TikTok LIVE

Netlify Functions tidak dirancang untuk menjaga koneksi LIVE yang berlangsung terus-menerus. Karena itu `live-service/` harus berjalan pada host Node.js terpisah yang mendukung proses server persisten, misalnya VPS/container atau penyedia Node.js yang sesuai.

1. Deploy folder `live-service/` ke host Node.js 20+.
2. Jalankan perintah berikut dari folder `live-service/` jika host memakai build dari repository:

   ```bash
   npm install
   npm start
   ```

   Atau gunakan Dockerfile yang tersedia di folder tersebut.
3. Pada host LIVE, atur environment variable `LIVE_ALLOWED_ORIGINS` menjadi `https://roti-manis.netlify.app` (atau domain situsmu). Jika memakai beberapa domain, pisahkan dengan koma.
4. Buka `https://URL-LIVE-MU/health`. Respons yang benar berupa JSON dengan `"ok":true`.
5. Netlify → Environment variables: tambah `LIVE_SERVICE_URL` dengan URL dasar HTTPS server LIVE, tanpa `/health` atau `/events`.
6. Deploy ulang situs Netlify.
7. Coba menu TikTok → LIVE dengan username kreator yang benar-benar sedang LIVE.

Variable opsional pada host LIVE:

- `PORT`: port server, default `8787`.
- `LIVE_ALLOWED_ORIGINS`: origin web yang boleh membuka SSE. Gunakan URL Netlify yang tepat.
- `MAX_ACTIVE_STREAMS`, `MAX_TOTAL_CLIENTS`, `MAX_CLIENTS_PER_STREAM`: batas kapasitas.
- `SIGN_API_KEY`: kunci provider signing jika memang diperlukan; simpan hanya di server LIVE, jangan di GitHub atau halaman web.

Pemeriksaan di halaman kini menguji endpoint `/health` terlebih dahulu. Jika gagal, pesan akan memberi petunjuk apakah URL, HTTPS, CORS, atau server LIVE yang bermasalah. Konektor TikTok LIVE merupakan proyek tidak resmi; protokol TikTok dan provider signing pihak ketiga dapat berubah. Akun harus sedang LIVE dan dapat diakses publik. Komentar sengaja tidak diproses.

Dokumentasi konektor: https://ttlc.docs.isaackogan.com/ .

## 8. Adapter Instagrapi (opsional)

Folder `instagrapi-service/` adalah service Python terpisah, bukan Netlify Function. Ini dapat menjadi fallback tambahan untuk profil dan download Instagram, tetapi memerlukan akun/session Instagram yang sah milik pengelola. Jangan gunakan kredensial akun pribadi utama jika tidak memahami risikonya.

Ikuti `instagrapi-service/README.md`, deploy sebagai service Python, lalu tambahkan di Netlify:

- `INSTAGRAPI_API_URL` = URL dasar service Python.
- `INSTAGRAPI_API_KEY` = key yang sama dengan `SERVICE_API_KEY` pada service Python.

Setelah itu deploy ulang. Instagram tetap dapat meminta verifikasi atau memblokir sesi; fitur ini tidak membuka akun privat yang tidak memiliki izin.

## 9. Pemecahan masalah

| Gejala | Penyebab paling mungkin | Tindakan |
|---|---|---|
| Semua tombol mengatakan backend belum aktif | Deploy statis saja, file `netlify/` tidak ada di root, atau fungsi belum ikut deploy | Periksa endpoint `?a=ping`, Base directory root, dan GitHub deploy |
| `/.netlify/functions/api?a=ping` mengembalikan 404/HTML | Konfigurasi Netlify belum membaca `netlify.toml` atau directory project salah | Pastikan `netlify.toml` berada di root repo dan Functions directory `netlify/functions` |
| Instagram 429 | Instagram membatasi IP Netlify | Pasang `APIFY_TOKEN`; bisa juga gunakan Instagrapi service sebagai fallback tambahan |
| Tidak ada Story Instagram | Akun tidak punya Story aktif, privat, atau Actor tidak dapat mengaksesnya | Cek username publik dan token Apify; Story aktif bukan Highlight lama |
| Link YouTube/Facebook belum didukung | `COBALT_API_URL` belum dipasang | Deploy/ gunakan instance Cobalt yang mengizinkan API access |
| TikTok LIVE menyebut service belum dipasang | `LIVE_SERVICE_URL` kosong atau proses Node.js tidak berjalan | Deploy `live-service`, cek `/health`, set URL HTTPS di Netlify |
| LIVE gagal karena CORS | `LIVE_ALLOWED_ORIGINS` tidak cocok | Isi tepat `https://roti-manis.netlify.app` pada host LIVE dan restart service |
| TikTok LIVE tidak tersambung | Akun tidak LIVE, konektor/provider signing berubah, atau service menolak koneksi | Periksa log host LIVE dan status siaran; kode tidak bisa memaksa akun offline menjadi LIVE |

## 10. Catatan keamanan dan lisensi

- Jangan pernah memasukkan `APIFY_TOKEN`, `COBALT_API_KEY`, `INSTAGRAPI_API_KEY`, password Instagram, atau `SIGN_API_KEY` ke `public/index.html`.
- Jangan commit file `.env`, file session, token, atau password ke GitHub. Gunakan Environment Variables pada host masing-masing.
- Backend download hanya mengizinkan domain media yang dikenali/diizinkan; jangan menghapus validasi domain tersebut karena berisiko membuka SSRF.
- Sebagian logika Bibliogram yang sudah ada merupakan snapshot proyek lama dan hanya fallback best-effort. Lisensi serta pemberitahuan ada di `BIBLIOGRAM-NOTICE.md`.
- UI dipertahankan. File halaman sekarang berada di `public/index.html`; ubah konten developer di file itu bila memang diperlukan.
