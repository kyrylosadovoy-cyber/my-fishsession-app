// Reconcile complete journal snapshots against the last shared snapshot.
// Device preferences and the active session remain local to the device.
const JournalSyncMerge = (() => {
  const store = typeof module !== 'undefined' ? require('./store.js') : JournalStore;
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  function reconcile(base, local, remote) {
    const snapshots = [base, local, remote].map(data => store.validate(data));
    const maps = snapshots.map(data => new Map(data.sessions.map(session => [session.id, session])));
    const ids = new Set(maps.flatMap(map => [...map.keys()]));
    const sessions = [], conflicts = [];
    for (const id of ids) {
      const [before, here, there] = maps.map(map => map.get(id) ?? null);
      let chosen;
      if (same(here, there)) chosen = here;
      else if (same(there, before)) chosen = here;
      else if (same(here, before) && !(id === local.activeId && !there)) chosen = there;
      else {
        conflicts.push({ id, base: before, local: here, remote: there });
        chosen = here;
      }
      if (chosen) sessions.push(chosen);
    }
    const journal = store.validate({ ...snapshots[1], sessions });
    return { journal, conflicts };
  }
  return { reconcile };
})();
if (typeof module !== 'undefined') module.exports = JournalSyncMerge;
