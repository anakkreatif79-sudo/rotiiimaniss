

**Catatan:** Fitur TikTok LIVE telah dihapus sepenuhnya. Roti Manis kini fokus pada downloader, profil, Story, dan Pantau.

# Pasang Roti Manis — panduan cepat

UI tetap sama. Paket ini menyiapkan website Netlify dan dua service pendamping open-source.

## A. Unggah ke GitHub

1. Ekstrak ZIP ini.
2. Unggah **seluruh isi ZIP** ke root repository GitHub yang sudah terhubung ke `roti-manis.netlify.app` (jangan unggah ZIP sebagai satu file dan jangan buat folder pembungkus).
4. Pastikan Netlify Base directory kosong/root. Netlify akan menjalankan `npm run build` dan mengunduh yt-dlp resmi dari GitHub.


1. Buka https://dashboard.render.com/blueprints lalu pilih **New Blueprint Instance**.
2. Hubungkan repository GitHub yang sama. Render membaca `render.yaml` dan menyiapkan dua service:
   - `roti-manis-instagram-service`
3. Pilih **Apply**. Tunggu sampai kedua service selesai dibangun.
4. Di Render, salin URL HTTPS masing-masing service. Pada service Instagram, salin juga nilai `SERVICE_API_KEY` yang dibuat otomatis.
5. Di Netlify → Site configuration → Environment variables, isi:
   - `INSTAGRAPI_API_URL` = URL HTTPS service Instagram.
   - `INSTAGRAPI_API_KEY` = nilai `SERVICE_API_KEY` dari service Instagram.
6. Trigger deploy Netlify sekali lagi.

## C. Pilihan akses Story

- **Instagram Story:** Story yang memang publik mungkin terbaca tanpa akun. Jika Instagram meminta sesi, siapkan akun layanan yang kamu kendalikan dan isi `IG_USERNAME` serta `INSTALOADER_SESSION_B64` di Environment Variables service Instagram Render. Alternatifnya `APIFY_TOKEN` di Netlify untuk Actor publik (dapat menimbulkan biaya). Tidak ada cara sah untuk membuka akun privat/Close Friends yang tidak memberi izin.
- **TikTok Story:** link Story langsung dapat dicoba tanpa cookie. Pencarian Story aktif berdasarkan username mungkin memerlukan `TIKTOK_COOKIES_B64` (cookie Netscape dari akunmu sendiri) di service Instagram Render. Story yang sudah kedaluwarsa tidak dapat dipulihkan.

Jangan pernah commit password, API key, cookie, atau file sesi ke GitHub; simpan hanya di Environment Variables.

## D. Pemeriksaan

Setelah Netlify deploy berhasil, buka:

`https://roti-manis.netlify.app/.netlify/functions/api?a=ping`



## E. Catatan penting
