// Web Mercator coordinates, with 256-pixel map tiles.
const MAP_TILE = 256;
const MAP_LAT_LIMIT = 85.05112878;
function mapProject(point, zoom) {
  const size = MAP_TILE * 2 ** zoom;
  const lat = Math.max(-MAP_LAT_LIMIT, Math.min(MAP_LAT_LIMIT, point.lat));
  const sin = Math.sin(lat * Math.PI / 180);
  return {
    x: (point.lng + 180) / 360 * size,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size
  };
}
function mapUnproject(x, y, zoom) {
  const size = MAP_TILE * 2 ** zoom;
  const wrappedX = ((x % size) + size) % size;
  const clampedY = Math.max(0, Math.min(size, y));
  return {
    lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * clampedY / size))) * 180 / Math.PI,
    lng: wrappedX / size * 360 - 180
  };
}
function createLocationMap() {
  const get = id => document.getElementById(id);
  const dialog = get('map-dialog'), map = get('map'), tiles = get('map-tiles');
  const pin = get('map-pin'), status = get('map-status');
  let center = { lat: 25, lng: 0 }, selected = null, zoom = 2, editable = false;
  let drag = null, generation = 0, onSave = null;
  const images = new Map();
  function render() {
    if (!dialog.open) return;
    const width = map.clientWidth, height = map.clientHeight;
    const middle = mapProject(center, zoom);
    const left = middle.x - width / 2, top = middle.y - height / 2;
    const count = 2 ** zoom, used = new Set();
    for (let x = Math.floor(left / MAP_TILE); x <= Math.floor((left + width) / MAP_TILE); x++) {
      for (let y = Math.floor(top / MAP_TILE); y <= Math.floor((top + height) / MAP_TILE); y++) {
        if (y < 0 || y >= count) continue;
        const key = zoom + '/' + x + '/' + y;
        used.add(key);
        let image = images.get(key);
        if (!image) {
          image = document.createElement('img');
          image.alt = '';
          image.draggable = false;
          image.addEventListener('error', () => {
            if (dialog.open) status.textContent = FishI18n.t('Map tiles unavailable. Check your internet connection.');
          });
          const wrappedX = ((x % count) + count) % count;
          image.src = 'https://tile.openstreetmap.org/' + zoom + '/' + wrappedX + '/' + y + '.png';
          tiles.append(image);
          images.set(key, image);
        }
        image.style.left = (x * MAP_TILE - left) + 'px';
        image.style.top = (y * MAP_TILE - top) + 'px';
      }
    }
    for (const [key, image] of images) if (!used.has(key)) { image.remove(); images.delete(key); }
    pin.hidden = !selected;
    if (selected) {
      const point = mapProject(selected, zoom), size = MAP_TILE * count;
      let dx = point.x - middle.x;
      dx -= Math.round(dx / size) * size;
      pin.style.left = (width / 2 + dx) + 'px';
      pin.style.top = (point.y - top) + 'px';
    }
    get('save-spot').disabled = !selected;
  }
  function describe() {
    status.textContent = selected
      ? FishI18n.format('Pin: {lat}, {lng}', { lat: selected.lat.toFixed(5), lng: selected.lng.toFixed(5) })
      : FishI18n.t('Choose a point on the map or use GPS.');
  }
  function changeZoom(delta) {
    zoom = Math.max(2, Math.min(19, zoom + delta));
    render();
  }
  map.addEventListener('pointerdown', event => {
    if (event.target.closest('button, a') || event.button !== 0 || drag) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, center: mapProject(center, zoom), moved: false };
    map.setPointerCapture(event.pointerId);
  });
  map.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (Math.hypot(dx, dy) > 5) drag.moved = true;
    if (drag.moved) {
      center = mapUnproject(drag.center.x - dx, drag.center.y - dy, zoom);
      render();
    }
  });
  map.addEventListener('pointerup', event => {
    if (!drag || drag.id !== event.pointerId) return;
    if (!drag.moved && editable) {
      const bounds = map.getBoundingClientRect(), middle = mapProject(center, zoom);
      selected = mapUnproject(middle.x + event.clientX - bounds.left - bounds.width / 2,
        middle.y + event.clientY - bounds.top - bounds.height / 2, zoom);
      describe();
      render();
    }
    drag = null;
  });
  map.addEventListener('pointercancel', () => { drag = null; });
  get('zoom-in').addEventListener('click', () => changeZoom(1));
  get('zoom-out').addEventListener('click', () => changeZoom(-1));
  get('gps').addEventListener('click', () => {
    if (!editable) return;
    if (!navigator.geolocation) { status.textContent = FishI18n.t('GPS is unavailable in this browser.'); return; }
    const current = generation;
    status.textContent = FishI18n.t('Waiting for location permission and GPS…');
    navigator.geolocation.getCurrentPosition(position => {
      if (!dialog.open || current !== generation) return;
      selected = { lat: position.coords.latitude, lng: position.coords.longitude };
      center = { ...selected }; zoom = 15;
      describe(); render();
    }, () => {
      if (dialog.open && current === generation)
        status.textContent = FishI18n.t('Could not get GPS. Check location permission and use HTTPS, or tap the map.');
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  });
  get('close-map').addEventListener('click', () => dialog.close());
  get('save-spot').addEventListener('click', () => {
    if (editable && selected && onSave) onSave({ ...selected });
    dialog.close();
  });
  dialog.addEventListener('close', () => {
    generation++; drag = null; onSave = null;
    for (const image of images.values()) image.remove();
    images.clear();
  });
  window.addEventListener('resize', render);
  return {
    open(point, canEdit, saveCallback) {
      generation++;
      editable = canEdit; selected = point ? { ...point } : null; onSave = saveCallback;
      center = selected ? { ...selected } : { lat: 25, lng: 0 };
      zoom = selected ? 15 : 2;
      get('gps').hidden = get('save-spot').hidden = !editable;
      dialog.showModal();
      describe(); render();
    }
  };
}
if (typeof module !== 'undefined') module.exports = { mapProject, mapUnproject };
