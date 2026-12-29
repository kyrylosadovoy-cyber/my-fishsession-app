const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const store = require('./store.js');
const { mapProject, mapUnproject } = require('./map.js');
const advisor = require('./advisor.js');
require('./i18n-test.js');
const history = require('./history.js');
const trips = [
  ...[true, true, false].map((caught, i) => ({ finishedAt: '2026-01-01', legacyCount: 0,
    method: 'spinning', weatherType: 'windy', placeName: 'North bank',
    catches: caught ? [{ species: i ? 'Щука' : 'Pike' }] : [] })),
  ...[false, false, false].map(() => ({ finishedAt: '2026-01-02', legacyCount: 0,
    method: 'float', weatherType: 'calm', placeName: 'South bank', catches: [] })),
  { finishedAt: null, legacyCount: 0, method: 'float', catches: [{ species: 'Pike' }] },
  { finishedAt: '2026-01-03', legacyCount: 2, method: 'float', catches: [] }
];
const personal = history.analyze(trips, 'Pike', advisor.speciesKey);
assert.equal(personal.count, 6);
assert.equal(personal.groups[0].entries[0].success, 2);
assert.equal(personal.groups[0].entries[0].total, 3);
assert.equal(personal.groups[0].entries[1].success, 0);
assert.equal(history.analyze(trips.slice(0, 2), 'Pike', advisor.speciesKey).state, 'few');
assert.equal(history.analyze(trips, '', advisor.speciesKey).state, 'choose-species');
const tagged = store.empty();
tagged.sessions.push({ ...store.newSession(), method: 'spinning', weatherType: 'windy' });
assert.equal(store.validate(tagged).sessions[0].weatherType, 'windy');
const badTag = JSON.parse(JSON.stringify(tagged));
badTag.sessions[0].method = 'invalid';
assert.throws(() => store.validate(badTag));
const weather = require('./weather.js');
assert.equal(weather.coordinates('', 30), null);
assert.equal(weather.coordinates(91, 0), null);
assert.deepEqual(weather.coordinates('0', '0'), { lat: 0, lng: 0 });
const weatherUrl = new URL(weather.requestUrl({ lat: 50.456789, lng: 30.521234 }));
assert.equal(weatherUrl.searchParams.get('latitude'), '50.46');
assert.equal(weatherUrl.searchParams.get('longitude'), '30.52');
const current = { time: '2026-07-01T12:00', temperature_2m: 21, weather_code: 0,
  wind_speed_10m: 8, wind_gusts_10m: 12, surface_pressure: 1002 };
assert.equal(weather.parse({ current }).category, 'calm');
assert.equal(weather.parse({ current: { ...current, weather_code: 95 } }).category, 'storm');
assert.equal(weather.parse({ current: { ...current, weather_code: 73 } }).category, 'snow');
assert.equal(weather.parse({ current: { ...current, wind_speed_10m: 25 } }).category, 'windy');
assert.throws(() => weather.parse({}));
assert.equal(weather.season(50, new Date('2026-07-01Z')), 'summer');
assert.equal(weather.season(-33, new Date('2026-07-01Z')), 'winter');
assert.ok(advisor.suggest({ location: { lat: 50, lng: 30 }, weatherDetails: '21 °C' }).reasons.some(r => r.includes('21 °C')));
const pikePlan = advisor.suggest({ species: 'Pike', method: 'any', water: 'river',
  season: 'summer', weather: 'windy', clarity: 'clear', time: 'dawn', gear: 'spinning rod' });
assert.equal(pikePlan.method, 'spinning');
assert.ok(pikePlan.steps.some(s => s.includes('current')));
assert.ok(pikePlan.steps.some(s => s.includes('sheltered')));
assert.ok(pikePlan.reasons.some(s => s.includes('summer')));
const storm = advisor.suggest({ description: 'Thunderstorm near the lake' });
assert.equal(storm.title, 'Wait for safer conditions');
const carp = advisor.suggest({ description: 'Карп, озеро, зимой, мутная вода' });
assert.equal(carp.method, 'float');
assert.ok(carp.steps.some(s => s.includes('visibility')));
const unknown = advisor.suggest({ species: 'Other fish', method: 'feeder' });
assert.equal(unknown.method, 'feeder');
assert.ok(unknown.reasons.some(s => s.includes('general')));
for (const point of [{ lat: 50.45, lng: 30.52 }, { lat: -33.86, lng: 151.2 }, { lat: 0, lng: -179.9 }]) {
  const pixel = mapProject(point, 15), restored = mapUnproject(pixel.x, pixel.y, 15);
  assert.ok(Math.abs(restored.lat - point.lat) < 0.000001);
  assert.ok(Math.abs(restored.lng - point.lng) < 0.000001);
}
const old = {
  active: { startedAt: '2025-06-01T10:00:00Z', count: 3, notes: 'Windy',
    placeName: 'Lake', location: { lat: 50, lng: 30 }, catches: [{ species: 'Pike', weight: 2, length: 50 }] },
  history: [{ startedAt: null, count: 4 }]
};
const migrated = store.migrate(old);
assert.equal(migrated.sessions.length, 2);
const active = migrated.sessions.find(s => s.id === migrated.activeId);
assert.equal(store.total(active), 3);
assert.equal(active.legacyCount, 2);
assert.equal(active.catches[0].species, 'Pike');
assert.equal(active.notes, 'Windy');
assert.deepEqual(active.location, { lat: 50, lng: 30 });
assert.equal(store.total(migrated.sessions[1]), 4);
assert.equal(store.total(store.migrate(null, 7).sessions[0]), 7);
assert.deepEqual(store.validate(JSON.parse(JSON.stringify(migrated))), migrated);
assert.equal(store.merge(migrated, migrated).sessions.length, 2);
const changed = JSON.parse(JSON.stringify(migrated));
changed.sessions[0].notes = 'Different';
const merged = store.merge(migrated, changed);
assert.equal(merged.sessions.length, 3);
assert.equal(merged.activeId, migrated.activeId);
assert.equal(merged.sessions[0].notes, 'Windy');
const invalid = JSON.parse(JSON.stringify(migrated));
invalid.sessions[0].catches[0].photos = ['https://example.com/image.jpg'];
assert.throws(() => store.validate(invalid));
invalid.sessions[0].catches[0].photos = [];
invalid.sessions[0].location.lat = 120;
assert.throws(() => store.validate(invalid));
let handler;
const mockHttp = { createServer(fn) { handler = fn; return { listen() {} }; } };
vm.runInNewContext(fs.readFileSync('server.js', 'utf8'), {
  require: name => name === 'node:http' ? mockHttp : require(name), __dirname, process, console
});
async function checkRoutes() {
  const routes = ['/', '/app.js', '/store.js', '/map.js', '/advisor.js', '/weather.js', '/history.js', '/i18n.js', '/advice-i18n.js', '/sw.js', '/style.css',
    '/manifest.webmanifest', '/icon.png', '/icon-192.png', '/icon-512.png'];
  for (const route of routes) await new Promise((resolve, reject) => {
    handler({ url: route, method: 'GET' }, {
      writeHead(status) { if (status !== 200) reject(new Error('HTTP ' + status + ' ' + route)); },
      end(data) { if (data?.length) resolve(); else reject(new Error('Empty response ' + route)); }
    });
  });
  console.log('Migration, backup validation, merge, map projection and app routes passed.');
}
checkRoutes().catch(error => { console.error(error); process.exitCode = 1; });
