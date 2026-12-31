#!/bin/sh
# Compiles the WebAssembly trials. Needs clang and wasm-ld (Ubuntu: clang, lld).
cd "$(dirname "$0")" || exit 1
common="--target=wasm32 -O3 -msimd128 -nostdlib -Wl,--no-entry -Wl,--import-memory"
shared="-mbulk-memory -matomics -mmutable-globals -Wl,--shared-memory -Wl,--max-memory=268435456 -Wl,-z,stack-size=65536 -Wl,--export=__stack_pointer"
clang $common $shared -o packed.wasm grains.c && clang $common $shared -DSPLIT -o split.wasm grains.c &&
clang $common -mnontrapping-fptoint -o rewind.wasm rewind.c
