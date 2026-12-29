// Descriptive comparisons of completed, sufficiently documented fishing sessions.
const FishingHistory = (() => {
  const methods = { spinning: 'Spinning', float: 'Float', feeder: 'Feeder', fly: 'Fly' };
  const weather = { calm: 'Calm / sunny', cloudy: 'Cloudy', windy: 'Windy',
    rain: 'Rainy', snow: 'Snow', storm: 'Thunderstorm' };
  function analyze(sessions, species, speciesKey) {
    const target = speciesKey(species);
    if (!target) return { state: 'choose-species', groups: [] };
    const completed = sessions.filter(s => s.finishedAt && !s.legacyCount);
    if (completed.length < 3) return { state: 'few', count: completed.length, groups: [] };
    const definitions = [
      ['Fishing method', s => methods[s.method] ? [s.method, methods[s.method]] : null],
      ['Weather', s => weather[s.weatherType] ? [s.weatherType, weather[s.weatherType]] : null],
      ['Fishing spot', s => {
        const name = (s.placeName || '').trim().replace(/\s+/g, ' ');
        if (name) return ['name:' + name.toLowerCase(), name];
        const p = s.location;
        if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return null;
        const area = p.lat.toFixed(2) + ', ' + p.lng.toFixed(2);
        return ['area:' + area, 'Approximate area ' + area];
      }]
    ];
    const groups = [];
    for (const [label, identify] of definitions) {
      const buckets = new Map();
      for (const session of completed) {
        const identity = identify(session);
        if (!identity) continue;
        const [key, name] = identity;
        if (!buckets.has(key)) buckets.set(key, { name, total: 0, success: 0 });
        const bucket = buckets.get(key);
        bucket.total++;
        if (session.catches.some(c => speciesKey(c.species) === target)) bucket.success++;
      }
      const eligible = [...buckets.values()].filter(b => b.total >= 3)
        .sort((a, b) => b.success / b.total - a.success / a.total || b.total - a.total || a.name.localeCompare(b.name));
      if (eligible.length) groups.push({ label, entries: eligible });
    }
    return { state: groups.length ? 'ready' : 'untagged', count: completed.length, groups };
  }
  return { analyze };
})();
if (typeof module !== 'undefined') module.exports = FishingHistory;
