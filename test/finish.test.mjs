import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finishes, FINISH_MERGE_MS, FOCUS_WAIT_MS } from '../src/game/finish.mjs';

// a fake clock: later(fn, ms) runs when run(ms) passes it
function clock() {
  const q = []; let t = 0;
  return { later: (fn, ms) => q.push({ at: t + ms, fn }), run: ms => { t += ms; for (const j of q.splice(0)) if (j.at <= t) j.fn(); else q.push(j); }, now: () => t };
}
const fin = (extra = {}) => ({ agent: 'claude', project: 'p', kind: 'turn_end', ...extra });

test('finish: the hook event knows the terminal: it is brought back at once', () => {
  const c = clock(), got = [], f = finishes({ focus: w => got.push(w), later: c.later });
  assert.equal(f.add(fin({ term: 'ghostty', app: 'com.mitchellh.ghostty' }), 0), true);
  assert.deepEqual(got, [{ term: 'ghostty', app: 'com.mitchellh.ghostty' }]);
  assert.equal(f.add(fin(), 1000), false, 'the same finish from the log: no second pause, no second focus');
  c.run(FOCUS_WAIT_MS * 2);
  assert.equal(got.length, 1);
});

test('finish: the log event first waits a moment for the hook event, then brings back its terminal once', () => {
  const c = clock(), got = [], f = finishes({ focus: w => got.push(w), later: c.later });
  assert.equal(f.add(fin(), 0), true);
  assert.deepEqual(got, [], 'not the wrong terminal first');
  assert.equal(f.add(fin({ term: 'iTerm.app' }), 1500), false);
  assert.deepEqual(got, [{ term: 'iTerm.app', app: undefined }]);
  c.run(FOCUS_WAIT_MS * 2);
  assert.equal(got.length, 1);
  assert.deepEqual(f.lastWhere, { term: 'iTerm.app', app: undefined });
});

test('finish: no hook at all: after the wait, the fallback (null) once; the last known terminal is kept', () => {
  const c = clock(), got = [], f = finishes({ focus: w => got.push(w), later: c.later });
  f.add(fin({ agent: 'codex', term: 'ghostty' }), 0);
  f.add(fin(), 10);
  c.run(FOCUS_WAIT_MS);
  assert.deepEqual(got, [{ term: 'ghostty', app: undefined }, null]);
  assert.deepEqual(f.lastWhere, { term: 'ghostty', app: undefined }, 'a later finish without a terminal does not forget the last one');
});

test('finish: a new turn after the merge window is a new finish', () => {
  const c = clock(), f = finishes({ focus: () => { }, later: c.later });
  assert.equal(f.add(fin(), 0), true);
  assert.equal(f.add(fin(), FINISH_MERGE_MS + 1), true);
  assert.equal(f.add(fin({ kind: 'needs_input' }), FINISH_MERGE_MS + 2), true, 'a different kind is its own');
});
