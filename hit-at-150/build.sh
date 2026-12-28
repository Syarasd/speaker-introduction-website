#!/bin/sh
# Compiles the renderer and the synthesiser into build/
set -e
cd "$(dirname "$0")"; mkdir -p build
CXX="${CXX:-g++}"; FLAGS="-std=c++20 -O3 -march=native -ffast-math -pthread -Wall -Wno-misleading-indentation -Wno-unused-variable"
$CXX $FLAGS src/main.cpp -o build/film
[ -f src/synth.cpp ] && $CXX $FLAGS src/synth.cpp -o build/synth || true
