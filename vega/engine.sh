#!/bin/bash
# Builds the Prismatic Engine for Fire TV sticks, as the folder PRISMATIC_VEGA names for build.mjs.
#   engine.sh <engine checkout> <work folder> <output folder>
# VEGA_SDK names the folder of the Vega SDK that holds "packages". The engine's README has the
# tools this needs.
set -euo pipefail

[ $# = 3 ] || { echo "usage: $0 <engine checkout> <work folder> <output folder>" >&2; exit 1; }
engine=$(realpath "$1")
work=$(realpath -m "$2")
out=$(realpath -m "$3")
triple=armv7-unknown-linux-gnueabihf
in_sdk() { echo "${VEGA_SDK:?set VEGA_SDK to the folder of a Vega SDK}"/packages/"$1"/*/AL2_x86_64/DEV.STD.PTHREAD/build/"$2"; }

cd "$engine"
tools/ffmpeg/vega.sh "$work/ffmpeg" "$work/prefix"

export PRISMATIC_FFMPEG_PREFIX=$work/prefix CARGO_TARGET_DIR=$work/target
export CARGO_TARGET_ARMV7_UNKNOWN_LINUX_GNUEABIHF_LINKER=$engine/tools/vega/cc
export CARGO_TARGET_ARMV7_UNKNOWN_LINUX_GNUEABIHF_RUSTFLAGS='--cfg target_vendor="vega" -A explicit_builtin_cfgs_in_flags -C target-cpu=cortex-a7'
export CC_armv7_unknown_linux_gnueabihf=$engine/tools/vega/cc
export CXX_armv7_unknown_linux_gnueabihf=$engine/tools/vega/c++
AR_armv7_unknown_linux_gnueabihf=$(in_sdk VodkaClangLinux linux/bin/llvm-ar)
BINDGEN_EXTRA_CLANG_ARGS_armv7_unknown_linux_gnueabihf=--sysroot=$(in_sdk VodkaSysrootArmv7 sysroot-armv7)
export AR_armv7_unknown_linux_gnueabihf BINDGEN_EXTRA_CLANG_ARGS_armv7_unknown_linux_gnueabihf
tools/release.sh --features codecs --target $triple

rm -rf "$out"
mkdir -p "$(dirname "$out")"
cp -R "$work/target/$triple/release/vega" "$out"
