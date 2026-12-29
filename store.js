// Local journal model and IndexedDB persistence.
const JournalStore = (() => {
  const VERSION = 2;
  const uid = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
  const empty = () => ({ version: VERSION, activeId: null, sessions: [], theme: 'dark' });
  const newSession = () => ({
    id: uid(), startedAt: new Date().toISOString(), finishedAt: null,
    placeName: '', location: null, notes: '', weather: '', method: 'unknown', weatherType: 'unknown', catches: [], legacyCount: 0
  });
  const total = session => session.legacyCount + session.catches.length;
  const pointValid = p => p && Number.isFinite(p.lat) && Number.isFinite(p.lng) &&
    Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
  const dateValid = d => d === null || (typeof d === 'string' && Number.isFinite(Date.parse(d)));
  const measure = n => n === null || (Number.isFinite(n) && n > 0);
  const string = (s, max) => typeof s === 'string' && s.length <= max;
  const photoValid = p => typeof p === 'string' && p.length <= 8000000 &&
    /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(p);
  function validate(data) {
    if (!data || data.version !== VERSION || !Array.isArray(data.sessions) ||
        !['dark', 'light', 'system'].includes(data.theme)) throw new Error('Unsupported backup format.');
    const ids = new Set();
    const sessions = data.sessions.map(s => {
      if (!s || !string(s.id, 100) || !s.id || ids.has(s.id) || !dateValid(s.startedAt) ||
          !dateValid(s.finishedAt) || !string(s.placeName, 100) || !string(s.notes, 3000) ||
          !string(s.weather, 300) || !(s.location === null || pointValid(s.location)) ||
          !Number.isSafeInteger(s.legacyCount) || s.legacyCount < 0 ||
          !Array.isArray(s.catches) ||
          (s.method !== undefined && !['unknown', 'spinning', 'float', 'feeder', 'fly'].includes(s.method)) ||
          (s.weatherType !== undefined && !['unknown', 'calm', 'cloudy', 'windy', 'rain', 'storm', 'snow'].includes(s.weatherType)))
        throw new Error('Invalid session in backup.');
      ids.add(s.id);
      const catchIds = new Set();
      const catches = s.catches.map(c => {
        if (!c || !string(c.id, 100) || !c.id || catchIds.has(c.id) || !string(c.species, 60) ||
            !c.species.trim() || !measure(c.weight) || !measure(c.length) ||
            !Array.isArray(c.photos) || c.photos.length > 3 || !c.photos.every(photoValid))
          throw new Error('Invalid catch in backup.');
        catchIds.add(c.id);
        return { id: c.id, species: c.species, weight: c.weight, length: c.length, photos: [...c.photos] };
      });
      return { id: s.id, startedAt: s.startedAt, finishedAt: s.finishedAt, placeName: s.placeName,
        notes: s.notes, weather: s.weather, location: s.location ? { lat: s.location.lat, lng: s.location.lng } : null,
        method: s.method || 'unknown', weatherType: s.weatherType || 'unknown', legacyCount: s.legacyCount, catches };
    });
    if (data.activeId !== null && !ids.has(data.activeId)) throw new Error('Invalid active session.');
    return { version: VERSION, activeId: data.activeId, sessions, theme: data.theme };
  }
  function migrate(old, oldCount) {
    const data = empty();
    function convert(s) {
      const result = newSession();
      result.startedAt = s.startedAt || null;
      result.placeName = s.placeName || '';
      result.notes = s.notes || '';
      result.location = pointValid(s.location) ? { ...s.location } : null;
      result.catches = (s.catches || []).map(c => ({ id: uid(), species: c.species || 'Unknown',
        weight: c.weight || null, length: c.length || null, photos: [] }));
      result.legacyCount = Math.max(0, (s.count || 0) - result.catches.length);
      return result;
    }
    if (old && Array.isArray(old.history)) {
      data.sessions = old.history.map(s => ({ ...convert(s), finishedAt: s.startedAt || null }));
      if (old.active) {
        const active = convert(old.active);
        data.sessions.unshift(active); data.activeId = active.id;
      }
    } else if (Number.isSafeInteger(oldCount) && oldCount > 0) {
      const active = convert({ count: oldCount });
      data.sessions.push(active); data.activeId = active.id;
    }
    return validate(data);
  }
  function merge(local, incoming, choices = {}) {
    const result = validate(local), other = validate(incoming);
    for (const session of other.sessions) {
      const existing = result.sessions.find(s => s.id === session.id);
      if (existing && JSON.stringify(existing) === JSON.stringify(session)) continue;
      if (existing && choices[session.id] === 'local') continue;
      if (existing && choices[session.id] === 'incoming') {
        const index = result.sessions.indexOf(existing);
        result.sessions[index] = { ...session, finishedAt: result.activeId === session.id ? null : session.finishedAt };
        continue;
      }
      const copy = { ...session, catches: session.catches.map(c => ({ ...c, photos: [...c.photos] })) };
      if (existing) { copy.id = uid(); copy.placeName = (copy.placeName + ' (imported copy)').trim().slice(0, 100); }
      if (session.id === other.activeId && !result.activeId) result.activeId = copy.id;
      else if (session.id === other.activeId) copy.finishedAt = copy.finishedAt || copy.startedAt;
      result.sessions.push(copy);
    }
    return result;
  }
  let dbPromise;
  function database() {
    if (!dbPromise) dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open('my-fishsession', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('journal');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Close other tabs and try again.'));
    });
    return dbPromise;
  }
  async function read() {
    const db = await database();
    return new Promise((resolve, reject) => {
      const request = db.transaction('journal', 'readonly').objectStore('journal').get('current');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  async function write(data) {
    const db = await database();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('journal', 'readwrite');
      tx.objectStore('journal').put(data, 'current');
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error || new Error('Save failed.'));
    });
  }
  async function load() {
    const saved = await read();
    if (saved !== undefined) return validate(saved);
    let old, oldCount;
    try {
      const raw = localStorage.getItem('fishsession-log-v1');
      old = raw ? JSON.parse(raw) : null;
      oldCount = Number(localStorage.getItem('my-catch-count-v1'));
    } catch { throw new Error('Previous local data could not be read.'); }
    const data = migrate(old, oldCount);
    await write(data);
    return data;
  }
  return { uid, empty, newSession, total, validate, migrate, merge, load, write, photoValid };
})();
if (typeof module !== 'undefined') module.exports = JournalStore;
