# RETROLENS — GitHub Pages

Versi web dari `RETROLENS_iPhone_AUTO_COMPLETE(2).py`.

## Upload ke GitHub Pages

1. Buat repository baru di GitHub, misalnya `RETROLENS`.
2. Upload:
   - `index.html`
   - `style.css`
   - `app.js`
3. Buka **Settings → Pages**.
4. Pilih **Deploy from a branch**.
5. Pilih branch `main` dan folder `/ (root)`.
6. Tunggu deployment selesai.
7. Buka alamat GitHub Pages dari HP.

## Catatan

Versi web menggunakan kamera browser dan MediaPipe Hand Landmarker. Kamera HP harus dibuka melalui HTTPS (GitHub Pages sudah HTTPS).

Tidak perlu Python, Flask, OpenCV, atau instalasi dependency di HP.

Model hand tracking dan runtime MediaPipe dimuat dari CDN saat halaman dibuka, sehingga koneksi internet diperlukan.

## Gesture

- Mode LENSA: bentuk L dengan dua tangan untuk frame.
- Telunjuk dengan jempol ditekuk tahan sekitar 2 detik: masuk GAMBAR.
- Mode GAMBAR: telunjuk = gambar.
- Kepal = hapus.
- Peace = berhenti menggambar.
- Telapak tangan tahan sekitar 2 detik = kembali LENSA.

## Perbedaan dari Python

Python asli memakai OpenCV untuk kamera, rendering, perspective warp, dan filter. Browser tidak menjalankan OpenCV Python secara langsung, jadi fungsi-fungsi tersebut diporting ke JavaScript/Canvas.
