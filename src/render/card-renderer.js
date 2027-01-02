// Draws the world with the graphics card (WebGL2). It gets the raw arrays of the world and
// works out the colors itself, from the same tables as renderer.js, so the game's own
// thread has next to nothing to do.
//
// Colors go into a picture that stays on the card, and only chunks that changed are
// colored again. What is in the air is put on top of a copy of it, so it leaves no trace.

import { TYPE, SHADES, CAP, BURNS, LOW, HIGH, OILY, IN_OIL, POROUS, HOLDS } from '../elements.js';
import { CHUNK } from '../sim/world.js';
import { TABLES as C } from './colors.js';
import { HALO, drawStreaks, drawCharge, drawSparks } from './streaks.js';
import { Renderer } from './renderer.js';
import { BLOCK, SPREAD, SPREAD_SUM } from './shine.js';

// All tables of colors in one texture, one after the other.
const TABLE_WIDTH = 1024;
const tables = [], starts = {};
let tableSize = 0;
function addTable(name, table) {
    starts[name] = tableSize;
    tables.push(table);
    tableSize += table.length;
}
addTable('PALETTE', C.PALETTE);
addTable('STAIN', C.STAIN);
addTable('LAVA', C.LAVA);
addTable('MOLTEN', C.MOLTEN);
addTable('HEAT', C.HEAT);
addTable('STEAM', C.THINS[TYPE.STEAM]);
addTable('NITROGEN', C.THINS[TYPE.NITROGEN]);
addTable('SHEDS', C.SHEDS);
addTable('GLOWING', C.GLOWING.flatMap(table => [...table])); // last, one table per type

const float = v => Number.isInteger(v) ? `${v}.0` : `${v}`;
// Yes or no for every type, as the bits of one number.
const bits = has => `${Array.from({ length: 32 }, (_, t) => has(t) ? 2 ** t : 0).reduce((a, b) => a + b)}u`;

// 0 to 31, new for every cell and frame.
const ANY_FLICKER = `
uint flicker(uvec2 at) {
    uint h = at.x * 1664525u + at.y * 1013904223u + frame * 2654435769u;
    h ^= h >> 15; h *= 2246822519u; h ^= h >> 13; h *= 3266489917u;
    return h >> 27;
}`;

// The picture on the card starts with the bottom row, as the screen does there.
const RECTS = `#version 300 es
layout(location = 0) in ivec4 rect; // cells: left, top, right, bottom
uniform ivec2 size;
void main() {
    vec2 at = vec2((gl_VertexID & 1) == 0 ? rect.x : rect.z, (gl_VertexID & 2) == 0 ? rect.y : rect.w) / vec2(size);
    gl_Position = vec4(at.x * 2.0 - 1.0, 1.0 - at.y * 2.0, 0, 1);
}`;

// Which step of a table a value falls on.
const LEVEL = `
int level(float v, float dark, float bright, int levels) {
    return v >= bright ? levels - 1 : v <= dark ? 0 : int((v - dark) * float(levels - 1) / (bright - dark));
}`;
const GLOW_LEVEL = `level(degrees, ${float(C.GLOWS_FROM)}, ${float(C.GLOWS_FULLY)}, ${C.GLOW_LEVELS})`;

// The same choices as paint, paintHeat, liveColor, glow, stain and heatColor make.
const colors = flicker => `#version 300 es
precision highp float; precision highp int; precision highp usampler2D; precision highp isampler2D;
uniform usampler2D cells, shades;
uniform isampler2D lives;
uniform sampler2D temps, table;
uniform ivec2 size;
uniform uint frame;
uniform bool heatView;
uniform vec3 color[32];
uniform vec3 acid[9];
uniform vec2 limits[32];
uniform float holds[64];
out vec4 result;
${flicker}
bool isOneOf(uint types, int type) { return (types >> type & 1u) != 0u; }
vec4 look(int at) { return texelFetch(table, ivec2(at % ${TABLE_WIDTH}, at / ${TABLE_WIDTH}), 0); }
vec4 pack(vec3 c) { return vec4(floor(clamp(c, 0.0, 255.0)) / 255.0, 1); }
${LEVEL}

vec4 heatColor(int type, float degrees) {
    int k = int((clamp(degrees, limits[type].x, limits[type].y) - ${float(C.HEAT_FROM)}) / ${float(C.HEAT_STEP)});
    return look(${starts.HEAT} + type * ${C.HEAT_STEPS} + clamp(k, 0, ${C.HEAT_STEPS - 1}));
}

vec4 liveColor(int type, int life, int shade, float degrees, int f) {
    if (type == ${TYPE.STEAM} || type == ${TYPE.NITROGEN})
        return look((type == ${TYPE.STEAM} ? ${starts.STEAM} : ${starts.NITROGEN}) + level(float(life), 0.0, ${float(C.THINS_FROM)}, ${C.LEVELS}) * ${SHADES} + shade);
    if (type == ${TYPE.LAVA}) return look(${starts.LAVA} + level(degrees, ${float(C.LAVA_DARK)}, ${float(C.LAVA_BRIGHT)}, ${C.LEVELS}) * ${SHADES} + max(0, shade - (f >> 1)));
    if (type == ${TYPE.MOLTEN_METAL}) return look(${starts.MOLTEN} + level(degrees, ${float(C.MOLTEN_DARK)}, ${float(C.MOLTEN_BRIGHT)}, ${C.LEVELS}) * ${SHADES} + max(0, shade - (f >> 1)));
    float g = float(f);
    if (type == ${TYPE.FIRE}) return pack(life > 80 ? vec3(255, 235.0 + g, 90.0 + g) : life > 40 ? vec3(255, 95.0 + g, f >> 1) : vec3(145.0 + g, 10.0 + g, 10));
    if (type == ${TYPE.ELECTRIC}) return pack(f < 6 ? vec3(240, 250, 255) : f < 14 ? vec3(110, 200, 255) : vec3(50.0 + 2.0 * g, 60.0 + 2.0 * g, 215.0 + g));
    if (type == ${TYPE.NANOBOT} && life < 0) return pack((f & 8) != 0 ? vec3(255) : vec3(255, 150, 60));
    vec3 c = type == ${TYPE.ACID} ? acid[clamp(life, 0, 8)] : color[type];
    if (isOneOf(${bits(t => BURNS[t] !== 0)}, type)) {
        float t = clamp(float(life) / (type == ${TYPE.OIL} ? 90.0 : 300.0), 0.0, 1.0);
        return pack(c + vec3(165.0 * t + g * 2.0, 55.0 * t + g, -15.0 * t));
    }
    return pack(c + g - 12.0);
}

void main() {
    ivec2 at = ivec2(gl_FragCoord.xy);
    at.y = size.y - 1 - at.y;
    int type = int(texelFetch(cells, at, 0).r);
    if (type == ${TYPE.EMPTY}) { result = look(${starts.PALETTE}); return; }
    float degrees = texelFetch(temps, at, 0).r;
    if (heatView) { result = heatColor(type, degrees); return; }
    int life = texelFetch(lives, at, 0).r, shade = int(texelFetch(shades, at, 0).r);
    if (isOneOf(${bits(t => C.ALWAYS_LIVE[t])}, type) || (isOneOf(${bits(t => C.LIVE[t])}, type) && life > 0)) {
        result = liveColor(type, life, shade, degrees, int(flicker(uvec2(at))));
    } else if (degrees > ${float(C.GLOWS_FROM)} && isOneOf(${bits(t => CAP[t] !== 0)}, type)) {
        int hot = ${GLOW_LEVEL};
        if (hot >= ${C.SHIMMERS_FROM}) shade += (((int(flicker(uvec2(at))) * ${SHADES}) >> 5) - shade) * (hot - ${C.SHIMMERS_FROM}) / ${C.GLOW_LEVELS - C.SHIMMERS_FROM};
        result = look(${starts.GLOWING} + (type * ${C.GLOW_LEVELS} + hot) * ${SHADES} + shade);
    } else if (life < 0 && isOneOf(${bits(t => POROUS[t])}, type)) {
        bool oily = life < ${-OILY};
        int soaked = oily ? type + ${IN_OIL} : type;
        int k = int(float((oily ? -life - ${OILY} : -life) * ${C.STAINS - 1}) / holds[soaked]);
        result = look(${starts.STAIN} + (soaked * ${C.STAINS} + k) * ${SHADES} + shade);
    } else result = look(${starts.PALETTE} + type * ${SHADES} + shade);
}`;

// The soft light around hot things, in the same steps as in shine.js. Its small pictures start
// with the top row. First what every block of a changed chunk sheds.
const SHED_RECTS = `#version 300 es
layout(location = 0) in ivec4 rect; // cells
uniform ivec2 size; // blocks
void main() {
    ivec4 blocks = (rect + ${BLOCK - 1}) / ${BLOCK};
    vec2 at = vec2((gl_VertexID & 1) == 0 ? blocks.x : blocks.z, (gl_VertexID & 2) == 0 ? blocks.y : blocks.w) / vec2(size);
    gl_Position = vec4(at * 2.0 - 1.0, 0, 1);
}`;
const SHED = `#version 300 es
precision highp float; precision highp int; precision highp usampler2D;
uniform usampler2D cells;
uniform sampler2D temps, table;
out vec4 result;
${LEVEL}
void main() {
    ivec2 corner = ivec2(gl_FragCoord.xy) * ${BLOCK}, end = min(corner + ${BLOCK}, textureSize(cells, 0));
    vec3 sum = vec3(0);
    for (int y = corner.y; y < end.y; y++) for (int x = corner.x; x < end.x; x++) {
        float degrees = texelFetch(temps, ivec2(x, y), 0).r;
        if (degrees <= ${float(C.GLOWS_FROM)}) continue;
        int at = ${starts.SHEDS} + int(texelFetch(cells, ivec2(x, y), 0).r) * ${C.GLOW_LEVELS} + ${GLOW_LEVEL};
        sum += texelFetch(table, ivec2(at % ${TABLE_WIDTH}, at / ${TABLE_WIDTH}), 0).rgb;
    }
    result = vec4(floor(sum * 255.0 / ${float(BLOCK * BLOCK)} + 0.01) / 255.0, 1);
}`;
const WHOLE = `#version 300 es
void main() { gl_Position = vec4((gl_VertexID & 1) == 0 ? -1 : 3, (gl_VertexID & 2) == 0 ? -1 : 3, 0, 1); }`;
// Then the blur, once sideways and once up and down.
const BLUR = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D from;
uniform ivec2 way;
out vec4 result;
const float shares[${SPREAD.length}] = float[](${SPREAD.map(float).join(', ')});
void main() {
    ivec2 at = ivec2(gl_FragCoord.xy), size = textureSize(from, 0);
    vec3 sum = texelFetch(from, at, 0).rgb * shares[0];
    for (int far = 1; far < ${SPREAD.length}; far++) {
        ivec2 a = at - far * way, b = at + far * way;
        if (a.x >= 0 && a.y >= 0) sum += texelFetch(from, a, 0).rgb * shares[far];
        if (b.x < size.x && b.y < size.y) sum += texelFetch(from, b, 0).rgb * shares[far];
    }
    result = vec4(floor(sum * 255.0 / ${float(SPREAD_SUM)} + 0.01) / 255.0, 1);
}`;
// Then it is laid over the picture. What is bright already gets less of it.
const LAY = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D from;
uniform ivec2 size;
out vec4 result;
void main() {
    vec2 at = vec2(gl_FragCoord.x, float(size.y) - gl_FragCoord.y) / ${float(BLOCK)};
    result = vec4(texture(from, at / vec2(textureSize(from, 0))).rgb, 0);
}`;
const SHED_UNIT = 6, SHINE_UNIT = 8; // where the small pictures are, with the half blurred one between

// Light on top, a point for every cell. A glowing one is three cells wide.
const HALO_BIT = 1 << 31;
const NUMBERS = 3; // for each point
const LIGHT_POINTS = `#version 300 es
layout(location = 0) in uint place;
layout(location = 1) in vec4 light;
layout(location = 2) in vec4 halo;
uniform ivec2 size;
flat out vec4 inner;
flat out vec4 outer;
flat out vec2 middle;
void main() {
    vec2 at = (vec2(place & 0x7fffu, place >> 15 & 0x7fffu) + 0.5) / vec2(size);
    gl_Position = vec4(at.x * 2.0 - 1.0, 1.0 - at.y * 2.0, 0, 1);
    gl_PointSize = place >> 31 == 1u ? 3.0 : 1.0;
    middle = vec2(at.x, 1.0 - at.y) * vec2(size);
    inner = light;
    outer = halo;
}`;
const LIGHT_COLORS = `#version 300 es
precision highp float;
flat in vec4 inner;
flat in vec4 outer;
flat in vec2 middle;
out vec4 result;
void main() {
    vec2 off = abs(gl_FragCoord.xy - middle);
    float far = off.x + off.y; // 0, or 1 for the four beside it, or 2 for the corners
    if (far > 1.5) discard;
    result = far < 0.5 ? inner : outer;
}`;

// Collects the light. The card adds it up in the same order. Colors go out times their
// weight, with how much they cover in the fourth channel: none for light that is added.
class CardLight {
    constructor() {
        this.count = 0;
        this.points = new Uint32Array(NUMBERS << 12); // place, light, halo
    }

    put(place, light, halo) {
        const at = this.count++ * NUMBERS;
        if (at === this.points.length) {
            const bigger = new Uint32Array(at * 2);
            bigger.set(this.points);
            this.points = bigger;
        }
        this.points[at] = place;
        this.points[at + 1] = light;
        this.points[at + 2] = halo;
    }

    mix(x, y, r, g, b, a) { this.put(x | y << 15, packed(r * a, g * a, b * a) | (a * 255 + 0.5) << 24, 0); }
    add(x, y, r, g, b) { this.put(x | y << 15, packed(r, g, b), 0); }
    glow(x, y, r, g, b) { this.put(x | y << 15 | HALO_BIT, packed(r, g, b), packed(r * HALO, g * HALO, b * HALO)); }
}
const byte = v => v < 0 ? 0 : v > 255 ? 255 : v | 0;
const packed = (r, g, b) => byte(b) << 16 | byte(g) << 8 | byte(r);

export class CardRenderer {
    // flicker: the shader's source for it, which the comparison in perf/same-picture.html replaces
    constructor(canvas, world, { flicker = ANY_FLICKER, slowToo = true } = {}) {
        this.canvas = canvas;
        this.world = world;
        this.flicker = flicker;
        this.heatView = false;
        this.frame = 0;
        this.light = new CardLight();
        this.gl = canvas.getContext('webgl2', {
            alpha: false, antialias: false, depth: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !slowToo
        });
        if (!this.gl) throw new Error('No WebGL2');
        // Phones take the card away from pages in the background, and give it back later.
        canvas.addEventListener('webglcontextlost', e => e.preventDefault());
        canvas.addEventListener('webglcontextrestored', () => { this.setUp(); this.resize(); });
        this.setUp();
        this.resize();
    }

    showHeat(on) {
        this.heatView = on;
        this.world.redraw.fill(1);
    }

    setUp() {
        const { gl } = this;
        this.textures = null;
        this.coloring = program(gl, RECTS, colors(this.flicker));
        this.lighting = program(gl, LIGHT_POINTS, LIGHT_COLORS);

        this.shedding = program(gl, SHED_RECTS, SHED);
        this.blurring = program(gl, WHOLE, BLUR);
        this.laying = program(gl, WHOLE, LAY);
        gl.useProgram(this.shedding.program);
        gl.uniform1i(this.shedding.at('cells'), 0);
        gl.uniform1i(this.shedding.at('temps'), 3);
        gl.uniform1i(this.shedding.at('table'), 4);
        gl.useProgram(this.laying.program);
        gl.uniform1i(this.laying.at('from'), SHINE_UNIT);

        const { at } = this.coloring;
        gl.useProgram(this.coloring.program);
        ['cells', 'shades', 'lives', 'temps', 'table'].forEach((name, unit) => gl.uniform1i(at(name), unit));
        gl.uniform3fv(at('color'), Array.from({ length: 32 }, (_, t) => C.COLOR[t] ?? [0, 0, 0]).flat());
        gl.uniform3fv(at('acid'), C.ACID.flat());
        gl.uniform1fv(at('holds'), Float32Array.from(HOLDS));
        const inReach = v => Math.max(-1e6, Math.min(1e6, v)); // shaders may not know infinity
        gl.uniform2fv(at('limits'), Array.from({ length: 32 }, (_, t) => [inReach(LOW[t]), inReach(HIGH[t])]).flat());

        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        const all = new Int32Array(Math.ceil(tableSize / TABLE_WIDTH) * TABLE_WIDTH);
        let start = 0;
        for (const table of tables) { all.set(table, start); start += table.length; }
        gl.activeTexture(gl.TEXTURE4);
        texture(gl, gl.RGBA8, TABLE_WIDTH, all.length / TABLE_WIDTH);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TABLE_WIDTH, all.length / TABLE_WIDTH, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(all.buffer));

        this.rects = gl.createBuffer();
        this.rectShape = gl.createVertexArray();
        gl.bindVertexArray(this.rectShape);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.rects);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribIPointer(0, 4, gl.SHORT, 0, 0);
        gl.vertexAttribDivisor(0, 1);

        this.points = gl.createBuffer();
        this.pointShape = gl.createVertexArray();
        gl.bindVertexArray(this.pointShape);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.points);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribIPointer(0, 1, gl.UNSIGNED_INT, NUMBERS * 4, 0);
        for (const k of [1, 2]) {
            gl.enableVertexAttribArray(k);
            gl.vertexAttribPointer(k, 4, gl.UNSIGNED_BYTE, true, NUMBERS * 4, k * 4);
        }

        this.noShape = gl.createVertexArray();
        this.picture = gl.createFramebuffer();
        this.small = [gl.createFramebuffer(), gl.createFramebuffer(), gl.createFramebuffer()]; // shed, half blurred, done
    }

    resize() {
        const { gl, world } = this, { width, height, chunksX, chunksY, chunkCount } = world;
        this.canvas.width = width;
        this.canvas.height = height;
        for (const old of this.textures ?? []) gl.deleteTexture(old);
        this.textures = [gl.R8UI, gl.R8UI, gl.R16I, gl.R32F, gl.RGBA8].map((format, k) => {
            gl.activeTexture(gl.TEXTURE0 + (k < 4 ? k : 5)); // 4 has the tables
            return texture(gl, format, width, height);
        });
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.picture);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.textures[4], 0);
        const wide = Math.ceil(width / BLOCK), high = Math.ceil(height / BLOCK);
        this.small.forEach((buffer, k) => {
            gl.activeTexture(gl.TEXTURE0 + SHED_UNIT + k);
            const made = texture(gl, gl.RGBA8, wide, high);
            this.textures.push(made);
            if (k === 2) for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, gl.LINEAR);
            for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
            gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, made, 0);
        });
        gl.useProgram(this.shedding.program);
        gl.uniform2i(this.shedding.at('size'), wide, high);
        this.shines = false; // whether anything is hot enough to light up what is around it
        for (const { program, at } of [this.coloring, this.lighting, this.laying]) {
            gl.useProgram(program);
            gl.uniform2i(at('size'), width, height);
        }
        gl.viewport(0, 0, width, height);
        world.redraw.fill(1);
        this.dirty = new Uint8Array(chunkCount);
        this.touched = new Uint8Array(chunkCount);           // drawStreaks wants it, nothing here does
        this.wasWarm = new Uint8Array(chunkCount);           // chunks that were warm at the last draw
        this.copies = [];                                    // of the world's arrays, where sendPart needs them
        this.sentHot = new Uint8Array(chunkCount);           // chunks with something on the card that is hot enough to glow
        this.strips = new Int16Array(chunksY * Math.ceil(chunksX / 2) * 4);
        this.lit = false; // whether there is light on the screen now
        this.shown = false;
    }

    draw() {
        const { gl, world: w, dirty, light, wasWarm } = this, { redraw, warm, chunkCount } = w;
        if (gl.isContextLost()) return; // what has to be redrawn stays marked
        let any = 0;
        for (let c = 0; c < chunkCount; c++) {
            any |= dirty[c] = redraw[c] | (this.heatView ? warm[c] | wasWarm[c] : 0); // once more when it has cooled
            wasWarm[c] = warm[c];
            redraw[c] = 0;
        }
        light.count = 0;
        if (w.sparks.length > 0) drawSparks(w, light, this.touched);
        if (w.flying.n > 0 || w.litCount > 0) {
            drawStreaks(w, light, this.touched);
            drawCharge(w, light, this.touched);
        }
        if (!any && light.count === 0 && !this.lit && this.shown) return; // the screen keeps what it shows

        if (any) {
            this.send();
            this.color();
        }
        const { width, height } = w;
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.picture);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
        // The browser empties the screen at the first thing drawn in every frame, and copying doesn't
        // count. Without this, light on a scene at rest came first, and wiped the scene away.
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        if (this.shines && !this.heatView) {
            gl.useProgram(this.laying.program);
            gl.bindVertexArray(this.noShape);
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE_MINUS_DST_COLOR, gl.ONE);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            gl.disable(gl.BLEND);
        }
        if (light.count > 0) {
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            gl.useProgram(this.lighting.program);
            gl.bindVertexArray(this.pointShape);
            gl.bindBuffer(gl.ARRAY_BUFFER, this.points);
            gl.bufferData(gl.ARRAY_BUFFER, light.points, gl.STREAM_DRAW, 0, light.count * NUMBERS);
            gl.enable(gl.BLEND);
            gl.drawArrays(gl.POINTS, 0, light.count);
            gl.disable(gl.BLEND);
        }
        gl.flush(); // or the next frame waits for this one
        this.lit = light.count > 0;
        this.shown = true;
    }

    // Send what changed. Every part takes four calls, so parts are joined into few big ones.
    // They may hold chunks that didn't change, because color leaves those alone.
    send() {
        const { dirty, world: { chunksX, chunksY } } = this;
        let left = 0, right = 0, top = 0, asked = 0; // the part so far, in chunks
        for (let cy = 0; cy < chunksY; cy++) {
            const row = cy * chunksX;
            let first = 0, end = chunksX;
            while (first < end && !dirty[row + first]) first++;
            while (end > first && !dirty[row + end - 1]) end--;
            const l = Math.min(left, first), r = Math.max(right, end);
            if (asked > 0 && first < end && (r - l) * (cy + 1 - top) <= 1.3 * (asked + end - first)) {
                left = l; right = r; asked += end - first;
                continue;
            }
            if (asked > 0) this.sendPart(left, top, right, cy);
            left = first; right = end; top = cy; asked = end - first;
        }
        if (asked > 0) this.sendPart(left, top, right, chunksY);
    }

    sendPart(cx0, cy0, cx1, cy1) {
        const { gl, world: w, sentHot } = this, { width, height, chunksX, warm, glows, temp } = w;
        const x = cx0 * CHUNK, y = cy0 * CHUNK, wide = Math.min(width, cx1 * CHUNK) - x, high = Math.min(height, cy1 * CHUNK) - y;
        const from = y * width + x;
        gl.pixelStorei(gl.UNPACK_ROW_LENGTH, width);
        const part = (unit, format, type, values) => {
            gl.activeTexture(gl.TEXTURE0 + unit);
            if (!this.wantsCopies) try {
                return gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, wide, high, format, type, values, from);
            } catch (error) {
                if (!w.shared) throw error;
                this.wantsCopies = true; // some browsers don't take memory that threads share
            }
            const copy = this.copies[unit] ??= new values.constructor(values.length);
            for (let at = from, end = from + high * width; at < end; at += width) copy.set(values.subarray(at, at + wide), at);
            gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, wide, high, format, type, copy, from);
        };
        part(0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, w.cells);
        part(1, gl.RED_INTEGER, gl.UNSIGNED_BYTE, w.shade);
        part(2, gl.RED_INTEGER, gl.SHORT, w.life);
        // Colors only depend on temperatures that make things glow, except in the heat view.
        let news = this.heatView;
        for (let cy = cy0; cy < cy1; cy++) for (let c = cy * chunksX + cx0, end = cy * chunksX + cx1; c < end; c++) {
            const hot = warm[c] && (glows[c] || hasGlow(temp, width, height, c % chunksX, cy)) ? 1 : 0;
            if (hot | sentHot[c]) news = true;
            sentHot[c] = hot;
            if (hot) glows[c] = 1; // it has to be drawn again when it has cooled
        }
        if (news) part(3, gl.RED, gl.FLOAT, temp);
        gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    }

    // Color the chunks that changed.
    color() {
        const { gl, dirty, strips, coloring, world: { width, height, chunksX, chunksY } } = this;
        let n = 0;
        for (let cy = 0; cy < chunksY; cy++) for (let cx = 0; cx < chunksX; cx++) {
            if (!dirty[cy * chunksX + cx]) continue;
            const first = cx;
            while (cx < chunksX && dirty[cy * chunksX + cx]) cx++;
            strips[n++] = first * CHUNK;
            strips[n++] = cy * CHUNK;
            strips[n++] = Math.min(width, cx * CHUNK);
            strips[n++] = Math.min(height, (cy + 1) * CHUNK);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.picture);
        gl.useProgram(coloring.program);
        gl.uniform1ui(coloring.at('frame'), this.frame++);
        gl.uniform1i(coloring.at('heatView'), this.heatView ? 1 : 0);
        gl.bindVertexArray(this.rectShape);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.rects);
        gl.bufferData(gl.ARRAY_BUFFER, strips, gl.STREAM_DRAW, 0, n);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n / 4);
        if (!this.heatView) this.shine(n / 4); // after the heat view everything is drawn again
    }

    // Work out the light around hot things again, for the same strips of chunks.
    shine(strips) {
        const { gl, small, blurring, shines, world: { width, height } } = this;
        this.shines = this.sentHot.includes(1);
        if (!this.shines && !shines) return;
        gl.bindFramebuffer(gl.FRAMEBUFFER, small[0]);
        if (!this.shines) return gl.clear(gl.COLOR_BUFFER_BIT); // the last of it has cooled
        gl.viewport(0, 0, Math.ceil(width / BLOCK), Math.ceil(height / BLOCK));
        gl.useProgram(this.shedding.program);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, strips);
        gl.useProgram(blurring.program);
        gl.bindVertexArray(this.noShape);
        for (const k of [0, 1]) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, small[k + 1]);
            gl.uniform1i(blurring.at('from'), SHED_UNIT + k);
            gl.uniform2i(blurring.at('way'), 1 - k, k);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        gl.viewport(0, 0, width, height);
    }
}

// Is anything in this chunk hot enough to glow? Four at a time, which takes a third less.
function hasGlow(temp, width, height, cx, cy) {
    const x0 = cx * CHUNK, x1 = Math.min(width, x0 + CHUNK), y1 = Math.min(height, (cy + 1) * CHUNK), from = C.GLOWS_FROM;
    for (let y = cy * CHUNK; y < y1; y++) {
        const end = y * width + x1;
        let i = y * width + x0;
        for (; i < end - 3; i += 4) if (temp[i] > from || temp[i + 1] > from || temp[i + 2] > from || temp[i + 3] > from) return true;
        for (; i < end; i++) if (temp[i] > from) return true;
    }
    return false;
}

function texture(gl, format, width, height) {
    const made = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return made;
}

function program(gl, vertex, fragment) {
    const made = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(made, shader);
    }
    gl.linkProgram(made);
    if (!gl.getProgramParameter(made, gl.LINK_STATUS) && !gl.isContextLost()) {
        throw new Error(gl.getAttachedShaders(made).map(s => gl.getShaderInfoLog(s)).join('\n') || gl.getProgramInfoLog(made));
    }
    const places = {};
    return { program: made, at: name => places[name] ??= gl.getUniformLocation(made, name) };
}

// A canvas that once had WebGL can't be drawn on in the plain way any more, so try on another.
let works;
const NO_WORLD = { width: 1, height: 1, chunksX: 1, chunksY: 1, chunkCount: 1, redraw: new Uint8Array(1) };
function cardWorks() {
    if (works !== undefined) return works;
    try {
        // Without a real graphics card, the plain way is faster.
        const { gl } = new CardRenderer(document.createElement('canvas'), NO_WORLD, { slowToo: false });
        const card = gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER;
        works = !/swiftshader|llvmpipe|software|basic render/i.test(gl.getParameter(card)) && gl.getError() === gl.NO_ERROR && gl.getParameter(gl.MAX_TEXTURE_SIZE) >= 4096;
        gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
        works = false;
    }
    return works;
}

// With the graphics card where that works. ?draw=plain and ?draw=card in the address pick one,
// to compare them.
export function createRenderer(canvas, world) {
    const asked = new URLSearchParams(location.search).get('draw');
    return asked === 'card' || (asked !== 'plain' && cardWorks()) ? new CardRenderer(canvas, world) : new Renderer(canvas, world);
}
