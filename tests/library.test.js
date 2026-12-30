// What the library finds, and that everything in it can be shown.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { ELEMENTS, MATERIALS, GROUPS, BY_KEY, TYPE } from '../src/elements.js';
import { FILTERS, search, best } from '../src/ui/library-search.js';

const keys = (...args) => search(...args).map(e => e.key);

test('the library has every material once, in its group and with a picture', () => {
    assert.equal(MATERIALS.length, ELEMENTS.length - 1);
    assert.ok(ELEMENTS.every(e => e.id === TYPE.EMPTY || MATERIALS.includes(e)));
    for (const { key, aka } of MATERIALS) {
        assert.ok(aka, key);
        assert.ok(existsSync(new URL(`../icons/${key}.svg`, import.meta.url)), key);
    }
    assert.deepEqual(keys(''), MATERIALS.map(e => e.key));
    assert.deepEqual([...new Set(MATERIALS.map(e => e.group))], Object.keys(GROUPS));
});

test('search finds names, other words, groups and what something turns into', () => {
    assert.deepEqual(keys('glass'), ['sand', 'glass']);
    assert.deepEqual(keys('  WET sa '), ['sand', 'wet-sand']);
    assert.deepEqual(keys('magma'), ['lava']);
    assert.deepEqual(keys('gases'), ['smoke', 'steam', 'nitrogen']);
    assert.deepEqual(keys('metal'), ['molten-metal', 'steel']);
    assert.deepEqual(keys('burns solids'), ['wood', 'wood-oiled']);
    assert.deepEqual(keys('lass'), [], 'only the start of a word counts');
    assert.deepEqual(keys('xyz'), []);
});

test('filters and the group narrow it down together', () => {
    assert.deepEqual(keys('', ['Burns']), ['oil', 'wood', 'wood-oiled']);
    assert.deepEqual(keys('', ['Burns'], 'static'), ['wood', 'wood-oiled']);
    assert.deepEqual(keys('', ['Hot', 'Conducts']), ['lava', 'molten-metal']);
    assert.deepEqual(keys('', ['Cold']), ['nitrogen', 'ice']);
    assert.deepEqual(keys('sand', ['Conducts']), ['wet-sand']);
    for (const name of Object.keys(FILTERS)) {
        const n = keys('', [name]).length;
        assert.ok(n > 0 && n < MATERIALS.length, name);
    }
});

test('Enter takes the name that starts with the text, before what only turns into it', () => {
    assert.equal(best('gla', search('gla')).key, 'glass');
    assert.equal(best('metal', search('metal')).key, 'molten-metal');
    assert.equal(best('', search('')), MATERIALS[0]);
    assert.equal(best('sand', search('sand')), BY_KEY.sand);
});
