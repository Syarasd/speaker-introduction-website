// The script: what is said, when, and what is written under it. Seconds. take/from/to: where the words sit in the recording.
// Read by the film (captions, cues) and by the sound mix.
export const FPS = 24, END = 211;
const L = (id, at, take, from, to, text, o = {}) => ({ id, at, take, from, to, text, ...o });
export const LINES = [
  L('aturan', 7.0, 'a', 0.16, 3.60, 'Di sungai ini, ada satu aturan.'),
  L('keras', 11.3, 'a', 4.16, 7.36, 'Kalau tawanya keras… dia masih jauh.'),
  L('pelan', 15.8, 'a', 8.88, 10.28, 'Kalau tawanya pelan…', { soft: 1 }),
  L('1771', 24.9, 'a', 11.99, 14.48, 'Tahun 1771.'),
  L('perahu', 27.9, 'a', 14.88, 19.76, 'Empat belas perahu menyusuri Kapuas, mencari tanah untuk sebuah kota.'),
  L('syarif', 34.0, 'a', 20.30, 22.56, 'Syarif Abdurrahman di perahu terdepan.'),
  L('kami', 37.2, 'a', 22.88, 25.28, 'Kami, di perahu paling belakang.'),
  L('bertujuh', 39.95, 'a', 25.52, 26.16, 'Bertujuh.'),
  L('termuda', 41.5, 'a', 27.26, 29.64, 'Aku yang termuda, menjaga meriam.'),
  L('tertua', 44.8, 'a', 29.92, 32.56, 'Pak Long yang tertua… menjaga kami.'),
  L('malam1', 48.9, 'b', 0.24, 3.56, 'Malam pertama, hutan itu tertawa.'),
  L('kerasan', 56.2, 'b', 4.88, 6.20, 'Keras sekali.'),
  L('berhenti', 58.0, 'b', 6.56, 8.80, 'Semua orang berhenti mendayung.'),
  L('senyum', 61.7, 'b', 9.34, 11.12, 'Cuma Pak Long yang tersenyum.'),
  L('syukur', 64.2, 'b', 11.52, 13.12, '“Syukur,” katanya.'),
  L('jauh', 66.3, 'b', 13.36, 14.24, '“Masih jauh.”'),
  L('malam2', 69.0, 'b', 15.19, 18.76, 'Malam kedua, sungai berbau bunga kamboja.'),
  L('separuh', 74.0, 'b', 19.33, 21.96, 'Dan tawanya… tinggal separuh.'),
  L('subuh', 80.2, 'b', 22.62, 25.96, 'Menjelang subuh, perahu di depan kami hanyut kembali.'),
  L('lampu', 84.2, 'b', 26.24, 27.84, 'Lampunya masih menyala.'),
  L('orang', 86.6, 'b', 28.24, 30.12, 'Orangnya tidak ada.'),
  L('malam3', 90.9, 'b', 30.64, 33.20, 'Malam ketiga, hutan diam.'),
  L('jangkrik', 94.0, 'b', 33.52, 34.76, 'Tidak ada jangkrik.'),
  L('tawa', 95.8, 'b', 34.96, 36.24, 'Tidak ada tawa.'),
  L('lega', 97.9, 'b', 36.77, 37.68, 'Aku lega.'),
  L('pergi', 99.2, 'b', 37.92, 39.68, 'Kukira dia sudah pergi.'),
  L('hitung', 102.4, 'b', 40.24, 43.12, 'Lalu aku menghitung orang di perahu kami.'),
  L('n1', 106.1, 'b', 43.52, 44.48, 'Satu…'), L('n2', 107.9, 'b', 44.88, 45.72, 'Dua…'), L('n3', 109.6, 'b', 46.06, 46.88, 'Tiga…'), L('n4', 111.2, 'b', 47.38, 47.96, 'Empat…'), L('n5', 112.7, 'b', 48.24, 49.00, 'Lima…'),
  L('n6', 114.6, 'b', 49.41, 50.92, 'Aku, enam…'), L('n7', 117.0, 'b', 51.26, 52.96, 'Pak Long… tujuh.'), L('n8', 120.6, 'b', 53.36, 54.36, 'Delapan.', { soft: 1 }),
  L('menoleh', 123.6, 'b', 54.80, 56.24, 'Pak Long tidak menoleh.'),
  L('telunjuk', 125.9, 'b', 56.48, 58.60, 'Dia cuma menaruh telunjuk di bibir…'),
  L('menunjuk', 130.0, 'b', 58.80, 60.08, 'lalu menunjuk meriam.'),
  L('asap', 149.4, 'c', 0.16, 4.56, 'Waktu asap menipis, yang kedelapan sudah tidak ada.'),
  L('ketujuh', 155.4, 'c', 5.57, 6.68, 'Yang ketujuh juga.', { soft: 1 }),
  L('jatuh', 159.6, 'c', 7.99, 14.32, 'Di tempat peluru meriam jatuh, orang mendirikan masjid, istana, lalu sebuah kota.', { split: ['Di tempat peluru meriam jatuh,', 'orang mendirikan masjid, istana, lalu sebuah kota.'], cut: 2.15, ink: 1 }),
  L('nama', 167.3, 'c', 14.93, 18.48, 'Dan kota itu… mereka namai dengan nama dia.', { ink: 1, night: [168.8, 169.02] }),
  L('takbiran', 175.4, 'c', 19.20, 24.56, 'Sampai sekarang, tiap malam takbiran, meriam masih dibunyikan di tepi Kapuas.', { split: ['Sampai sekarang, tiap malam takbiran,', 'meriam masih dibunyikan di tepi Kapuas.'], cut: 2.5 }),
  L('merayakan', 182.7, 'c', 24.88, 27.32, 'Kata orang, untuk merayakan.'),
  L('untukapa', 187.4, 'c', 27.91, 29.12, 'Aku tahu untuk apa.'),
  L('tidur', 190.6, 'c', 30.16, 35.60, 'Jadi, kalau malam ini kau dengar tawa yang keras… tidurlah. Dia jauh.', { soft: 1, split: ['Jadi, kalau malam ini kau dengar tawa yang keras…', 'tidurlah. Dia jauh.'], cut: 3.2 }),
  L('apaapa', 197.8, 'c', 36.63, 39.28, 'Tapi kalau kau tidak dengar apa-apa…'),
];
export const at = (id) => LINES.find((l) => l.id === id).at, until = (id) => { const l = LINES.find((q) => q.id === id); return l.at + l.to - l.from; };
// Everything the ear and the eye have to agree on.
export const CUE = {
  paddle: [5.6, 8.4, 13.2], hush: 17.25, title: 19.4, titleBeats: [19.4, 19.95, 21.35, 21.85, 22.3, 22.7, 23.05, 23.35],
  laugh1: 52.4, laugh1b: 54.3, freeze: 58.1, smile: 62.9, laugh2: 76.9, night3: 89.6,
  shoulder: 128.2, point: 129.8, match: 132.4, touch: 134.6, boom: [136.2, 138.6, 140.8, 142.8, 144.5], faceEnd: 146.7, hi: 147.3,
  masjid: 162.55, istana: 163.45, kota: 164.5, roll: 168.6, log: [181.4, 185.8], fire: [176.0, 178.2, 179.7, 183.6], lastHi: 204.3, credit: 206.2,
};
// Shots: [id, start]. Each lasts until the next one begins.
export const CUTS = [['buka', 0], ['aturan', 4.6], ['judul', 19.0], ['konvoi', 23.8], ['syarif', 33.6], ['kami', 36.8], ['bocah', 41.0], ['paklong', 44.4], ['tawa1', 48.2], ['beku', 57.6], ['senyum', 61.2], ['kamboja', 68.2], ['tawa2', 73.6], ['kosong', 79.4], ['cermin', 89.6], ['hitung', 101.6], ['telunjuk', 123.0], ['tunjuk', 129.6], ['sumbu', 132.2], ['dentum', 136.2], ['subuh', 148.2], ['kota', 158.6], ['takbiran', 174.4], ['gelap', 189.4], ['kredit', 206.0]];
