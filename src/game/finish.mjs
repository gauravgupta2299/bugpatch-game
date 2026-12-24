// An agent finishing a turn can arrive twice: from its session log and from its hook, a scan apart. Only the
// hook knows the terminal it runs in. One finish = one pause and one "bring the terminal back"; when the first
// report has no terminal, wait a moment for the one that does before falling back.
export const FINISH_MERGE_MS = 5000; // two reports of one finish arrive within this
export const FOCUS_WAIT_MS = 2000; // more than one scan (1.5 s): long enough for the hook's report

const whereOf = e => (e.term || e.app ? { term: e.term, app: e.app } : null);

// focus(where | null): bring that terminal back (null: the one bugpatch started from). later: setTimeout.
export function finishes({ focus, later = setTimeout, mergeMs = FINISH_MERGE_MS, waitMs = FOCUS_WAIT_MS }) {
  let last = null, known = null;
  const done = (f, where) => { if (f.pending) { f.pending = false; focus(where); } };
  return {
    // true: a new finish (pause, sound); false: the same one reported again
    add(e, now) {
      const key = `${e.agent}|${e.project}|${e.kind}`, where = whereOf(e);
      if (where) known = where;
      if (last && last.key === key && now - last.at < mergeMs) {
        if (where && !last.where) { last.where = where; done(last, where); }
        return false;
      }
      const f = last = { key, at: now, where, pending: true };
      if (where) done(f, where); else later(() => done(f, null), waitMs);
      return true;
    },
    // the terminal of the latest finish that named one: for the "back to your agent" buttons
    get lastWhere() { return known; },
  };
}
