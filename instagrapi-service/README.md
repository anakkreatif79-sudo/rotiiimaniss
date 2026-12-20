# Layanan tambahan Instagrapi untuk Roti Manis

Layanan ini opsional. UI tidak memanggil layanan ini secara langsung; Netlify Function `/.netlify/functions/api` yang menghubungkannya di sisi server.

## Fungsi yang ditambahkan

- Cadangan pengambilan link post, Reel, dan carousel Instagram bila jalur Instagram bawaan gagal.
- Cadangan data profil Instagram dan daftar postingan untuk menu Profil serta Pantau.
- Tidak mengubah HTML, CSS, JavaScript UI, tombol, label menu, atau susunan halaman.

Akun privat hanya dapat diakses bila akun Instagram yang dipasang memang memiliki izin melihat akun tersebut. Layanan ini tidak membuka akses ke akun privat yang tidak diikuti/diizinkan.

## Jalankan sebagai layanan Python terpisah

Instagrapi adalah library Python; Netlify Functions pada proyek ini tetap Node.js. Karena itu folder ini harus dijalankan sebagai layanan Python terpisah (misalnya layanan Docker di Render, Railway, atau VPS), lalu URL-nya dihubungkan ke Netlify. Jangan mengunggahnya sebagai file statis ke folder publik situs.

Persyaratan: Python 3.11 atau lebih baru. Cara Docker:

```bash
docker build -t roti-manis-ig ./instagrapi-service
docker run -p 8000:8000 \
  -e SERVICE_API_KEY='BUAT_KUNCI_PANJANG_DAN_RAHASIA' \
  -e IG_USERNAME='akun_layanan' \
  -e IG_PASSWORD='password_akun_layanan' \
  roti-manis-ig
```

Atau jalankan langsung dari folder ini:

```bash
pip install -r requirements.txt
PYTHONPATH=vendor uvicorn app:app --host 0.0.0.0 --port 8000
```

Atur variabel lingkungan berikut pada host Python:

- `SERVICE_API_KEY`: kunci rahasia acak yang panjang.
- `IG_USERNAME`: username akun Instagram layanan.
- `IG_PASSWORD`: password akun Instagram layanan.
- `IG_SESSION_PATH` (opsional): lokasi file sesi agar bisa disimpan pada disk persisten, misalnya `/var/data/ig-session.json`.

Lindungi file sesi seperti melindungi password. Jangan masukkan password, file sesi, atau kunci API ke GitHub, `index.html`, maupun chat publik. Gunakan akun khusus yang memang kamu kendalikan. Jika Instagram meminta 2FA atau pemeriksaan keamanan, selesaikan verifikasi resmi pada Instagram; kode ini tidak mencoba melewati pemeriksaan tersebut.

## Hubungkan ke Netlify

Di Netlify → Site configuration → Environment variables, tambahkan:

- `INSTAGRAPI_API_URL` = URL publik layanan Python, tanpa path `/profile` atau `/download` (contoh bentuk: `https://nama-layanan.example.com`).
- `INSTAGRAPI_API_KEY` = nilai yang sama persis dengan `SERVICE_API_KEY` pada layanan Python.

Setelah itu lakukan deploy ulang situs Netlify. Jangan letakkan kedua variabel tersebut pada kode frontend.

Jika layanan Python belum dipasang, situs tetap memakai sistem Instagram bawaan seperti sebelumnya. Kalau layanan tambahan aktif, backend mencoba Instagrapi sebagai cadangan untuk Download dan Profil/Pantau.

## Pemeriksaan

- `GET /health` harus membalas `{"ok":true}`.
- Netlify memanggil `GET /download?url=...` dan `GET /profile?username=...` dengan header `X-API-Key`.

Layanan ini memakai API Instagram tidak resmi. Instagram dapat mengubah endpoint, meminta verifikasi, membatasi permintaan, atau mengeluarkan sesi. Keberhasilan tidak dijamin untuk setiap akun atau setiap postingan.
