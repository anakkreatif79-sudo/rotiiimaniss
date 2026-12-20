# Layanan tambahan Instagrapi untuk Roti Manis

Layanan ini adalah fallback opsional yang dipanggil oleh Netlify Function `/.netlify/functions/api` dari sisi server. Mode awal mencoba endpoint publik anonim tanpa login Instagram.

## Fungsi yang ditambahkan

- Cadangan pengambilan link post, Reel, dan carousel Instagram bila jalur Instagram bawaan gagal.
- Cadangan data profil Instagram dan daftar postingan untuk menu Profil serta Pantau.
- Endpoint `/stories` memakai Instagrapi, lalu Instaloader (open-source) jika sesi Instagram resmi milik pengelola tersedia.
- Endpoint `/tiktok-stories` dan `/tiktok-story-link` memakai tt-dlp (open-source) sebagai fallback Story TikTok. File sementara disajikan lewat URL bertoken acak selama 30 menit.
- Tidak mengubah HTML, CSS, JavaScript UI, tombol, label menu, atau susunan halaman.

Akun privat hanya dapat diakses bila akun Instagram yang dipasang memang memiliki izin melihat akun tersebut. Layanan ini tidak membuka akses ke akun privat yang tidak diikuti/diizinkan.

## Jalankan sebagai layanan Python terpisah

Instagrapi adalah library Python; Netlify Functions pada proyek ini tetap Node.js. Karena itu folder ini harus dijalankan sebagai layanan Python terpisah (misalnya layanan Docker di Render, Railway, atau VPS), lalu URL-nya dihubungkan ke Netlify. Jangan mengunggahnya sebagai file statis ke folder publik situs.

Persyaratan: Python 3.11 atau lebih baru. Mode publik tidak membutuhkan `IG_USERNAME`/`IG_PASSWORD`; kredensial hanya opsional jika kamu ingin menggunakan akun layanan yang kamu kendalikan. Cara Docker:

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

- `SERVICE_API_KEY`: kunci rahasia acak yang panjang (wajib).
- `IG_USERNAME`: opsional; username akun Instagram layanan yang kamu kendalikan.
- `IG_PASSWORD`: opsional; password akun tersebut, wajib diisi jika `IG_USERNAME` diisi.
- `IG_SESSION_PATH` (opsional): lokasi file sesi agar bisa disimpan pada disk persisten, misalnya `/var/data/ig-session.json`.

Lindungi file sesi seperti melindungi password. Jangan masukkan password, file sesi, atau kunci API ke GitHub, `index.html`, maupun chat publik. Gunakan akun khusus yang memang kamu kendalikan. Jika Instagram meminta 2FA atau pemeriksaan keamanan, selesaikan verifikasi resmi pada Instagram; kode ini tidak mencoba melewati pemeriksaan tersebut.

## Instagram Story yang memerlukan sesi login

Instaloader 4.16.1 menjadi jalur cadangan bila Instagrapi tidak dapat membaca Story. Dokumentasi resmi Instaloader menjelaskan bahwa pengambilan Story dengan `get_stories()` memerlukan login. Gunakan akun layanan yang kamu kendalikan dan yang memang berhak melihat Story tersebut.

Pilihan konfigurasi pada service:

- `IG_USERNAME` + `IG_PASSWORD`: dipakai bersama untuk membuat sesi; simpan hanya di Environment Variables, jangan di GitHub.
- `INSTALOADER_SESSION_B64` (lebih disarankan daripada password): isi Base64 dari file sesi Instaloader untuk akun yang sama dengan `IG_USERNAME`. File sesi berisi token login, perlakukan seperti password.
- `INSTALOADER_SESSION_PATH`: lokasi sesi sementara, default `/tmp/roti-manis-instaloader.session`.

Render Free menggunakan filesystem sementara. Karena itu variabel `INSTALOADER_SESSION_B64` membantu memuat ulang sesi setelah service restart. Login dapat tetap diminta oleh Instagram dan tidak ada cara sah untuk melewati checkpoint/2FA.

## TikTok Story fallback (tt-dlp)

Dockerfile memasang [bajaam/tt-dlp](https://github.com/bajaam/tt-dlp) dari branch `main` sebagai dependency build. Jika pemasangan gagal, build service berhenti dan log Render menunjukkan error; jangan menganggap fallback Story aktif sebelum `/health` menunjukkan `tiktok_story_downloader: true`.

- `TIKTOK_COOKIES_B64` (opsional): Base64 dari file cookie TikTok format Netscape. Cookie hanya diperlukan bila TikTok meminta sesi untuk daftar Story aktif. Jangan commit cookie ke GitHub.

Di Windows PowerShell, setelah mengekspor `cookies.txt` dalam format Netscape dari browser yang kamu gunakan sendiri, buat nilai Base64 dengan:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\path\cookies.txt"))
```

Salin hasilnya ke Environment Variables service Render sebagai `TIKTOK_COOKIES_B64`. File cookie berisi akses login; jangan kirim ke orang lain atau masukkan ke repository publik.
- Menu Story tetap menerima username; bila TikWM tidak mengembalikan Story, Netlify mencoba endpoint `/tiktok-stories`.
- Link Story TikTok langsung juga didukung melalui endpoint `/tiktok-story-link`.
- Hasil tt-dlp disajikan dari file sementara yang hanya tersedia lewat token acak selama 30 menit; ambil file segera.

Proyek tt-dlp menyatakan Story aktif profil menggunakan feed Story yang dapat memerlukan login/cookie; expired Story tidak dapat dipulihkan. Ini fallback best-effort, bukan jaminan untuk semua akun.

## Hubungkan ke Netlify

Di Netlify → Site configuration → Environment variables, tambahkan:

- `INSTAGRAPI_API_URL` = URL publik layanan Python, tanpa path `/profile` atau `/download` (contoh bentuk: `https://nama-layanan.example.com`).
- `INSTAGRAPI_API_KEY` = nilai yang sama persis dengan `SERVICE_API_KEY` pada layanan Python.

Setelah itu lakukan deploy ulang situs Netlify. Jangan letakkan kedua variabel tersebut pada kode frontend.

Jika layanan Python belum dipasang, situs tetap memakai sistem Instagram bawaan seperti sebelumnya. Kalau layanan tambahan aktif, backend mencoba Instagrapi sebagai cadangan untuk Download dan Profil/Pantau.

## Pemeriksaan

- `GET /health` harus membalas `{"ok":true}` dan objek `features`; `tiktok_story_downloader` harus bernilai `true` jika instalasi tt-dlp berhasil. `instagram_story_session` baru bernilai `true` setelah akun/sesi Instaloader dikonfigurasi.
- Netlify memanggil `/download`, `/profile`, `/stories`, `/tiktok-stories`, dan `/tiktok-story-link` dengan header `X-API-Key`.
- `/tiktok-story-file/{token}` tidak memakai API key karena URL-nya memiliki token acak sementara; link kedaluwarsa setelah 30 menit.

Layanan ini memakai API Instagram tidak resmi. Instagram dapat mengubah endpoint, meminta verifikasi, membatasi permintaan, atau mengeluarkan sesi. Keberhasilan tidak dijamin untuk setiap akun atau setiap postingan.
