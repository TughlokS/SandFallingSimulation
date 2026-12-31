// Saves one chunk for rewind, like saveSlowly in playback.js but eight cells at a time.
// Run build.sh after a change: save-wasm.js holds the result.

#include <wasm_simd128.h>

#define CHUNK 32
#define BIG 12582912.f // 1.5 * 2^23. Added to a small number, it leaves the nearest whole one in the lowest bits.

// Four temperatures as whole eighths of a degree, rounded like Math.round.
static inline v128_t eighths(const float *temp) {
    v128_t exact = wasm_f32x4_mul(wasm_v128_load(temp), wasm_f32x4_splat(8));
    v128_t big = wasm_f32x4_add(exact, wasm_f32x4_splat(BIG));
    v128_t left = wasm_f32x4_sub(exact, wasm_f32x4_sub(big, wasm_f32x4_splat(BIG)));
    // A half goes to the nearest even number that way, and it has to go up.
    return wasm_i32x4_sub(big, wasm_f32x4_eq(left, wasm_f32x4_splat(0.5f)));
}

static inline v128_t store(v128_t *shown, v128_t *out, v128_t now) {
    v128_t delta = wasm_v128_xor(wasm_v128_load(shown), now);
    wasm_v128_store(shown, now);
    wasm_v128_store(out, delta);
    return delta;
}

// For chunks with whole rows. width: cells from one row to the next. Returns 0 when nothing changed.
__attribute__((export_name("save")))
int save(int rows, int width, const uint8_t *cells, const uint8_t *shade, const int8_t *vy, const int16_t *life,
    const float *temp, int32_t *shown, int16_t *shownTemps, int32_t *out, int16_t *outTemps) {
    v128_t differs = wasm_i32x4_splat(0);
    for (int skip = width - CHUNK; rows > 0; rows--, cells += skip, shade += skip, vy += skip, life += skip, temp += skip) {
        for (int x = 0; x < CHUNK; x += 8, cells += 8, shade += 8, vy += 8, life += 8, temp += 8, shown += 8, shownTemps += 8, out += 8, outTemps += 8) {
            // World.packCell, as its lower and its upper 16 bits.
            v128_t type = wasm_u16x8_load8x8(cells), speed = wasm_i16x8_load8x8(vy), some = wasm_i16x8_ne(type, wasm_i16x8_splat(0));
            v128_t low = wasm_v128_or(type, wasm_v128_or(wasm_i16x8_shl(wasm_u16x8_load8x8(shade), 5), wasm_i16x8_shl(speed, 10)));
            v128_t high = wasm_v128_or(wasm_i16x8_shr(speed, 6), wasm_i16x8_shl(wasm_v128_load(life), 1));
            low = wasm_v128_and(low, some);
            high = wasm_v128_and(high, some);
            v128_t a = store((v128_t *)shown, (v128_t *)out, wasm_i16x8_shuffle(low, high, 0, 8, 1, 9, 2, 10, 3, 11));
            v128_t b = store((v128_t *)shown + 1, (v128_t *)out + 1, wasm_i16x8_shuffle(low, high, 4, 12, 5, 13, 6, 14, 7, 15));
            v128_t t = store((v128_t *)shownTemps, (v128_t *)outTemps,
                wasm_i16x8_shuffle(eighths(temp), eighths(temp + 4), 0, 2, 4, 6, 8, 10, 12, 14));
            differs = wasm_v128_or(differs, wasm_v128_or(a, wasm_v128_or(b, t)));
        }
    }
    return wasm_v128_any_true(differs);
}
