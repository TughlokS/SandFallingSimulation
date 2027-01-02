// Which tool is in hand, and what the jet does to it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ToolState, SETTINGS, fullPull } from '../src/tool-state.js';

test('with the jet on, loose materials are shot and solid ones are drawn', () => {
    const tools = new ToolState();
    tools.setTool('jet');
    const after = ['water', 'stone', 'glass', 'sand'].map(key => { tools.element = key; return tools.tool; });
    assert.deepEqual(after, ['jet', 'brush', 'brush', 'jet']);
    assert.equal(tools.jetOn, true);
});

test('choosing any other tool turns the jet off', () => {
    for (const tool of ['brush', 'eraser', 'fill', 'picker']) {
        const tools = new ToolState();
        tools.setTool('jet');
        assert.equal(tools.tool, 'jet');
        tools.setTool(tool);
        assert.equal(tools.tool, tool);
        assert.equal(tools.jetOn, false);
    }
});

test('holding the jet and letting go brings back the tool from before, whatever was chosen meanwhile', () => {
    for (const tool of ['brush', 'eraser', 'fill', 'picker', 'jet']) {
        const tools = new ToolState();
        tools.setTool(tool);
        tools.jetHeld = true;
        assert.equal(tools.tool, 'jet');
        tools.element = 'stone';
        assert.equal(tools.tool, 'brush');
        tools.element = 'water';
        tools.jetHeld = false;
        assert.equal(tools.tool, tool);
    }
});

test('a shot keeps the jet after it is let go, until the shot ends', () => {
    const tools = new ToolState();
    tools.setTool('eraser');
    tools.jetHeld = true;
    tools.shooting = true;
    tools.jetHeld = false;
    assert.equal(tools.tool, 'jet');
    tools.shooting = false;
    assert.equal(tools.tool, 'eraser');
});

test('a stroke keeps the tool it began with', () => {
    const tools = new ToolState();
    tools.setTool('jet');
    tools.element = 'stone';
    tools.stroke = { tool: tools.tool };
    tools.element = 'water';
    assert.equal(tools.tool, 'brush');
    assert.equal(tools.size, 5);
    tools.stroke = null;
    assert.equal(tools.tool, 'jet');
});

test('how far the band is pulled for full force follows the size of the screen', () => {
    const middle = (width, height) => Math.round(fullPull(width, height, width / 2, height / 2, 1, 0));
    assert.equal(middle(390, 844), 72);
    assert.equal(middle(1366, 768), 110);
    assert.equal(middle(3440, 1440), 180);
});

test('near the edge of the screen the room that is left is enough, down to 40 pixels', () => {
    assert.equal(fullPull(1366, 768, 20, 400, -1, 0), 40);
    assert.equal(fullPull(1366, 768, 90, 400, -1, 0), 84);
    assert.equal(Math.round(fullPull(1366, 768, 20, 400, 1, 0)), 110);
    assert.equal(Math.round(fullPull(1366, 768, 700, 758, 0, 1)), 40);
    assert.equal(Math.round(fullPull(1366, 768, 700, 758, 1, 0)), 110);
    const slanted = fullPull(1366, 768, 60, 400, -Math.SQRT1_2, -Math.SQRT1_2);
    assert.ok(Math.abs(slanted - (60 * Math.SQRT2 - 6)) < 0.01, `${slanted}`);
});

test('brush, eraser and jet each keep a setting of their own', () => {
    const tools = new ToolState();
    assert.deepEqual(tools.settings, { brush: 5, eraser: 10, jet: 50 });
    tools.nudge(1);
    tools.setTool('eraser');
    tools.nudge(-3);
    tools.setTool('jet');
    tools.nudge(2);
    assert.deepEqual(tools.settings, { brush: 6, eraser: 7, jet: 60 });
    tools.setTool('fill');
    tools.nudge(1); // nothing to set
    assert.deepEqual(tools.settings, { brush: 6, eraser: 7, jet: 60 });
    assert.equal(tools.size, undefined);
});

test('a setting stays within its range, and says what it is', () => {
    const tools = new ToolState();
    for (const [tool, { min, max, label, says }] of Object.entries(SETTINGS)) {
        tools.change(tool, max + 40);
        assert.equal(tools.settings[tool], max);
        tools.change(tool, min - 40);
        assert.equal(tools.settings[tool], min);
        assert.ok(label && says(min) && says(max));
    }
    tools.setTool('jet');
    assert.equal(tools.size, undefined); // the jet has a spread, not a size
});

test('a double tap brings back the last material, and the next one returns', () => {
    const tools = new ToolState();
    tools.choose('lava', 5000);
    tools.swap(9000);
    assert.deepEqual([tools.element, tools.last], ['sand', 'lava']);
    tools.swap(9500);
    assert.deepEqual([tools.element, tools.last], ['lava', 'sand']);
});

test('materials the wheel only passes by are not the last one used', () => {
    const tools = new ToolState();
    ['gravel', 'ash', 'wet-sand', 'stone'].forEach((key, i) => tools.choose(key, 5000 + i * 200));
    assert.equal(tools.last, 'sand');
    tools.choose('stone', 9000); // again the same one
    assert.equal(tools.last, 'sand');
    tools.choose('oil', 9100);
    assert.equal(tools.last, 'stone');
});

test('what was kept from the last visit comes back, and nonsense is left out', () => {
    const tools = new ToolState();
    tools.restore({ settings: { brush: 12, eraser: 9999, jet: 'wide', hammer: 3 }, element: 'lava' });
    assert.deepEqual(tools.settings, { brush: 12, eraser: SETTINGS.eraser.max, jet: SETTINGS.jet.start });
    assert.equal(tools.element, 'lava');
    for (const kept of [{}, { settings: null, element: 'unobtainium' }, { settings: 5, element: 7 }]) {
        const fresh = new ToolState();
        fresh.restore(kept);
        assert.deepEqual(fresh.settings, new ToolState().settings);
        assert.equal(fresh.element, 'sand');
    }
});

test('at the start there is no last material to go back to', () => {
    const t = new ToolState();
    t.swap(0);
    assert.equal(t.element, 'sand');
    t.choose('lava', 0);
    t.swap(2000);
    assert.equal(t.element, 'sand');
    t.swap(4000);
    assert.equal(t.element, 'lava');
});

test('choosing a material puts the eraser away, also the one that is in hand already', () => {
    for (const choose of [t => t.choose('water', 0), t => t.choose('sand', 0), t => { t.choose('lava', 0); t.setTool('eraser'); t.swap(0); }]) {
        const tools = new ToolState();
        tools.setTool('eraser');
        choose(tools);
        assert.equal(tools.tool, 'brush');
    }
});

test('choosing a material keeps fill and the jet in hand, and a stroke of the eraser goes on', () => {
    const tools = new ToolState();
    tools.setTool('fill');
    tools.choose('water', 0);
    assert.equal(tools.tool, 'fill');
    tools.setTool('eraser');
    tools.jetHeld = true;
    tools.choose('sand', 0);
    assert.equal(tools.tool, 'jet');
    tools.jetHeld = false;
    assert.equal(tools.tool, 'eraser'); // the tool from before the jet
    tools.stroke = { tool: 'eraser' };
    tools.choose('water', 0);
    assert.equal(tools.tool, 'eraser');
    tools.stroke = null;
    assert.equal(tools.tool, 'brush');
});

test('it tells once that a solid can\'t be shot, until the jet or the material changes', () => {
    const tools = new ToolState();
    tools.choose('steel', 0);
    assert.equal(tools.tellsSolid(), false); // the brush was meant
    tools.setTool('jet');
    assert.deepEqual([tools.tellsSolid(), tools.tellsSolid()], [true, false]);
    tools.holdJet(true); // it is on already
    tools.holdJet(false);
    assert.equal(tools.tellsSolid(), false);
    tools.choose('water', 0);
    assert.equal(tools.tellsSolid(), false);
    tools.choose('steel', 0);
    assert.equal(tools.tellsSolid(), true);
    tools.setTool('brush');
    for (let n = 0; n < 2; n++) {
        tools.holdJet(true);
        assert.deepEqual([tools.tellsSolid(), tools.tellsSolid()], [true, false]);
        tools.holdJet(false);
    }
});
