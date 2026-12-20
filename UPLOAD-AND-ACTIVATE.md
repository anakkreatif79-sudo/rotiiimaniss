# Pasang Roti Manis — panduan cepat

UI tetap sama. Paket ini menyiapkan website Netlify dan dua service pendamping open-source.

## A. Unggah ke GitHub

1. Ekstrak ZIP ini.
2. Unggah **seluruh isi ZIP** ke root repository GitHub yang sudah terhubung ke `roti-manis.netlify.app` (jangan unggah ZIP sebagai satu file dan jangan buat folder pembungkus).
3. Commit ke branch produksi. Pastikan `netlify.toml`, `package.json`, `public/`, `netlify/`, `live-service/`, `instagrapi-service/`, dan `render.yaml` berada di root.
4. Pastikan Netlify Base directory kosong/root. Netlify akan menjalankan `npm run build` dan mengunduh yt-dlp resmi dari GitHub.

## B. Hidupkan service LIVE + media (satu kali)

1. Buka https://dashboard.render.com/blueprints lalu pilih **New Blueprint Instance**.
2. Hubungkan repository GitHub yang sama. Render membaca `render.yaml` dan menyiapkan dua service:
   - `roti-manis-live-service`
   - `roti-manis-instagram-service`
3. Pilih **Apply**. Tunggu sampai kedua service selesai dibangun.
4. Di Render, salin URL HTTPS masing-masing service. Pada service Instagram, salin juga nilai `SERVICE_API_KEY` yang dibuat otomatis.
5. Di Netlify → Site configuration → Environment variables, isi:
   - `LIVE_SERVICE_URL` = URL HTTPS service LIVE.
   - `INSTAGRAPI_API_URL` = URL HTTPS service Instagram.
   - `INSTAGRAPI_API_KEY` = nilai `SERVICE_API_KEY` dari service Instagram.
6. Trigger deploy Netlify sekali lagi.

## C. Pilihan akses Story

- **Instagram Story:** Story yang memang publik mungkin terbaca tanpa akun. Jika Instagram meminta sesi, siapkan akun layanan yang kamu kendalikan dan isi `IG_USERNAME` serta `INSTALOADER_SESSION_B64` di Environment Variables service Instagram Render. Alternatifnya `APIFY_TOKEN` di Netlify untuk Actor publik (dapat menimbulkan biaya). Tidak ada cara sah untuk membuka akun privat/Close Friends yang tidak memberi izin.
- **TikTok Story:** link Story langsung dapat dicoba tanpa cookie. Pencarian Story aktif berdasarkan username mungkin memerlukan `TIKTOK_COOKIES_B64` (cookie Netscape dari akunmu sendiri) di service Instagram Render. Story yang sudah kedaluwarsa tidak dapat dipulihkan.
- **TikTok LIVE:** tidak memerlukan login TikTok, tetapi akun target harus sedang LIVE dan dapat diakses publik.

Jangan pernah commit password, API key, cookie, atau file sesi ke GitHub; simpan hanya di Environment Variables.

## D. Pemeriksaan

Setelah Netlify deploy berhasil, buka:

`https://roti-manis.netlify.app/.netlify/functions/api?a=ping`

Periksa `env.YTDLP: true`, `env.INSTAGRAPI: true`, `env.TIKTOK_STORY_FALLBACK: true`, dan `env.LIVE_SERVICE_URL: true`.

Periksa pula `https://URL-SERVICE-INSTAGRAM/health` dan `https://URL-SERVICE-LIVE/health`. Pada service Instagram, `features.tiktok_story_downloader` harus `true` agar fallback tt-dlp aktif.

## E. Catatan penting

Paket gratis Render dapat membuat service tidur setelah tidak aktif; permintaan pertama bisa perlu waktu untuk membangunkannya. Dua service berbagi kuota jam gratis workspace. Ini bukan uptime 24/7. Netlify Functions menangani pekerjaan singkat; koneksi LIVE yang terus berjalan harus tetap di service Node.js terpisah. Ekstraktor pihak ketiga bukan API resmi dan dapat berubah ketika Instagram/TikTok memperbarui sistemnya.
