import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STORAGE_KEY,
  SCHEMA_VERSION,
  createEmptyState,
  loadState,
  saveState,
  resetState
} from '../src/domain/storage.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

test('loadState falls back cleanly when storage is empty or malformed', () => {
  const store = createMemoryStorage();
  assert.equal(loadState(store).schemaVersion, SCHEMA_VERSION);

  store.setItem(STORAGE_KEY, '{not valid json');
  const recovered = loadState(store);
  assert.equal(recovered.schemaVersion, SCHEMA_VERSION);
  assert.deepEqual(recovered.masteredIds, []);
  assert.deepEqual(recovered.reviewQueue, {});
});

test('loadState ignores incompatible schema versions and sanitizes invalid shapes', () => {
  const store = createMemoryStorage();
  store.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 999, masteredIds: ['x'] }));
  assert.deepEqual(loadState(store).masteredIds, []);

  store.setItem(
    STORAGE_KEY,
    JSON.stringify({
      schemaVersion: SCHEMA_VERSION,
      masteredIds: ['w-01', 42, 'w-01'],
      studiedIds: ['w-01', 'w-02'],
      completedDates: ['2026-12-15', 'bad-date'],
      reviewQueue: {
        'w-02': { savedAt: '2026-12-15', intervalDays: 3, reps: 1, lapses: 0, nextDue: '2026-12-18' },
        broken: 'nope'
      },
      sessions: {
        '2026-12-15': { studiedIds: ['w-01'], quizAnswers: { q1: 2 }, completed: false }
      }
    })
  );
  const loaded = loadState(store);
  assert.deepEqual(loaded.masteredIds, ['w-01']);
  assert.deepEqual(loaded.completedDates, ['2026-12-15']);
  assert.deepEqual(Object.keys(loaded.reviewQueue), ['w-02']);
  assert.deepEqual(loaded.sessions['2026-12-15'].studiedIds, ['w-01']);
});

test('saveState and resetState round-trip cleanly', () => {
  const store = createMemoryStorage();
  const s = createEmptyState();
  s.masteredIds.push('math-alg-01');
  s.completedDates.push('2026-12-15');
  saveState(s, store);

  const loaded = loadState(store);
  assert.deepEqual(loaded.masteredIds, ['math-alg-01']);
  assert.deepEqual(loaded.completedDates, ['2026-12-15']);

  resetState(store);
  assert.deepEqual(loadState(store).masteredIds, []);
});
