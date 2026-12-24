// One bugpatch tab at a time (browser-safe). Every click on the statusline's link opens a new tab, so a new
// tab announces itself and older ones give way: the tab you just opened is the one you're looking at.
// A tab is { t: when it opened, id: random }; ties (same millisecond) are broken by id, so exactly one yields.
export const yieldsTo = (me, other) => other.t > me.t || (other.t === me.t && other.id > me.id);
