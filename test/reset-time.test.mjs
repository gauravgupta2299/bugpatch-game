import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReset } from '../src/reset-time.mjs';

const t = Date.parse('2026-12-16T12:47:28.100Z');
test('same-day reset in a named zone', () => assert.equal(parseReset("You've hit your 5-hour limit · resets 8:10pm (Asia/Calcutta)", t), Date.parse('2026-12-16T14:40:00Z')));
test('reset later the same morning in New York', () => assert.equal(parseReset('resets 9am (America/New_York)', t), Date.parse('2026-12-16T14:00:00Z')));
test('a time already passed today rolls to tomorrow', () => assert.equal(parseReset('resets 6am (UTC)', t), Date.parse('2026-12-17T06:00:00Z')));
test('dated reset', () => assert.equal(parseReset('weekly limit · resets Dec 18, 3pm (UTC)', t), Date.parse('2026-12-18T15:00:00Z')));
test('dated reset in early January rolls to next year', () => assert.equal(parseReset('resets Jan 2, 9am (UTC)', t), Date.parse('2027-01-02T09:00:00Z')));
test('garbage falls back to +5h', () => assert.equal(parseReset('nope', t), t + 5 * 3600e3));
test('unknown time zone falls back to +5h', () => assert.equal(parseReset('resets 8pm (Mars/Olympus)', t), t + 5 * 3600e3));
