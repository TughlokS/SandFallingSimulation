// What every file that goes through the grid chunk by chunk needs. On its own, so that world.js and
// outside.js can both read it.

export const CHUNK_BITS = 5;
export const CHUNK = 1 << CHUNK_BITS;

// History, and what waits outside of the window, keep temperatures as whole eighths of a degree.
export const packTemp = degrees => Math.round(degrees * 8);
export const unpackTemp = eighths => eighths / 8;
