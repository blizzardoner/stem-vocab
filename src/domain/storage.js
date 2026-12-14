export const STORAGE_KEY = 'northstar-stem-vocab-v1';
export const SCHEMA_VERSION = 1;

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function createEmptyState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    studiedIds: [],
    masteredIds: [],
    completedDates: [],
    reviewQueue: {},
    sessions: {}
  };
}

function uniqueStrings(arr, validator) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  const seen = new Set();
  for (const item of arr) {
    if (typeof item !== 'string' || !item.trim()) continue;
    if (validator && !validator(item)) continue;
    if (seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

function sanitizeReviewQueue(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [wordId, rec] of Object.entries(raw)) {
    if (!rec || typeof rec !== 'object' || Array.isArray(rec)) continue;
    if (typeof rec.nextDue !== 'string' || !DATE_KEY_RE.test(rec.nextDue)) continue;
    out[wordId] = {
      savedAt: typeof rec.savedAt === 'string' && DATE_KEY_RE.test(rec.savedAt) ? rec.savedAt : rec.nextDue,
      intervalDays: Number.isFinite(rec.intervalDays) && rec.intervalDays >= 1 ? Math.floor(rec.intervalDays) : 1,
      reps: Number.isFinite(rec.reps) && rec.reps >= 0 ? Math.floor(rec.reps) : 0,
      lapses: Number.isFinite(rec.lapses) && rec.lapses >= 0 ? Math.floor(rec.lapses) : 0,
      lastReviewed: typeof rec.lastReviewed === 'string' && DATE_KEY_RE.test(rec.lastReviewed) ? rec.lastReviewed : undefined,
      nextDue: rec.nextDue
    };
  }
  return out;
}

function sanitizeSessions(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [sessionKey, s] of Object.entries(raw)) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) continue;
    const quizAnswers = {};
    if (s.quizAnswers && typeof s.quizAnswers === 'object' && !Array.isArray(s.quizAnswers)) {
      for (const [qId, idx] of Object.entries(s.quizAnswers)) {
        if (typeof idx === 'number' && Number.isInteger(idx) && idx >= 0 && idx < 4) {
          quizAnswers[qId] = idx;
        }
      }
    }
    out[sessionKey] = {
      studiedIds: uniqueStrings(s.studiedIds),
      quizAnswers,
      completed: Boolean(s.completed),
      cardIndex: Number.isInteger(s.cardIndex) && s.cardIndex >= 0 ? s.cardIndex : 0
    };
  }
  return out;
}

export function loadState(storage = globalThis.localStorage) {
  if (!storage) return createEmptyState();
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyState();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || parsed.schemaVersion !== SCHEMA_VERSION) {
      return createEmptyState();
    }
    return {
      schemaVersion: SCHEMA_VERSION,
      studiedIds: uniqueStrings(parsed.studiedIds),
      masteredIds: uniqueStrings(parsed.masteredIds),
      completedDates: uniqueStrings(parsed.completedDates, (d) => DATE_KEY_RE.test(d)).sort(),
      reviewQueue: sanitizeReviewQueue(parsed.reviewQueue),
      sessions: sanitizeSessions(parsed.sessions)
    };
  } catch {
    return createEmptyState();
  }
}

export function saveState(state, storage = globalThis.localStorage) {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ ...state, schemaVersion: SCHEMA_VERSION }));
  } catch {
    // Ignore quota / privacy-mode errors gracefully
  }
}

export function resetState(storage = globalThis.localStorage) {
  if (!storage) return createEmptyState();
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
  return createEmptyState();
}
