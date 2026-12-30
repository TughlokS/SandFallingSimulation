// Which tool is in hand, and what the jet does to it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ToolState } from '../src/tool-state.js';

test('with the jet on, loose materials are shot and solid ones are drawn', () => {
    const tools = new ToolState();
    tools.toggleJet();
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

test('switching the jet off brings back the tool from before, whatever was chosen meanwhile', () => {
    const tools = new ToolState();
    tools.setTool('eraser');
    tools.toggleJet();
    tools.element = 'stone';
    assert.equal(tools.tool, 'brush');
    tools.toggleJet();
    assert.equal(tools.tool, 'eraser');
});

test('a stroke keeps the tool it began with', () => {
    const tools = new ToolState();
    tools.setTool('jet');
    tools.element = 'stone';
    tools.stroke = { tool: tools.tool };
    tools.element = 'water';
    assert.equal(tools.tool, 'brush');
    assert.equal(typeof tools.size, 'number');
    tools.stroke = null;
    assert.equal(tools.tool, 'jet');
});
