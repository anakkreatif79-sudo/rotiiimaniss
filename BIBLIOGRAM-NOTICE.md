# Pemberitahuan: kode dari Bibliogram

Bagian "Cadangan Bibliogram" dan "RSS profil Instagram" di `netlify/functions/api.js` memakai logika yang diport dari Bibliogram:

- Proyek: Bibliogram oleh cloudrac3r (Cadence), https://github.com/cloudrac3r/bibliogram
- Lisensi: GNU Affero General Public License v3.0 only (AGPL-3.0-only), https://www.gnu.org/licenses/agpl-3.0.html
- Bagian yang diport: pengambilan `window._sharedData` dari halaman profil, query GraphQL timeline dan shortcode (`collectors.js`), pembersihan caption, dan format feed RSS.
- Tidak diport: server Pinski, template pug, sass, image proxy GraphicsMagick.

AGPL-3.0 mewajibkan karya turunan yang dilayani lewat jaringan menyediakan kode sumbernya kepada penggunanya, dengan lisensi yang sama. Kalau situs ini dipublikasikan, simpan berkas ini dan sediakan akses ke kode sumber situsnya. Ini bukan nasihat hukum; kalau ragu, tanyakan ke ahli hukum.
