// What the cards say about the materials.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MATERIALS, BY_KEY, GROUPS } from '../src/elements.js';
import { RARITIES, KINDS, ladder, traits } from '../src/ui/card-facts.js';

const says = (key, reading) => ladder(BY_KEY[key], reading).map(({ celsius, text, now }) => `${celsius} ${text}${now ? ' *' : ''}`);

test('every material has a rarity, a kind and a card that is short enough', () => {
    assert.deepEqual(Object.keys(KINDS), Object.keys(GROUPS));
    for (const material of MATERIALS) {
        assert.ok(RARITIES[material.rarity - 1], material.key);
        const rows = ladder(material);
        assert.ok(rows.length <= 3, `${material.key}: ${rows.length} rows`);
        assert.equal(rows.filter(r => r.now).length, 1, material.key);
        assert.ok(rows.every(r => Number.isFinite(r.celsius) && r.text), material.key);
        assert.ok(rows.every((r, i) => i === 0 || r.celsius <= rows[i - 1].celsius), `${material.key} from hot to cold`);
        assert.ok(traits(material).length <= 3, material.key);
    }
    assert.equal(new Set(MATERIALS.map(m => m.rarity)).size, RARITIES.length);
});

test('the temperatures where something happens', () => {
    assert.deepEqual(says('water'), ['100 Boils into steam', '20 Usually *', '0 Freezes into ice']);
    assert.deepEqual(says('sand'), ['500 Turns into glass', '20 Usually *']);
    assert.deepEqual(says('steel'), ['1450 Melts', '20 Usually *', '-50 Turns brittle']);
    assert.deepEqual(says('lava'), ['1250 Usually *', '850 Turns into stone']);
    assert.deepEqual(says('wood'), ['950 Burning', '300 Catches fire', '20 Usually *']);
    assert.deepEqual(says('electricity'), ['27800 Full jet', '3000 Usually *']);
    assert.deepEqual(says('fire'), ['3424 Full jet', '1100 Usually *']);
    assert.deepEqual(says('steam'), ['180 Full jet', '105 Usually *']);
    assert.deepEqual(says('wet-sand'), ['100 Dries out', '20 Usually *']);
    assert.deepEqual(says('nanobot'), ['200 Explodes', '20 Usually *']);
});

test('over the world, what it is now takes the place of what it usually is', () => {
    assert.deepEqual(says('stone', { celsius: 640, state: '' }), ['850 Melts into lava', '640 Now *', '450 Cracks if wet']);
    assert.deepEqual(says('stone', { celsius: 850, state: 'melting' })[0], '850 Now, melting *');
});
