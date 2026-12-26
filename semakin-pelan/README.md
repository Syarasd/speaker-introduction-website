# Semakin Pelan

Film pendek horor animasi, 3 menit 31 detik, 1920 × 1080, 24 fps, bernarasi dan berteks bahasa Indonesia.
Ceritanya berangkat dari legenda kuntilanak dan berdirinya Kota Pontianak di Sungai Kapuas, 1771.

> Kalau tawanya keras, dia masih jauh. Kalau tawanya pelan, dia sudah dekat.
> Kalau tidak terdengar apa-apa, jangan menoleh.

`index.html` adalah halaman untuk menonton filmnya, dengan salinan `film.webm` (1080p) dan `film.mp4` (720p). Berkas mutu penuh tidak disimpan di sini; buat ulang dengan langkah di bawah.
Ada bunyi meriam yang keras dan kilatan cahaya, terutama mulai menit 2:16.

## Mana yang 2,5D, mana yang 3D

- **2,5D:** awak perahu, pohon, dan kuntilanaknya digambar dengan kode sebagai lembaran pipih bergaris ukir. Setiap lembar punya relief, jadi cahaya lentera menyapu wajah dan lipatan bajunya.
- **3D:** sungai, perahu, meriam, kabut, kota, dan kameranya. Pantulan di air dihitung dari dunia yang sama.

Buka `film/set.html` lewat `tools/still.mjs` untuk melihat lokasinya dari samping kamera.

## Membuat ulang filmnya

Perlu Node 22, Playwright dengan Chromium, ffmpeg, dan Python 3 dengan `numpy`, `scipy`, dan `soundfile`. Jalankan dari folder ini.

```sh
node tools/render.mjs --jobs 2          # semua adegan ke out/shots, 4,5 sampai 7 GB memori per pekerjaan
node tools/check.mjs                    # menggambar ulang beberapa bingkai dan membandingkannya dengan hasil render
python3 sound/mix.py                    # suara ke out/sound.wav, sekitar satu setengah menit
node tools/join.mjs film                # out/semakin-pelan.mp4
node tools/join.mjs page                # film.webm (AV1 1080p) dan film.mp4 (H.264 720p) untuk halaman
```

Satu adegan saja: `node tools/render.mjs --shots cermin,hitung`. Satu gambar diam:

```sh
node tools/still.mjs semakin-pelan/film/render.html out/coba --w 1920 --h 1080 --t 100
```

## Isi folder

| Berkas | Isi |
| --- | --- |
| `film/script.js` | naskah, waktu setiap kalimat, dan urutan adegan |
| `film/shots1.js`, `shots2.js`, `shots3.js` | adegan demi adegan: tokoh, kamera, cahaya |
| `film/figures.js`, `ghost.js`, `plants.js` | gambar tokoh, hantu, dan hutan |
| `film/engine.js`, `glsl.js` | mesin garis ukir, cahaya, pantulan air |
| `sound/synth.py` | alat bunyi: tawa, meriam, air, serangga, gambus, gong |
| `sound/mix.py` | partitur dan campuran akhir |
| `sound/narasi/` | rekaman narasi |

## Sejarah dan cerita

Yang tercatat: Syarif Abdurrahman Alkadrie mendirikan Pontianak pada 23 Oktober 1771, dan meriam karbit masih dibunyikan di tepi Kapuas pada malam takbiran. Kuntilanak yang mengganggu rombongannya adalah cerita rakyat, dan keluarga keraton membantah kaitan nama kotanya dengan hantu itu. Perahu paling belakang, tujuh awaknya, dan penumpang kedelapan adalah karangan film ini. Sumbernya ada di `index.html`.

## Kredit

- Narasi: suara buatan "Slamet" dari ElevenLabs, dibuat dengan paket gratis. Menurut [aturan mereka](https://elevenlabs.io/docs/help-center/legal/can-i-publish-the-content-i-generate-on-the-platform), hasilnya tidak boleh dipakai untuk tujuan komersial, dan kalau dipublikasikan judulnya harus memuat "elevenlabs.io".
- Gambar, musik, dan semua bunyi lainnya dibuat dengan kode di folder ini.
- Huruf: IM Fell English, Libre Caslon Text, dan Amiri, berlisensi SIL Open Font License (`fonts/`).
- [three.js](https://threejs.org), lisensi MIT (`../vendor/`).
