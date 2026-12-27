"""Data resmi Liebherr R 9800 (backhoe, brosur G6 hal. 24-25) dan titik engsel hasil ukur gambar."""
import numpy as np

# dimensi resmi, meter
OFFICIAL = dict(
    A=8.480, A1=10.315, A2=10.550, B=8.330, C=10.350, D=8.585, D1=8.725, E=11.700, F=3.165, G=8.780, H=7.350,
    H2=9.940, H3=10.960, K=3.600, L=8.100, N=1.630, P=3.261, Q=1.574, S=6.700, U=10.846, V=16.060, W=9.835,
    W1=11.065, X=23.910, Z=14.020, BOOM=11.750, STICK=5.000, BUCKET=4.800)

# engsel (x, z) pada pose gambar resmi
PIVOT = dict(
    boom=(0.842, 6.725),        # kaki boom ke rangka atas
    boomcyl_up=(8.000, 7.475),  # silinder boom ke boom
    boomcyl_lo=(2.500, 4.380),  # silinder boom ke rangka
    stick=(12.550, 5.740),      # boom ke stick
    stickcyl_a=(7.300, 9.585), stickcyl_b=(14.765, 6.640),
    bucketcyl_a=(14.775, 5.510), bucketcyl_b=(11.010, 0.330),
    rocker=(11.225, 1.850), link=(10.520, 0.490),
    bucket=(10.020, 1.420), bucket_link=(8.870, 0.900))
PV = {k: np.array(v, float) for k, v in PIVOT.items()}

Y_BOOMCYL, Y_CYL = 1.29, 0.68       # garis tengah silinder boom; silinder stick & bucket
BOOM_HW, STICK_HW = 0.95, 1.02      # setengah lebar balok

TRACK_Y = OFFICIAL["S"] / 2
PAD_N = 41                          # jumlah pad per sisi
