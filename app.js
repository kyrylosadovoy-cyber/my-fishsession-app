const $ = selector => document.querySelector(selector);
const tr = FishI18n.t, fmt = FishI18n.format;
function renderFishOptions() {
  $('#species-options').replaceChildren(...Object.keys(FishI18n.fishNames).map(name => {
    const option = document.createElement('option');
    option.value = FishI18n.fishName(name);
    return option;
  }));
}
const make = (tag, text = '', className = '') => {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
};
const copy = value => JSON.parse(JSON.stringify(value));
let journal, draft = null, draftBaseline = '', editingCatch = null, draftPhotos = [], locationMap;
let photoGeneration = 0, saveQueue = Promise.resolve(), noticeTimer, savingSession = false;
const sessionDialog = $('#session-dialog'), catchDialog = $('#catch-dialog');
function notify(message) {
  const notice = $('#notice');
  notice.textContent = tr(message); notice.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 4500);
}
function persist() {
  const snapshot = copy(journal);
  const operation = saveQueue.catch(() => {}).then(() => JournalStore.write(snapshot));
  saveQueue = operation;
  return operation.then(() => true, () => {
    notify('Could not save on this device. Export a backup before closing.');
    return false;
  });
}
function dateText(value) {
  return value ? new Date(value).toLocaleDateString(FishI18n.language, { year: 'numeric', month: 'short', day: 'numeric' }) : tr('Date unknown');
}
function monthKey(date) {
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0');
}
function localDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  return monthKey(date) + '-' + String(date.getDate()).padStart(2, '0') + 'T' +
    String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
}
function activeSession() { return journal.sessions.find(s => s.id === journal.activeId); }
function completed() { return journal.sessions.filter(s => s.id !== journal.activeId); }
function button(text, fn, className = '') {
  const el = make('button', tr(text), className);
  el.type = 'button'; el.addEventListener('click', fn); return el;
}
function applyTheme() {
  document.documentElement.dataset.theme = journal.theme;
  $('#theme').value = journal.theme;
}
function showView(view) {
  if (!['journal', 'stats', 'settings', 'advisor'].includes(view)) view = 'journal';
  document.querySelectorAll('.view').forEach(el => { el.hidden = el.id !== 'view-' + view; });
  document.querySelectorAll('[data-view]').forEach(el => {
    if (el.dataset.view === view) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  });
  if (view === 'stats') renderStats();
  if (view === 'advisor' && journal) renderAdvisorSessions();
}
document.querySelectorAll('[data-view]').forEach(el => el.addEventListener('click', () => showView(el.dataset.view)));
$('.brand').addEventListener('click', () => showView('journal'));
function catchDescription(c) {
  return [c.species, c.weight && c.weight + ' kg', c.length && c.length + ' cm'].filter(Boolean).join(' · ');
}
function renderJournal() {
  renderSavedSpots();
  const active = activeSession(), banner = $('#active-banner');
  banner.replaceChildren(); banner.hidden = !active;
  $('#new-session').textContent = tr(active ? 'Resume fishing session' : '＋ Start fishing session');
  if (active) {
    banner.append(make('div', tr('IN PROGRESS'), 'eyebrow'),
      make('h2', active.placeName || tr('Current session')),
      make('p', dateText(active.startedAt) + ' · ' + fmt('{n} fish', { n: JournalStore.total(active) }), 'muted'),
      button('Open session', () => openSession(active)));
  }
  const all = completed().sort((a, b) => (b.startedAt || '').localeCompare(a.startedAt || ''));
  const speciesSelect = $('#filter-species'), selected = speciesSelect.value;
  const species = [...new Set(all.flatMap(s => s.catches.map(c => c.species)))].sort();
  speciesSelect.replaceChildren(new Option(tr('All species'), ''), ...species.map(s => new Option(s, s)));
  speciesSelect.value = species.includes(selected) ? selected : '';
  const query = $('#search').value.trim().toLowerCase(), filter = speciesSelect.value, month = $('#filter-month').value;
  const matches = all.filter(s => {
    const text = [s.placeName, s.notes, s.weather, ...s.catches.map(c => c.species)].join(' ').toLowerCase();
    return (!query || text.includes(query)) && (!filter || s.catches.some(c => c.species === filter)) &&
      (!month || (s.startedAt && monthKey(new Date(s.startedAt)) === month));
  });
  $('#session-count').textContent = fmt('{n} sessions', { n: matches.length });
  const list = $('#session-list'); list.replaceChildren();
  if (!matches.length) list.append(make('p', tr(all.length ? 'No sessions match your filters.' : 'No completed sessions yet. Start your first fishing session above.'), 'empty-state'));
  for (const s of matches) {
    const card = make('article', '', 'session-card');
    const photo = s.catches.find(c => c.photos.length)?.photos[0];
    if (photo) { const image = make('img'); image.src = photo; image.alt = tr('Catch photo'); card.append(image); }
    const content = make('div', '', 'session-content');
    content.append(make('div', dateText(s.startedAt), 'eyebrow'), make('h3', s.placeName || tr('Fishing session')),
      make('p', fmt('{n} fish', { n: JournalStore.total(s) }) + ' · ' + ([...new Set(s.catches.map(c => c.species))].join(', ') || tr('No species recorded')), 'muted'));
    if (s.notes) content.append(make('p', s.notes.slice(0, 130) + (s.notes.length > 130 ? '…' : ''), 'excerpt'));
    card.append(content, button('Open', () => openSession(s)));
    list.append(card);
  }
}
function renderSavedSpots() {
  const list = $('#spot-list'); list.replaceChildren();
  const spots = journal.sessions.filter(s => s.location);
  if (!spots.length) { list.append(make('p', tr('No saved spots yet.'), 'muted')); return; }
  for (const session of [...spots].sort((a, b) => (b.startedAt || '').localeCompare(a.startedAt || ''))) {
    const row = make('div', '', 'stat-row');
    row.append(make('span', (session.placeName || tr('Fishing spot')) + ' · ' + dateText(session.startedAt)),
      button('View on map', () => {
        locationMap ||= createLocationMap();
        locationMap.open(session.location, false);
      }));
    list.append(row);
  }
}
['#search', '#filter-species', '#filter-month'].forEach(id => $(id).addEventListener('input', renderJournal));
$('#clear-filters').addEventListener('click', () => {
  $('#search').value = $('#filter-species').value = $('#filter-month').value = ''; renderJournal();
});
function openSession(session) {
  draft = copy(session);
  $('#session-save-status').textContent = '';
  draftBaseline = JSON.stringify(draft);
  $('#editor-title').textContent = tr(journal.sessions.some(s => s.id === draft.id) ? 'Session details' : 'New session');
  $('#session-time').value = localDateTime(draft.startedAt);
  $('#place-name').value = draft.placeName; $('#notes').value = draft.notes; $('#weather').value = draft.weather;
  $('#session-method').value = draft.method || 'unknown';
  $('#session-weather-type').value = draft.weatherType || 'unknown';
  $('#legacy-field').hidden = !draft.legacyCount;
  $('#legacy-count').value = draft.legacyCount;
  $('#finish-session').hidden = journal.activeId !== draft.id && journal.sessions.some(s => s.id === draft.id);
  const exists = journal.sessions.some(s => s.id === draft.id);
  $('#delete-session').hidden = !exists;
  $('#share-session').hidden = !exists;
  renderDraft(); sessionDialog.showModal();
}
function readDraftFields() {
  if (!draft) return;
  const time = $('#session-time').value;
  if (time) {
    // Keep the original seconds when the displayed minute has not changed.
    if (localDateTime(draft.startedAt) !== time) draft.startedAt = new Date(time).toISOString();
  } else draft.startedAt = null;
  draft.placeName = $('#place-name').value.trim();
  draft.notes = $('#notes').value;
  draft.weather = $('#weather').value.trim();
  draft.method = $('#session-method').value;
  draft.weatherType = $('#session-weather-type').value;
  if (!$('#legacy-field').hidden) {
    const count = Number($('#legacy-count').value);
    if (Number.isSafeInteger(count) && count >= 0) draft.legacyCount = count;
  }
}
function renderDraft() {
  if (!draft) return;
  $('#spot-status').textContent = draft.location
    ? fmt('Pin: {lat}, {lng}', { lat: draft.location.lat.toFixed(5), lng: draft.location.lng.toFixed(5) }) : tr('No map point saved.');
  $('#clear-spot').hidden = !draft.location;
  const list = $('#editor-catches'); list.replaceChildren();
  if (draft.legacyCount) list.append(make('p', fmt('{n} earlier fish without details.', { n: draft.legacyCount }), 'muted'));
  if (!draft.catches.length && !draft.legacyCount) list.append(make('p', tr('No catches yet.'), 'muted'));
  for (const c of draft.catches) {
    const row = make('div', '', 'catch-row');
    const desc = make('div', '', 'catch-desc');
    desc.append(make('strong', catchDescription(c)));
    if (c.photos[0]) { const img = make('img'); img.src = c.photos[0]; img.alt = 'Catch photo'; row.append(img); }
    row.append(desc, button('Edit', () => openCatch(c)));
    list.append(row);
  }
}
$('#new-session').addEventListener('click', () => openSession(activeSession() || JournalStore.newSession()));
function closeSession() {
  if (savingSession) return;
  readDraftFields();
  if (draft && JSON.stringify(draft) !== draftBaseline && !confirm(tr('Discard unsaved session changes?'))) return;
  sessionDialog.close();
}
$('#close-session').addEventListener('click', closeSession);
sessionDialog.addEventListener('cancel', event => { event.preventDefault(); closeSession(); });
sessionDialog.addEventListener('close', () => { draft = null; });
async function commitSession(finish) {
  if (!draft || savingSession) return;
  if (!$('#session-form').reportValidity()) return;
  readDraftFields();
  const exists = journal.sessions.some(s => s.id === draft.id);
  if (!exists && journal.activeId && !finish) { notify('Finish the current session first.'); return; }
  const previousFinished = draft.finishedAt;
  const previousSessions = journal.sessions, previousActive = journal.activeId;
  if (finish) draft.finishedAt = new Date().toISOString();
  const saved = copy(draft);
  if (exists) journal.sessions = journal.sessions.map(s => s.id === saved.id ? saved : s);
  else journal.sessions = [saved, ...journal.sessions];
  if (finish) { if (journal.activeId === saved.id) journal.activeId = null; }
  else if (!exists) journal.activeId = saved.id;
  savingSession = true;
  $('#session-save-status').textContent = tr('Saving…');
  $('#session-form').inert = true;
  try {
    if (await persist()) {
      sessionDialog.close(); renderJournal();
      notify(finish ? 'Session finished.' : 'Session saved.');
    } else {
      journal.sessions = previousSessions; journal.activeId = previousActive;
      draft.finishedAt = previousFinished;
      $('#session-save-status').textContent = tr('Could not save. Your edits are still open. Check device storage and try again.');
    }
  } finally {
    savingSession = false; $('#session-form').inert = false;
  }
}
$('#session-form').addEventListener('submit', event => { event.preventDefault(); commitSession(false); });
$('#finish-session').addEventListener('click', () => commitSession(true));
$('#open-map').addEventListener('click', () => {
  if (!draft) return;
  readDraftFields();
  locationMap ||= createLocationMap();
  locationMap.open(draft.location, true, point => { if (draft) { draft.location = point; renderDraft(); } });
});
$('#clear-spot').addEventListener('click', () => { if (draft) { draft.location = null; renderDraft(); } });
function renderPhotos() {
  const preview = $('#photo-preview'); preview.replaceChildren();
  draftPhotos.forEach((photo, index) => {
    const item = make('div', '', 'photo-item'), img = make('img');
    img.src = photo; img.alt = fmt('Catch photo {n}', { n: index + 1 });
    item.append(img, button('Remove', () => { draftPhotos.splice(index, 1); renderPhotos(); }));
    preview.append(item);
  });
}
function openCatch(c = null) {
  editingCatch = c?.id || null;
  $('#catch-title').textContent = tr(c ? 'Edit catch' : 'New catch');
  $('#species').value = c?.species || '';
  $('#weight').value = c?.weight ?? ''; $('#length').value = c?.length ?? '';
  $('#photos').value = ''; $('#photo-status').textContent = '';
  $('#save-catch').disabled = false; $('#delete-catch').hidden = !c;
  draftPhotos = c ? [...c.photos] : [];
  renderPhotos(); catchDialog.showModal();
}
$('#add-catch').addEventListener('click', () => openCatch());
$('#close-catch').addEventListener('click', () => catchDialog.close());
$('#cancel-catch').addEventListener('click', () => catchDialog.close());
$('#delete-catch').addEventListener('click', () => {
  if (draft && editingCatch && confirm(tr('Remove this catch from the session?'))) {
    draft.catches = draft.catches.filter(c => c.id !== editingCatch);
    catchDialog.close(); renderDraft();
  }
});
catchDialog.addEventListener('close', () => { photoGeneration++; });
async function compressPhoto(file) {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve; image.onerror = reject; image.src = url;
    });
    const scale = Math.min(1, 1280 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const result = canvas.toDataURL('image/jpeg', 0.78);
    if (!JournalStore.photoValid(result)) throw new Error('Image could not be processed.');
    return result;
  } finally { URL.revokeObjectURL(url); }
}
$('#photos').addEventListener('change', async event => {
  const files = [...event.target.files], remaining = 3 - draftPhotos.length, generation = ++photoGeneration;
  if (files.length > remaining) {
    $('#photo-status').textContent = fmt('Only {n} more photos can be added.', { n: remaining });
    event.target.value = ''; return;
  }
  $('#save-catch').disabled = true; $('#photo-status').textContent = tr('Preparing photos…');
  try {
    const photos = await Promise.all(files.map(compressPhoto));
    if (generation !== photoGeneration) return;
    draftPhotos.push(...photos); renderPhotos(); $('#photo-status').textContent = '';
  } catch {
    if (generation === photoGeneration) $('#photo-status').textContent = tr('Could not open a photo. Try JPEG or PNG.');
  } finally {
    if (generation === photoGeneration) { $('#save-catch').disabled = false; $('#photos').value = ''; }
  }
});
$('#catch-form').addEventListener('submit', event => {
  event.preventDefault();
  if (!draft) return;
  const species = $('#species').value.trim();
  const measure = id => $(id).value === '' ? null : Number($(id).value);
  const weight = measure('#weight'), length = measure('#length');
  if (!species || [weight, length].some(n => n !== null && (!Number.isFinite(n) || n <= 0))) {
    notify('Enter a species and positive measurements.'); return;
  }
  const c = { id: editingCatch || JournalStore.uid(), species, weight, length, photos: [...draftPhotos] };
  if (editingCatch) draft.catches = draft.catches.map(item => item.id === editingCatch ? c : item);
  else draft.catches.push(c);
  catchDialog.close(); renderDraft();
});
$('#delete-session').addEventListener('click', async () => {
  if (!draft || !confirm(tr('Permanently delete this session and its catches?'))) return;
  journal.sessions = journal.sessions.filter(s => s.id !== draft.id);
  if (journal.activeId === draft.id) journal.activeId = null;
  sessionDialog.close(); renderJournal();
  if (await persist()) notify('Session deleted.');
});
function renderStats() {
  const sessions = completed();
  const catches = sessions.flatMap(s => s.catches.map(c => ({ ...c, date: s.startedAt })));
  const total = sessions.reduce((n, s) => n + JournalStore.total(s), 0);
  const cards = $('#stat-cards'); cards.replaceChildren();
  const thisYear = new Date().getFullYear();
  const yearTotal = sessions.filter(s => s.startedAt && new Date(s.startedAt).getFullYear() === thisYear)
    .reduce((n, s) => n + JournalStore.total(s), 0);
  const average = sessions.length ? (total / sessions.length).toLocaleString(FishI18n.language, { maximumFractionDigits: 1 }) : '0';
  for (const [label, value] of [['Sessions', sessions.length], ['Fish caught', total], ['Fish this year', yearTotal], ['Fish per session', average]]) {
    const card = make('div', '', 'stat-card');
    card.append(make('strong', String(value)), make('span', tr(label), 'muted')); cards.append(card);
  }
  const months = Number($('#chart-period').value), now = new Date(), values = [];
  for (let i = months - 1; i >= 0; i--) {
    const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = monthKey(date);
    const count = sessions.filter(s => s.startedAt && monthKey(new Date(s.startedAt)) === key)
      .reduce((n, s) => n + JournalStore.total(s), 0);
    values.push({ date, count });
  }
  const chart = $('#chart'); chart.replaceChildren();
  const max = Math.max(1, ...values.map(v => v.count));
  for (const value of values) {
    const column = make('div', '', 'chart-column');
    column.title = value.date.toLocaleDateString(FishI18n.language, { month: 'long', year: 'numeric' }) + ': ' + value.count;
    const bar = make('div', '', 'chart-bar');
    bar.style.height = Math.max(2, value.count / max * 100) + '%';
    const track = make('div', '', 'chart-track'); track.append(bar);
    column.append(track, make('span', value.date.toLocaleDateString(FishI18n.language, { month: 'short' }).slice(0, 1)));
    chart.append(column);
  }
  const records = $('#records'); records.replaceChildren();
  for (const [field, label, unit] of [['weight', 'Heaviest fish', 'kg'], ['length', 'Longest fish', 'cm']]) {
    const best = catches.filter(c => c[field] !== null).reduce((a, b) => !a || b[field] > a[field] ? b : a, null);
    const row = make('div', '', 'stat-row');
    row.append(make('span', tr(label)), make('strong', best ? best.species + ' · ' + best[field] + ' ' + unit : tr('No measurements')));
    records.append(row);
  }
  const species = new Map();
  for (const c of catches) species.set(c.species, (species.get(c.species) || 0) + 1);
  const bySpecies = $('#species-stats'); bySpecies.replaceChildren();
  if (!species.size) bySpecies.append(make('p', tr('No species recorded yet.'), 'muted'));
  for (const [name, count] of [...species].sort((a, b) => b[1] - a[1])) {
    const row = make('div', '', 'species-row');
    const heading = make('div', '', 'stat-row'); heading.append(make('span', name), make('strong', String(count)));
    const bar = make('progress'); bar.max = catches.length; bar.value = count;
    bar.setAttribute('aria-label', name); row.append(heading, bar); bySpecies.append(row);
  }
}
$('#chart-period').addEventListener('change', renderStats);
function renderAdvisorSessions() {
  const select = $('#advisor-session'), previous = select.value;
  select.replaceChildren(new Option(tr('Enter details manually'), ''));
  for (const session of journal.sessions) {
    const label = dateText(session.startedAt) + ' · ' + (session.placeName || tr('Fishing session'));
    select.add(new Option(label, session.id));
  }
  select.value = journal.sessions.some(s => s.id === previous) ? previous : '';
  $('#advisor-latest').disabled = !completed().length;
}
$('#advisor-latest').addEventListener('click', () => {
  const latest = [...completed()].sort((a, b) => (b.startedAt || '').localeCompare(a.startedAt || ''))[0];
  if (!latest) return;
  $('#advisor-session').value = latest.id;
  $('#advisor-session').dispatchEvent(new Event('change', { bubbles: true }));
});
let advisorLocationVersion = 0, advisorWeather = null, advisorSeasonAuto = false;
function advisorPoint() {
  return FishingWeather.coordinates($('#advisor-lat').value, $('#advisor-lng').value);
}
function invalidateAdvisorWeather() {
  advisorLocationVersion++;
  if (advisorWeather && $('#advisor-weather').value === advisorWeather.category)
    $('#advisor-weather').value = 'unknown';
  advisorWeather = null;
  $('#advisor-fetch-weather').disabled = false;
  $('#advisor-weather-status').textContent = tr('Weather can also be entered manually below.');
  lastAdvice = null; $('#advisor-result').hidden = true;
}
function showAdvisorLocation() {
  const point = advisorPoint();
  $('#advisor-location-status').textContent = point
    ? fmt('Selected: {lat}, {lng} · Kept in this form only.', { lat: point.lat.toFixed(5), lng: point.lng.toFixed(5) })
    : tr('No valid location selected.');
  if (advisorSeasonAuto) { $('#advisor-season').value = 'unknown'; advisorSeasonAuto = false; }
  if (point && $('#advisor-season').value === 'unknown') {
    const season = FishingWeather.season(point.lat);
    if (season) { $('#advisor-season').value = season; advisorSeasonAuto = true; }
  }
}
function setAdvisorLocation(point) {
  invalidateAdvisorWeather();
  $('#advisor-lat').value = point?.lat ?? '';
  $('#advisor-lng').value = point?.lng ?? '';
  showAdvisorLocation();
  if (point && $('#advisor-auto-weather').checked) void fetchAdvisorWeather();
}
for (const id of ['#advisor-lat', '#advisor-lng']) {
  $(id).addEventListener('input', () => { invalidateAdvisorWeather(); showAdvisorLocation(); });
}
$('#advisor-season').addEventListener('change', () => { advisorSeasonAuto = false; });
$('#advisor-weather').addEventListener('change', () => {
  advisorLocationVersion++;
  $('#advisor-fetch-weather').disabled = false;
  if (advisorWeather) {
    advisorWeather = null;
    $('#advisor-weather-status').textContent = tr('Weather set manually.');
  } else $('#advisor-weather-status').textContent = tr('Weather set manually.');
});
$('#advisor-clear-location').addEventListener('click', () => setAdvisorLocation(null));
$('#advisor-gps').addEventListener('click', () => {
  if (!navigator.geolocation) { $('#advisor-location-status').textContent = tr('GPS is unavailable in this browser.'); return; }
  const version = ++advisorLocationVersion;
  $('#advisor-fetch-weather').disabled = false;
  $('#advisor-location-status').textContent = tr('Waiting for location permission and GPS…');
  navigator.geolocation.getCurrentPosition(position => {
    if (version !== advisorLocationVersion) return;
    setAdvisorLocation({ lat: position.coords.latitude, lng: position.coords.longitude });
  }, () => {
    if (version === advisorLocationVersion)
      $('#advisor-location-status').textContent = tr('Could not get GPS. Check permission and use localhost or HTTPS, or enter coordinates.');
  }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
});
async function fetchAdvisorWeather() {
  const point = advisorPoint();
  if (!point) { $('#advisor-weather-status').textContent = tr('Get GPS, select a saved session, or enter valid coordinates first.'); return; }
  const version = ++advisorLocationVersion, controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  $('#advisor-fetch-weather').disabled = true;
  $('#advisor-weather-status').textContent = tr('Fetching weather from Open-Meteo…');
  try {
    const response = await fetch(FishingWeather.requestUrl(point), { signal: controller.signal, referrerPolicy: 'no-referrer', credentials: 'omit' });
    if (!response.ok) throw new Error('Weather unavailable');
    const weather = FishingWeather.parse(await response.json());
    if (version !== advisorLocationVersion) return;
    advisorWeather = weather;
    $('#advisor-weather').value = weather.category;
    $('#advisor-weather-status').textContent = FishAdviceI18n.weather(weather) + ' · ' + tr('Model estimate, check local conditions.');
    lastAdvice = null; $('#advisor-result').hidden = true;
  } catch {
    if (version === advisorLocationVersion)
      $('#advisor-weather-status').textContent = tr('Weather unavailable. Check your internet connection or enter weather manually.');
  } finally {
    clearTimeout(timer);
    if (version === advisorLocationVersion) $('#advisor-fetch-weather').disabled = false;
  }
}
$('#advisor-fetch-weather').addEventListener('click', fetchAdvisorWeather);
$('#advisor-auto-weather').addEventListener('change', () => {
  if ($('#advisor-auto-weather').checked && advisorPoint()) void fetchAdvisorWeather();
});
$('#advisor-session').addEventListener('change', () => {
  const session = journal.sessions.find(s => s.id === $('#advisor-session').value);
  setAdvisorLocation(session?.location || null);
  if (!session) return;
  $('#advisor-place').value = session.placeName;
  $('#advisor-description').value = [session.notes, session.weather ? 'Weather notes: ' + session.weather : ''].filter(Boolean).join('\n').slice(0, 2000);
  $('#advisor-method').value = session.method && session.method !== 'unknown' ? session.method : 'any';
  if (!advisorWeather) {
    $('#advisor-weather').value = session.weatherType || 'unknown';
    if (session.weatherType && session.weatherType !== 'unknown')
      $('#advisor-weather-status').textContent = tr('Weather type from the selected session.');
  }
  if (session.catches.length) $('#advisor-species').value = session.catches[0].species;
});
let lastAdvice = null;
$('#advisor-form').addEventListener('input', () => {
  lastAdvice = null; $('#advisor-result').hidden = true;
});
$('#advisor-form').addEventListener('change', () => {
  lastAdvice = null; $('#advisor-result').hidden = true;
});
$('#advisor-form').addEventListener('submit', event => {
  event.preventDefault();
  const value = id => $('#advisor-' + id).value.trim();
  const advice = FishingAdvisor.suggest({
    species: value('species'), method: value('method'), water: value('water'),
    season: value('season'), weather: value('weather'), clarity: value('clarity'),
    time: value('time'), place: value('place'), gear: value('gear'), description: value('description'),
    location: advisorPoint(), weatherDetails: advisorWeather ? FishAdviceI18n.weather(advisorWeather) : '',
    weatherSnapshot: advisorWeather
  });
  lastAdvice = advice;
  const result = $('#advisor-result'); result.replaceChildren(); result.hidden = false;
  result.append(make('div', tr('SUGGESTED APPROACH'), 'eyebrow'), make('h2', FishAdviceI18n.text(advice.title)));
  const addList = (heading, items) => {
    if (!items.length) return;
    result.append(make('h3', tr(heading)));
    const list = make('ol');
    for (const item of items) list.append(make('li', FishAdviceI18n.text(item)));
    result.append(list);
  };
  addList('What to try', advice.steps);
  addList('Why this approach', advice.reasons);
  if (advice.alternative) result.append(make('h3', tr('Plan B')), make('p', FishAdviceI18n.text(advice.alternative)));
  addList('Keep in mind', advice.cautions);
  if (advice.title !== 'Wait for safer conditions') {
    const history = FishingHistory.analyze(journal.sessions, value('species'), FishingAdvisor.speciesKey);
    result.append(make('h3', tr('Your fishing history')));
    if (history.state === 'choose-species')
      result.append(make('p', tr('Enter a target species to compare your past trips.'), 'muted'));
    else if (history.state === 'few')
      result.append(make('p', fmt('Only {n} usable completed trips. At least 3 are needed for a comparison.', { n: history.count }), 'muted'));
    else if (history.state === 'untagged')
      result.append(make('p', tr('No group has 3 completed trips with the same method, weather or spot. Add optional tags to your sessions.'), 'muted'));
    else {
      result.append(make('p', tr('Trips with at least one catch of the target species / trips in that group. Only groups with 3 or more trips are shown.'), 'muted'));
      for (const group of history.groups) {
        result.append(make('h4', tr(group.label)));
        const list = make('ul');
        for (const entry of group.entries.slice(0, 4))
          list.append(make('li', (entry.name.startsWith('Approximate area ') ? fmt('Approximate area {area}', { area: entry.name.slice(17) }) : group.label === 'Fishing spot' ? entry.name : tr(entry.name)) + ' · ' + entry.success + '/' + entry.total + ' (' +
            Math.round(100 * entry.success / entry.total) + '%)'));
        result.append(list);
        const [first, second] = group.entries;
        if (second && first.success > 0 && first.success / first.total > second.success / second.total)
          result.append(make('p', fmt('Consider testing {name} again if conditions are similar. This is a lead from your journal, not a prediction.', { name: group.label === 'Fishing spot' ? first.name : tr(first.name) }), 'muted'));
        if (group.entries.length > 4) result.append(make('p', tr('Showing the four highest observed rates.'), 'muted'));
      }
      result.append(make('p', tr('These are observations from your journal. Trip duration, location and other conditions may differ. Small samples cannot establish what caused a catch.'), 'muted'));
    }
  }
  if (journal.sessions.length) {
    const label = make('label', tr('Save advice to session')), select = make('select');
    select.append(new Option(tr('Choose a session'), ''));
    for (const session of journal.sessions)
      select.add(new Option(dateText(session.startedAt) + ' · ' + (session.placeName || tr('Fishing session')), session.id));
    select.value = value('session'); label.append(select);
    result.append(label, button('Add to session notes', async () => {
      if (!lastAdvice) return;
      const session = journal.sessions.find(s => s.id === select.value);
      if (!session) { notify('Choose a session first.'); return; }
      const text = [FishAdviceI18n.text(advice.title), ...advice.steps.map(FishAdviceI18n.text),
        tr('Plan B') + ': ' + FishAdviceI18n.text(advice.alternative), ...advice.cautions.map(FishAdviceI18n.text)].join('\n');
      const combined = [session.notes, text].filter(Boolean).join('\n\n');
      if (combined.length > 3000) { notify('Session notes are full. Shorten them before adding advice.'); return; }
      session.notes = combined; renderJournal();
      if (await persist()) notify('Advice added to session notes.');
    }));
  }
  result.scrollIntoView({ behavior: 'smooth', block: 'start' });
});
$('#theme').addEventListener('change', async () => {
  journal.theme = $('#theme').value; applyTheme(); await persist();
});
$('#language').value = FishI18n.language;
$('#language').addEventListener('change', () => {
  FishI18n.set($('#language').value);
  renderFishOptions();
  if (!journal) return;
  renderJournal(); renderStats(); renderAdvisorSessions(); connectionStatus(); setupOffline();
  lastAdvice = null; $('#advisor-result').hidden = true;
  const point = advisorPoint();
  $('#advisor-location-status').textContent = point
    ? fmt('Selected: {lat}, {lng} · Kept in this form only.', { lat: point.lat.toFixed(5), lng: point.lng.toFixed(5) })
    : tr('No location selected.');
  $('#advisor-weather-status').textContent = advisorWeather
    ? FishAdviceI18n.weather(advisorWeather) + ' · ' + tr('Model estimate, check local conditions.')
    : tr('Weather can also be entered manually below.');
});
function download(blob, filename) {
  const url = URL.createObjectURL(blob), link = make('a');
  link.href = url; link.download = filename; document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
$('#export').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(journal)], { type: 'application/json' });
  download(blob, 'fishsession-backup-' + monthKey(new Date()) + '.json');
  notify('Backup prepared.');
});
$('#import-button').addEventListener('click', () => $('#import-file').click());
let pendingImport = null;
async function applyImport(incoming, choices = {}) {
  journal = JournalStore.merge(journal, incoming, choices);
  applyTheme(); renderJournal(); renderStats();
  if (await persist()) notify('Backup imported.');
}
$('#cancel-import').addEventListener('click', () => $('#import-dialog').close());
$('#import-dialog').addEventListener('close', () => { pendingImport = null; });
$('#confirm-import').addEventListener('click', async () => {
  if (!pendingImport) return;
  const { incoming, selects } = pendingImport;
  const choices = Object.fromEntries(selects.map(([id, select]) => [id, select.value]));
  $('#import-dialog').close();
  await applyImport(incoming, choices);
});
$('#import-file').addEventListener('change', async event => {
  const file = event.target.files[0]; event.target.value = '';
  if (!file) return;
  try {
    const incoming = JournalStore.validate(JSON.parse(await file.text()));
    const conflicts = incoming.sessions.filter(session => {
      const local = journal.sessions.find(item => item.id === session.id);
      return local && JSON.stringify(local) !== JSON.stringify(session);
    });
    if (conflicts.length) {
      const container = $('#import-conflicts'); container.replaceChildren();
      const selects = [];
      for (const session of conflicts) {
        const local = journal.sessions.find(item => item.id === session.id);
        const panel = make('div', '', 'panel');
        panel.append(make('h3', dateText(session.startedAt)));
        for (const [label, item] of [['Keep this device', local], ['Use imported version', session]]) {
          panel.append(make('p', tr(label) + ' · ' + (item.placeName || tr('Fishing session')) +
            ' · ' + fmt('{n} fish', { n: JournalStore.total(item) }) + (item.notes ? ' · ' + item.notes.slice(0, 160) : ''), 'muted'));
        }
        const select = make('select');
        for (const [value, label] of [['both', 'Keep both'], ['local', 'Keep this device'], ['incoming', 'Use imported version']])
          select.add(new Option(tr(label), value));
        const label = make('label', tr('Review conflicting records')); label.append(select); panel.append(label);
        container.append(panel); selects.push([session.id, select]);
      }
      pendingImport = { incoming, selects };
      $('#import-dialog').showModal(); return;
    }
    if (!confirm(fmt('Merge {n} sessions into this journal? Conflicting records will be kept as copies.', { n: incoming.sessions.length }))) return;
    await applyImport(incoming);
  } catch (error) { notify(FishI18n.language === 'en' ? 'Import failed: ' + (error.message || 'Invalid backup.') : 'Import failed. Check the backup file.'); }
});
$('#share-session').addEventListener('click', async () => {
  if (!draft) return;
  readDraftFields();
  const canvas = document.createElement('canvas'); canvas.width = 1080; canvas.height = 720;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 1080, 720);
  gradient.addColorStop(0, '#102f3a'); gradient.addColorStop(1, '#176b65');
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, 1080, 720);
  ctx.fillStyle = '#9de4d0'; ctx.font = 'bold 28px sans-serif'; ctx.fillText('MY FISHSESSION', 70, 90);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 105px sans-serif'; ctx.fillText(fmt('{n} fish', { n: JournalStore.total(draft) }), 65, 245);
  ctx.font = '36px sans-serif'; ctx.fillText(dateText(draft.startedAt), 70, 320);
  ctx.font = '32px sans-serif';
  const names = [...new Set(draft.catches.map(c => c.species))].join(' · ');
  ctx.fillText(names.length > 48 ? names.slice(0, 45) + '…' : names || tr('Fishing session'), 70, 390);
  ctx.fillStyle = '#9de4d0'; ctx.font = '24px sans-serif'; ctx.fillText(tr('Fishing journal'), 70, 650);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) { notify('Could not create the card.'); return; }
  const file = new File([blob], 'fishsession.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'My Fishsession' }); }
    catch (error) { if (error.name !== 'AbortError') notify('Sharing was unavailable.'); }
  } else { download(blob, 'fishsession.png'); notify('Catch card prepared without location or notes.'); }
});
async function setupOffline() {
  const status = $('#offline-status');
  if (!('serviceWorker' in navigator) || !window.isSecureContext) {
    status.textContent = tr('Offline installation requires localhost or HTTPS in a supported browser.'); return;
  }
  try {
    const existing = await navigator.serviceWorker.getRegistration('./');
    if (existing?.active && !navigator.onLine) {
      status.textContent = tr('App files are ready for offline use on this device.'); return;
    }
    await navigator.serviceWorker.register('./sw.js');
    await navigator.serviceWorker.ready;
    status.textContent = tr('App files are ready for offline use on this device.');
  } catch { status.textContent = tr('Offline setup failed. Reload while connected and try again.'); }
}
function connectionStatus() {
  $('#connection').textContent = tr(navigator.onLine ? 'Local journal' : 'Offline');
}
window.addEventListener('online', connectionStatus); window.addEventListener('offline', connectionStatus);
let installPrompt = null;
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
  $('#install-app').hidden = false;
});
$('#install-app').addEventListener('click', async () => {
  if (!installPrompt) return;
  const prompt = installPrompt;
  installPrompt = null;
  $('#install-app').hidden = true;
  try { await prompt.prompt(); } catch { /* The manual installation steps remain available. */ }
});
window.addEventListener('appinstalled', () => {
  installPrompt = null;
  $('#install-app').hidden = true;
});
async function initialize() {
  $('#new-session').disabled = true;
  try {
    journal = await JournalStore.load();
    applyTheme(); renderJournal(); renderStats(); connectionStatus();
    $('#new-session').disabled = false;
    setupOffline();
  } catch (error) {
    notify(FishI18n.language === 'en' ? 'Could not open the local journal: ' + (error.message || 'Storage unavailable.') :
      'Local storage could not be opened. Check browser storage and reload.');
    $('#active-banner').hidden = false;
    $('#active-banner').textContent = tr('Local storage could not be opened. Check browser storage and reload.');
  }
}
renderFishOptions();
initialize();
