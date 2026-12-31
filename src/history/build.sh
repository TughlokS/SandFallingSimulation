#!/bin/sh
# Compiles save.c into save-wasm.js. Needs clang and wasm-ld (Ubuntu: clang, lld).
cd "$(dirname "$0")" || exit 1
clang --target=wasm32 -O3 -msimd128 -nostdlib -Wl,--no-entry -Wl,--strip-all -o save.wasm save.c || exit 1
{
    echo '// Made from save.c by build.sh. In a script instead of a file of its own, so it is there from the start.'
    echo "export default '$(base64 -w0 save.wasm)';"
} > save-wasm.js
rm save.wasm
