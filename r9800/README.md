# Liebherr R 9800, model 3D skala 1:1

Model excavator tambang Liebherr R 9800 (backhoe) yang seluruhnya dibangun oleh Python + NumPy: geometri, tekstur PBR, ambient occlusion, encoder JPEG, dan penulis GLB. Satu satuan = satu meter.

| Berkas | Isi |
|---|---|
| `web/model/liebherr-r9800.glb` | Model jadi. Buka di Blender, Unity, Unreal, atau penampil glTF lain. |
| `web/index.html` | Penampil 3D: pose, siklus gali dengan muatan batu, masuk ke kabin, garis dimensi, arah matahari, mode malam. |
| `web/model/scene.glb`, `sky.jpg`, `mikro.png` | Latar tambang, muatan bucket, bayangan kontak, langit, dan tekstur mikro; juga dari NumPy. |

## Menjalankan

```bash
pip install numpy

python3 -m r9800.build            # model penuh: 3 atlas 4096 px (beberapa menit)
python3 -m r9800.build --cepat    # pratinjau: atlas 2048 px, sekitar 1 menit
python3 -m r9800.scene            # latar tambang dan langit
python3 -m r9800.verify           # ukur GLB jadi, bandingkan dengan tabel resmi
python3 -m r9800.check_motion     # 6 silinder (batang tidak menonjol/lepas) dan 64 slang di seluruh rentang gerak

python3 -m http.server -d r9800/web 8000   # lalu buka http://localhost:8000
```

## Susunan simpul GLB

`undercarriage` (dengan 2 x 41 pad track) dan `upper` (berputar pada sumbu tegak) berada di bawah akar. Di bawah `upper`: `boom` > `stick` > `bucket`, `rocker` > `link`, enam silinder (`barrel` dan `rod` terpisah), `ladder`, dan `slang`. Titik asal setiap simpul tepat di pin engselnya, jadi memutar simpul sama dengan menggerakkan mesin. Titik engsel, pose contoh, dan dimensi resmi tersimpan di `extras` simpul akar. Rumus linkage bucket ada di `rig.py`. Normal disimpan 8 bit (`KHR_mesh_quantization`).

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
- Interior kabin mengikuti foto kabin Liebherr R 9400 (keluarga kabin yang sama) dan data kabin di brosur R 9800: layar 10,5 inci, joystick di konsol kursi, kursi udara, kursi pelatih, dua pengendali AC. Tidak ada foto interior R 9800 yang tersedia untuk umum, jadi tata letak persisnya perkiraan.
- Gigi bucket mengikuti foto perangkat gigi di brosur bucket Liebherr; tabung pemadam mengikuti foto dek belakang di brosur R 9800.
- Detail yang tidak ada di gambar (sisi kanan, atap, belakang, pola pad, pola keausan) ditiru dari foto pabrik dan foto lapangan Liebherr.

`verify.py` membaca berkas GLB jadi dan mengukur 28 dimensi. Hasil terakhir ada di `web/model/dimensi.json`.

## Batasnya

- Mesin dan pompa hanya dimodelkan sejauh terlihat dari luar.
- Isi label dan layar adalah karangan yang wajar, bukan salinan stiker aslinya.
- Detail mikro (gores, pori cat) ditambahkan penampil dari `mikro.png`; aplikasi lain menampilkan tekstur atlas 4096 px saja.
- Tebal pelat, ukuran baut, diameter slang, dan letak blok katup adalah perkiraan dari foto.
- Ini model mandiri, bukan CAD pabrikan. Liebherr dan R 9800 adalah merek milik Liebherr.

Tekstur mengikuti mesin yang sudah bekerja: debu, lelehan kotoran, goresan bucket. Untuk mesin baru, kecilkan `film`, `streak`, dan `spl` di `bake.shade`.
