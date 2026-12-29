// Separate photos from journal records for transfer or file storage.
const JournalPackage = (() => {
  const store = typeof module !== 'undefined' ? require('./store.js') : JournalStore;
  function pack(journal) {
    const records = store.validate(journal), photos = [];
    for (const session of records.sessions) for (const item of session.catches) {
      item.photos = item.photos.map(dataUrl => {
        const id = 'photo-' + photos.length;
        photos.push({ id, dataUrl });
        return id;
      });
    }
    return { format: 1, records, photos };
  }
  function unpack(bundle) {
    if (!bundle || bundle.format !== 1 || !bundle.records || !Array.isArray(bundle.photos))
      throw new Error('Unsupported journal package.');
    const photos = new Map();
    for (const photo of bundle.photos) {
      if (!photo || typeof photo.id !== 'string' || photos.has(photo.id) || !store.photoValid(photo.dataUrl))
        throw new Error('Invalid photo in journal package.');
      photos.set(photo.id, photo.dataUrl);
    }
    const records = JSON.parse(JSON.stringify(bundle.records));
    if (!Array.isArray(records.sessions)) throw new Error('Invalid journal records.');
    for (const session of records.sessions) {
      if (!Array.isArray(session?.catches)) throw new Error('Invalid journal catches.');
      for (const item of session.catches) {
        if (!Array.isArray(item?.photos)) throw new Error('Invalid photo references.');
        item.photos = item.photos.map(id => {
          if (!photos.has(id)) throw new Error('Missing photo in journal package.');
          return photos.get(id);
        });
      }
    }
    return store.validate(records);
  }
  return { pack, unpack };
})();
if (typeof module !== 'undefined') module.exports = JournalPackage;
