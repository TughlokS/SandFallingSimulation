import test from 'node:test';
import { sameAsBefore } from './single-jets.js';

test('S1: every jet that fires alone does exactly what it did before jets could clash, with two ticks in a step', () => sameAsBefore(2));
