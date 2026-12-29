const assert = require('node:assert/strict');
const store = require('./store.js');
const { pack, unpack } = require('./journal-package.js');
const session = store.newSession();
session.catches.push({ id: store.uid(), species: 'Pike', weight: 2, length: 60,
  photos: ['data:image/png;base64,YQ=='] });
const journal = { ...store.empty(), activeId: session.id, sessions: [session] };
const bundle = pack(journal);
assert.equal(bundle.photos.length, 1);
assert.equal(bundle.records.sessions[0].catches[0].photos[0], 'photo-0');
assert.deepEqual(unpack(bundle), store.validate(journal));
assert.ok(journal.sessions[0].catches[0].photos[0].startsWith('data:image/'));
assert.throws(() => unpack({ ...bundle, photos: [] }));
assert.throws(() => unpack({ ...bundle, photos: [...bundle.photos, ...bundle.photos] }));
console.log('Journal package checks passed.');
