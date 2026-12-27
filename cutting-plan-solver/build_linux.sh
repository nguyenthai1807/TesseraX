#!/bin/sh
# Builds core/nest, the Linux core used on Vercel. Run it again after every change to nest.cpp.
# Works on any system with Python: pip install ziglang
cd "$(dirname "$0")/solver/core" && python -m ziglang c++ -target x86_64-linux-gnu.2.28 -std=c++20 -O3 -mavx2 -mfma -mbmi -mlzcnt -pthread -s nest.cpp -o nest
