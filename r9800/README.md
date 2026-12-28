# Liebherr R 9800, model 3D skala 1:1

Model excavator tambang Liebherr R 9800 (backhoe) yang dibangun oleh Python + NumPy: geometri, pengecatan dan keausan, ambient occlusion, encoder JPEG, dan penulis GLB. Permukaannya memakai pindaian foto berlisensi CC0, dan mesinnya bisa dikemudikan dengan stik PS5. Satu satuan = satu meter.

| Berkas | Isi |
|---|---|
| `web/model/liebherr-r9800.glb`, `atas.glb`, `kabin.glb` | Model jadi dalam tiga berkas: undercarriage + attachment + slang, rumah atas + tangga, dan interior kabin (simpul `isi_atas` dan `isi_kabin` digantung di bawah `upper`). Tombol **Unduh model GLB** di penampil menyatukannya menjadi satu berkas. |
| `web/index.html` | Penampil 3D dan mode kemudi. `app.js` penampil, `bahan.js` bahan pindaian, `medan.js` gambar tanah, batu, dan muatan, `kemudi.js` stik, kamera, suara, debu, papan angka. |
| `web/config.js` | **Semua angka penyetelan** beserta satuan: batas sendi, hidrolik, lapisan tanah, muatan, batu, badan mesin, warna tanah, mutu gambar. `rig.py` membaca batas sendi dari sini juga. |
| `web/dunia.js` | Satu langkah fisika (1/60 s) yang menyatukan `gerak.js` linkage, `mesin.js` badan di atas track, `bak.js` potongan dan muatan bucket, `kerikil.js` batu lepas, `tanah.js` petak tanah dan longsor, `dasar.js` muka awal. Tanpa three.js, jadi bisa diuji di Node. |
| `web/operator.js` | Operator otomatis yang memegang tuas: tombol **Siklus gali** dan semua uji panjang. |
| `web/model/scene.glb`, `tambang.png`, `kontak.png` | Bentuk batu; peta tambang 1 km (tinggi 16 bit, gembur, kekerasan, kekasaran); bayangan kontak. |
| `uji/` | Uji fisika tanpa peramban. |
| `web/model/detail/`, `topeng/`, `langit.jpg`, `cahaya.png` | Detail pindaian, topeng keausan, langit HDR. |

## Menjalankan

```bash
pip install numpy pillow           # Pillow hanya untuk membaca JPEG pindaian dan menulis huruf label

python3 -m r9800.scan             # sekali saja: unduh pindaian CC0 (~370 MB ke r9800/.scan), kemas detail dan langit
python3 -m r9800.build            # model penuh: 6 atlas 4096 px
python3 -m r9800.build --cepat    # pratinjau: atlas 2048 px, sekitar 2 menit
python3 -m r9800.scene            # peta tambang 1 km dan bentuk batu, sekitar 20 detik
python3 -m r9800.verify           # ukur GLB jadi, bandingkan dengan tabel resmi
python3 -m r9800.check_motion     # 6 silinder (batang tidak menonjol/lepas) dan 64 slang di seluruh rentang gerak

python3 -m http.server -d r9800/web 8000   # lalu buka http://localhost:8000
```

## Mengemudi dengan stik PS5

Sambungkan DualSense lewat USB atau Bluetooth, buka penampil di Chrome atau Edge, tekan satu tombol stik, lalu tekan ✕ atau **Kemudikan excavator**. Tanpa stik, papan ketik bisa dipakai.

| Stik | Gerak | Papan ketik |
|---|---|---|
| Stik kiri ←→ / ↑↓ | Ayun / stick | A D / W S |
| Stik kanan ↑↓ / ←→ | Boom / bucket | ↑ ↓ / ← → |
| L2, R2 (tahan L1, R1 = mundur) | Track kiri, kanan | Q E (Z C) |
| Tombol arah, R3 | Putar kamera, luruskan | J L I K |
| △ ○ ✕ □ | Kamera, klakson, lampu, tangga | V H F G |
| L3, touchpad, Create, Options | Jalan cepat 4x, malam, ulang dari awal, daftar tombol | Shift N R / |

Pola tuas mengikuti pola ISO yang umum di excavator. Kecepatan ayun (3,6 rpm) dan jalan (2,6 km/jam) dari brosur; kecepatan silinder perkiraan. F3 membuka panel uji: FPS, jumlah batu, sudut bucket, muatan, kedalaman, neraca material, tombol lubang uji sampai ribuan meter, dan truk pengangkut muatan. Mutu gambar (Rendah, Sedang, Tinggi) dipilih di panel samping.

## Tanah, muatan, dan fisika

- **Bucket** bergerak dari -30 sampai +128 derajat. Batasnya datang dari linkage: di -36 gigi menyentuh stick, di +130 rocker menyentuh badan stick.
- **Tanah** terdiri dari petak 4 x 4 m dengan sel 12,5 cm. Jendela 128 m di sekitar mesin aktif; petak yang pernah diubah disimpan, jadi lubang tetap ada saat ditinggal dan didatangi lagi. Tinggi sel tidak punya batas bawah. Lapisan ditentukan kedalaman: kerikil kering, kerikil lembap, kerikil berlempung, lalu batuan yang terus berlanjut.
- **Menggali**: badan bucket disapu di antara dua langkah dan hanya tanah yang dilewatinya yang terpotong. Tahanan dihitung dari luas potongan dan kekerasan lapisan; hidrolik melambat, bisa macet, dan tanah mendorong balik badan mesin.
- **Muatan** berupa permukaan butiran di dalam bucket. Gravitasi efektifnya memperhitungkan percepatan ayun, sentrifugal, pengereman, dan kemiringan, jadi muatan bergeser lalu tumpah lewat tepi yang benar.
- **Batu** yang tumpah mewarisi kecepatan bucket, memantul sedikit, menggelinding, lalu menyatu dengan tanah. Tiap batu membawa volume nyata.
- **Neraca material**: tanah yang diambil = muatan + batu di udara + tumpukan. Volume dihitung dalam m3 padat; kerikil gembur mengembang 12 % (bisa disetel).
- **Mesin** adalah benda tegar di atas 114 titik sentuh track: miring, ambles, meluncur, dan bisa terguling.

## Uji

```bash
node r9800/uji/bucket.mjs     # sapuan penuh bucket, linkage, muatan munjung, pengosongan
node r9800/uji/ayun.mjs       # ayun pelan lawan rem mendadak
node r9800/uji/tuang.mjs      # sudut dan volume tumpukan
node r9800/uji/neraca.mjs 20  # 20 siklus gali dan tuang
node r9800/uji/petak.mjs      # galian utuh setelah ditinggal pergi
node r9800/uji/mesin.mjs      # menanjak, meluncur, terguling
node r9800/uji/dalam.mjs 6 .33 45   # menggali ramp dan menuruninya 6 m, mulai dari kedalaman 45 m
node --expose-gc r9800/uji/stabil.mjs 10   # 10 menit menggali tanpa henti
```

## Susunan simpul GLB

`undercarriage` (dengan 2 x 41 pad track) dan `upper` (berputar pada sumbu tegak) berada di bawah akar. Di bawah `upper`: `boom` > `stick` > `bucket`, `rocker` > `link`, enam silinder (`barrel` dan `rod` terpisah), dan `slang`; `ladder` ada di `atas.glb`, `tuas_*` dan `pedal_*` di `kabin.glb`. Roda gigi (`roda_*`) dan idler (`idler_*`) terpisah supaya berputar bersama track. Titik asal setiap simpul tepat di pin engselnya, jadi memutar simpul sama dengan menggerakkan mesin. Titik engsel, pose contoh, dan dimensi resmi tersimpan di `extras` simpul akar. Rumus linkage bucket ada di `rig.py`. Normal disimpan 8 bit (`KHR_mesh_quantization`).

Pose bawaan sama dengan gambar dimensi di brosur, sehingga semua ukuran bisa langsung diperiksa.

## Jalur slang

Rutenya mengikuti render CAD dan foto lapangan Liebherr (`hydraulics.py`):

| Dari | Ke | Jumlah |
|---|---|---|
| Blok katup di belakang kaki boom | 20 pipa baja di punggung boom | 20 slang U |
| Palang klem punggung | Silinder stick (pangkal, dan pipa ke ujung rod) | 2 x 4 |
| Palang klem punggung | Pipa di atas boom | 2 x 4 |
| Blok T di sisi boom | Silinder boom, pangkal dan gland | 2 x 4 |
| Ujung boom | Braket sisir di stick | 2 x 4, ditambah 2 x 2 slang grease |
| Braket stick, melingkari ekor stick | Silinder bucket | 2 x 4 |
| Sambungan putar di balok tengah | Empat motor jalan per sisi | 2 x 8 (diam) |
| Manifold tengah | Empat motor ayun | 8 (diam) |

Bentuk slang dihitung sebagai batang elastis berpanjang tetap dengan ujung terjepit di fitting. Penampil memakai solver yang sama, jadi slang ikut melentur saat mesin bergerak. Di aplikasi lain, bentuk slang di GLB berlaku untuk pose bawaan; titik jepit dan panjangnya ada di `extras` tiap simpul slang.

## Sumber ukuran

- Tabel dimensi dan gambar ortografis: brosur resmi Liebherr R 9800 G6 (edisi Desember 2025), hal. 24-25. Kontur boom, stick, bucket, rangka track, dan huruf merek diukur dari kurva vektor gambar itu (`profiles.py`).
- Lebar yang tidak tercantum (boom, stick, bos silinder) dihitung dari render 3/4 di brosur yang sama melalui kalibrasi kamera, lalu dibulatkan.
- Interior kabin mengikuti foto kabin dan foto layar di [halaman produk R 9800 G6](https://www.liebherr.com/en-gb/mining-equipment/equipment/mining-excavators/r9800-4348371), dilengkapi foto kabin R 9400 untuk sudut yang tidak terlihat. Ukuran tiap panel perkiraan.
- Gigi bucket mengikuti foto perangkat gigi di brosur bucket Liebherr; tabung pemadam mengikuti foto dek belakang di brosur R 9800.
- Pindaian permukaan (CC0): [ambientCG](https://ambientcg.com) (PaintedMetal012, Rust004, Metal021, Metal022, Ground103, Gravel040, Rubber004, Leather037, Plastic018A, Fabric030, DiamondPlate008C, Leaking001/004/012C, SurfaceImperfections017/019, Scratches004, Fingerprints002) dan [Poly Haven](https://polyhaven.com) (green_metal_rust, rocky_trail, rock_face_03, rock_boulder_dry, langit kloofendal_48d_partly_cloudy_puresky).
- Detail yang tidak ada di gambar (sisi kanan, atap, belakang, pola pad, pola keausan) ditiru dari foto pabrik dan foto lapangan Liebherr.

`verify.py` membaca berkas GLB jadi dan mengukur 28 dimensi. Hasil terakhir ada di `web/model/dimensi.json`.

## Batasnya

- Mesin dan pompa hanya dimodelkan sejauh terlihat dari luar.
- Isi label dan layar adalah karangan yang wajar, bukan salinan stiker aslinya.
- Detail milimeter (serpih cat, pori kulit, butir tanah) ditambahkan penampil dari `detail/` dan `topeng/`; aplikasi lain menampilkan tekstur atlas 4096 px saja.
- Tebal pelat, ukuran baut, diameter slang, dan letak blok katup adalah perkiraan dari foto.
- Tanah adalah peta tinggi: tidak ada gua atau tebing menggantung. Tebing yang digerowoti langsung runtuh.
- Gaya gali 1.760 kN (stick) dan 1.980 kN (bucket) adalah angka resmi; gaya boom dan ayun, massa tiap bagian, serta kekerasan lapisan adalah perkiraan.
- Batu yang bergerak tidak saling bertabrakan; mereka hanya membentur tanah.
- Ini model mandiri, bukan CAD pabrikan. Liebherr dan R 9800 adalah merek milik Liebherr.

Tekstur mengikuti mesin yang sudah bekerja: debu, lelehan kotoran, goresan bucket. Untuk mesin baru, kecilkan `film`, `streak`, dan `spl` di `bake.shade`.
