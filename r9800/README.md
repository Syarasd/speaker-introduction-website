# Liebherr R 9800, model 3D skala 1:1

Model excavator tambang Liebherr R 9800 (backhoe) yang dibangun oleh Python + NumPy: geometri, pengecatan dan keausan, ambient occlusion, encoder JPEG, dan penulis GLB. Permukaannya memakai pindaian foto berlisensi CC0, dan mesinnya bisa dikemudikan dengan stik PS5. Satu satuan = satu meter.

| Berkas | Isi |
|---|---|
| `web/model/liebherr-r9800.glb`, `atas.glb`, `kabin.glb` | Model jadi dalam tiga berkas: undercarriage + attachment + slang, rumah atas + tangga, dan interior kabin (simpul `isi_atas` dan `isi_kabin` digantung di bawah `upper`). Tombol **Unduh model GLB** di penampil menyatukannya menjadi satu berkas. |
| `web/index.html` | Penampil 3D dan mode kemudi. `app.js` penampil, `bahan.js` bahan pindaian, `medan.js` tanah yang bisa digali, `kemudi.js` stik, hidrolik, kamera, suara. |
| `web/model/scene.glb`, `medan.png`, `kontak.png` | Dinding pit, bongkah batu, muatan bucket; peta tinggi lantai 128 x 128 m; bayangan kontak. |
| `web/model/detail/`, `topeng/`, `langit.jpg`, `cahaya.png` | Detail pindaian, topeng keausan, langit HDR. |

## Menjalankan

```bash
pip install numpy pillow           # Pillow hanya untuk membaca JPEG pindaian dan menulis huruf label

python3 -m r9800.scan             # sekali saja: unduh pindaian CC0 (~370 MB ke r9800/.scan), kemas detail dan langit
python3 -m r9800.build            # model penuh: 6 atlas 4096 px
python3 -m r9800.build --cepat    # pratinjau: atlas 2048 px, sekitar 2 menit
python3 -m r9800.scene            # medan dan batu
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

Pola tuas mengikuti pola ISO yang umum di excavator. Kecepatan ayun (3,6 rpm) dan jalan (2,6 km/jam) dari brosur; kecepatan silinder perkiraan. Tanah digali sebagai peta tinggi 12,5 cm: volume yang terpotong masuk bucket (47,5 m3 = 86 t), sisanya menumpuk, dan lereng gembur longsor sendiri.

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
- Ini model mandiri, bukan CAD pabrikan. Liebherr dan R 9800 adalah merek milik Liebherr.

Tekstur mengikuti mesin yang sudah bekerja: debu, lelehan kotoran, goresan bucket. Untuk mesin baru, kecilkan `film`, `streak`, dan `spl` di `bake.shade`.
