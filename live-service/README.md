# Roti Manis — TikTok LIVE activity monitor

Layanan Node.js ini menyambungkan situs Roti Manis ke aktivitas LIVE publik TikTok: gift, like, follow, share, anggota bergabung, dan jumlah penonton. Komentar tidak diproses atau dikirim ke browser. Layanan tidak membutuhkan login TikTok.

## Jalankan

Persyaratan: Node.js 22 atau lebih baru.

```bash
npm install
npm start
```

Atau dengan Docker dari folder utama proyek:

```bash
docker build -t roti-manis-live ./live-service
docker run --rm -p 8787:8787 -e LIVE_ALLOWED_ORIGINS='https://nama-situs.netlify.app' roti-manis-live
```

Server mendengarkan `PORT` (default `8787`). `GET /health` memeriksa layanan, sedangkan `GET /events?username=namaakun` adalah aliran Server-Sent Events untuk browser.

## Hubungkan ke situs Netlify

Setelah layanan berjalan di alamat HTTPS, atur environment variable `LIVE_SERVICE_URL` pada Netlify ke URL dasar layanan. Deploy ulang situs. Untuk pembatasan origin, atur `LIVE_ALLOWED_ORIGINS` pada layanan, misalnya `https://nama-situs.netlify.app`. Beberapa host perlu konfigurasi proxy agar koneksi SSE tidak dibuffer atau diputus terlalu cepat.

## Konfigurasi kapasitas

- `PORT=8787`
- `LIVE_ALLOWED_ORIGINS=*` (ganti dengan origin situs sendiri untuk produksi)
- `MAX_ACTIVE_STREAMS=4`
- `MAX_TOTAL_CLIENTS=80`
- `MAX_CLIENTS_PER_STREAM=30`
- `IDLE_DISCONNECT_MS=20000`
- `SIGN_API_KEY` opsional untuk provider signing jika diperlukan.

Jangan masukkan `SIGN_API_KEY` ke frontend, repo publik, atau URL yang dibagikan.

## Batasan

Konektor `tiktok-live-connector` adalah proyek reverse-engineering tidak resmi dan menggunakan provider signing pihak ketiga. TikTok dapat mengubah protokol sewaktu-waktu; beberapa event dapat tidak tersedia untuk siaran tertentu. Akun harus sedang LIVE dan dapat diakses publik. Layanan ini tidak mendaftarkan handler untuk komentar dan sengaja tidak menyediakan endpoint untuk mengirim komentar, gift, follow, atau tindakan lain ke TikTok.

Dokumentasi konektor: https://ttlc.docs.isaackogan.com/
