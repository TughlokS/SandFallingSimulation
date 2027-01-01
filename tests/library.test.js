// What the library finds, and that everything in it can be shown.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { ELEMENTS, MATERIALS, SHOWN, GROUPS, BY_KEY, TYPE } from '../src/elements.js';
import { FILTERS, search, best } from '../src/ui/library-search.js';
import { nextMaterial, ToolState } from '../src/tool-state.js';

const keys = (...args) => search(...args).map(e => e.key);

test('every material is there once, in its group and with a picture', () => {
    assert.equal(MATERIALS.length, ELEMENTS.length - 1);
    assert.ok(ELEMENTS.every(e => e.id === TYPE.EMPTY || MATERIALS.includes(e)));
    for (const { key, aka } of MATERIALS) {
        assert.ok(aka, key);
        assert.ok(existsSync(new URL(`../icons/${key}.svg`, import.meta.url)), key);
    }
    assert.deepEqual([...new Set(MATERIALS.map(e => e.group))], Object.keys(GROUPS));
});

test('the library leaves out what other materials turn into by themselves', () => {
    const hidden = MATERIALS.filter(e => !SHOWN.includes(e)).map(e => e.key);
    assert.deepEqual(hidden.sort(), ['ash', 'sludge', 'wet-sand', 'wood-oiled']);
    assert.deepEqual(keys(''), SHOWN.map(e => e.key));
    for (const word of ['ash', 'sludge', 'oiled']) assert.ok(!keys(word).some(key => hidden.includes(key)), word);
    for (const name of Object.keys(FILTERS)) assert.ok(!keys('', [name]).some(key => hidden.includes(key)), name);
});

test('the wheel goes through what the library shows, also from a material that it hides', () => {
    const list = SHOWN.map(e => e.key);
    list.forEach((key, i) => {
        assert.equal(nextMaterial(key, 1), list[(i + 1) % list.length]);
        assert.equal(nextMaterial(key, -1), list[(i + list.length - 1) % list.length]);
    });
    assert.deepEqual([nextMaterial('sludge', -1), nextMaterial('sludge', 1)], ['molten-metal', 'sand']);
    assert.deepEqual([nextMaterial('wet-sand', -1), nextMaterial('wet-sand', 1)], ['gravel', 'stone']);
    const tools = new ToolState();
    tools.restore({ element: 'ash' });
    assert.equal(tools.element, 'ash'); // picked at the last visit
});

test('search finds names, other words, groups and what something turns into', () => {
    assert.deepEqual(keys('glass'), ['sand', 'glass']);
    assert.deepEqual(keys('  WET sa '), ['sand']);
    assert.deepEqual(keys('magma'), ['lava']);
    assert.deepEqual(keys('gases'), ['smoke', 'steam', 'nitrogen']);
    assert.deepEqual(keys('metal'), ['molten-metal', 'steel']);
    assert.deepEqual(keys('burns solids'), ['wood']);
    assert.deepEqual(keys('lass'), [], 'only the start of a word counts');
    assert.deepEqual(keys('xyz'), []);
});

test('filters and the group narrow it down together', () => {
    assert.deepEqual(keys('', ['Burns']), ['oil', 'wood']);
    assert.deepEqual(keys('', ['Burns'], 'static'), ['wood']);
    assert.deepEqual(keys('', ['Hot', 'Conducts']), ['lava', 'molten-metal']);
    assert.deepEqual(keys('', ['Cold']), ['nitrogen', 'ice']);
    assert.deepEqual(keys('steel', ['Conducts']), ['molten-metal', 'steel']);
    for (const name of Object.keys(FILTERS)) {
        const n = keys('', [name]).length;
        assert.ok(n > 0 && n < SHOWN.length, name);
    }
});

test('Enter takes the name that starts with the text, before what only turns into it', () => {
    assert.equal(best('gla', search('gla')).key, 'glass');
    assert.equal(best('metal', search('metal')).key, 'molten-metal');
    assert.equal(best('', search('')), SHOWN[0]);
    assert.equal(best('sand', search('sand')), BY_KEY.sand);
});
