import test from 'node:test';
import assert from 'node:assert/strict';
import { neverRest } from './helpers.js';

test('every pair comes to rest in the end, half 1', () => assert.deepEqual(neverRest(1), []));
