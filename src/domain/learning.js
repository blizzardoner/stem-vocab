export const PACK_SIZE = 8;

const REMEMBERED_INTERVALS = [3, 7, 14, 30];

export function getLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function dateKeyToDayNumber(dateKey) {
  const [y, m, d] = String(dateKey).split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function addDaysToDateKey(dateKey, days) {
  const dayNum = dateKeyToDayNumber(dateKey) + days;
  return new Date(dayNum * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Deterministic no-repeat daily rotation.
 * Cycles through every pack of PACK_SIZE words across consecutive local calendar dates
 * before repeating any word.
 */
export function getDailyPack(allWords, dateKey = getLocalDateKey(), packSize = PACK_SIZE) {
  if (!Array.isArray(allWords) || allWords.length === 0) {
    return { dateKey, packIndex: 0, totalPacks: 0, words: [] };
  }
  const totalPacks = Math.max(1, Math.ceil(allWords.length / packSize));
  const dayNum = dateKeyToDayNumber(dateKey);
  const packIndex = ((dayNum % totalPacks) + totalPacks) % totalPacks;
  const start = packIndex * packSize;
  let words = allWords.slice(start, start + packSize);
  if (words.length < packSize && allWords.length >= packSize) {
    words = [...words, ...allWords.slice(0, packSize - words.length)];
  }
  return { dateKey, packIndex, totalPacks, words };
}

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededShuffle(items, seedStr) {
  const arr = [...items];
  let s = hashSeed(seedStr) || 1;
  for (let i = arr.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Builds deterministic mixed quiz questions (alternating meaning-to-word and cloze-in-context)
 * with distractors drawn preferentially from the same subject so choices stay plausible.
 */
export function buildQuizQuestions(packWords, allWords, seed = 'default') {
  return packWords.map((word, idx) => {
    const type = idx % 2 === 0 ? 'cloze' : 'meaning';
    const sameSubject = allWords.filter((w) => w.id !== word.id && w.subject === word.subject);
    const fallbackPool = allWords.filter((w) => w.id !== word.id);
    const pool = sameSubject.length >= 3 ? sameSubject : fallbackPool;
    const distractors = seededShuffle(pool, `${seed}:${word.id}:dist`).slice(0, 3);
    const options = seededShuffle([word, ...distractors], `${seed}:${word.id}:opt`).map((o) => ({
      id: o.id,
      word: o.word,
      zh: o.zh,
      ipa: o.ipa
    }));
    const correctIndex = options.findIndex((o) => o.id === word.id);
    const prompt =
      type === 'cloze'
        ? word.cloze
        : `${word.zh} — ${word.enDef}`;
    const hint = type === 'cloze' ? word.clozeHint : `${word.pos} · ${word.year}`;
    const explanation =
      type === 'cloze'
        ? `${word.word}（${word.zh}）：${word.enDef} 例句：${word.sentence}`
        : `${word.word}（${word.zh}）— ${word.memoryHook}`;

    return {
      id: `q-${word.id}-${type}`,
      wordId: word.id,
      word: word.word,
      type,
      prompt,
      hint,
      options,
      correctIndex,
      explanation
    };
  });
}

export function scoreQuiz(questions, answers = {}) {
  let correct = 0;
  const missedWordIds = [];
  const breakdown = questions.map((q) => {
    const chosen = answers[q.id];
    const isAnswered = typeof chosen === 'number';
    const isCorrect = isAnswered && chosen === q.correctIndex;
    if (isCorrect) correct += 1;
    else if (isAnswered) missedWordIds.push(q.wordId);
    return { questionId: q.id, wordId: q.wordId, chosen, correctIndex: q.correctIndex, isCorrect, isAnswered };
  });
  const total = questions.length;
  const accuracy = total === 0 ? 0 : Math.round((correct / total) * 100);
  return { total, correct, accuracy, missedWordIds, breakdown };
}

export function canCompleteSession({ packIds, studiedIds, answeredCount, totalQuestions }) {
  if (!Array.isArray(packIds) || packIds.length === 0) return false;
  if (totalQuestions <= 0 || answeredCount < totalQuestions) return false;
  const studiedSet = new Set(studiedIds || []);
  return packIds.every((id) => studiedSet.has(id));
}

export function createReviewRecord(todayKey = getLocalDateKey()) {
  return {
    savedAt: todayKey,
    intervalDays: 1,
    reps: 0,
    lapses: 0,
    nextDue: todayKey
  };
}

/**
 * Transparent spaced-repetition interval policy:
 * - again: +1 day, resets reps, increments lapses
 * - hard: +2 days, keeps reps >= 1
 * - remembered: steps through 3 -> 7 -> 14 -> 30 days
 */
export function scheduleReview(record, rating, todayKey = getLocalDateKey()) {
  const base = record || createReviewRecord(todayKey);
  if (rating === 'again') {
    return {
      ...base,
      intervalDays: 1,
      reps: 0,
      lapses: (base.lapses || 0) + 1,
      lastReviewed: todayKey,
      nextDue: addDaysToDateKey(todayKey, 1)
    };
  }
  if (rating === 'hard') {
    return {
      ...base,
      intervalDays: 2,
      reps: Math.max(1, base.reps || 0),
      lastReviewed: todayKey,
      nextDue: addDaysToDateKey(todayKey, 2)
    };
  }
  const nextReps = (base.reps || 0) + 1;
  const intervalDays = REMEMBERED_INTERVALS[Math.min(nextReps - 1, REMEMBERED_INTERVALS.length - 1)];
  return {
    ...base,
    intervalDays,
    reps: nextReps,
    lastReviewed: todayKey,
    nextDue: addDaysToDateKey(todayKey, intervalDays)
  };
}

export function getDueReviewWords(allWords, reviewQueue = {}, todayKey = getLocalDateKey()) {
  const byId = new Map(allWords.map((w) => [w.id, w]));
  return Object.entries(reviewQueue)
    .filter(([, rec]) => rec && typeof rec.nextDue === 'string' && rec.nextDue <= todayKey)
    .sort((a, b) => a[1].nextDue.localeCompare(b[1].nextDue) || a[0].localeCompare(b[0]))
    .map(([id, rec]) => {
      const word = byId.get(id);
      return word ? { ...word, review: rec } : null;
    })
    .filter(Boolean);
}

export function filterWords(allWords, state = {}, filters = {}) {
  const {
    subject = 'all',
    chapterId = 'all',
    year = 'all',
    status = 'all',
    query = ''
  } = filters;
  const mastered = new Set(state.masteredIds || []);
  const studied = new Set(state.studiedIds || []);
  const saved = state.reviewQueue || {};
  const q = query.trim().toLowerCase();

  const matched = allWords.filter((w) => {
    if (subject !== 'all' && w.subject !== subject) return false;
    if (chapterId !== 'all' && w.chapterId !== chapterId) return false;
    if (year !== 'all' && w.year !== year && w.year !== 'Year 9–10') return false;
    if (status === 'mastered' && !mastered.has(w.id)) return false;
    if (status === 'saved' && !saved[w.id]) return false;
    if (status === 'unstudied' && (studied.has(w.id) || mastered.has(w.id))) return false;
    if (q) {
      const hay = `${w.word} ${w.zh} ${w.enDef} ${w.symbol || ''} ${w.sentence} ${w.etymology}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (!q) return matched;
  return matched.sort((a, b) => {
    const score = (w) => {
      const wl = w.word.toLowerCase();
      if (wl === q || w.zh === q) return 0;
      if (wl.startsWith(q) || w.zh.startsWith(q)) return 1;
      if (wl.includes(q) || w.zh.includes(q)) return 2;
      return 3;
    };
    return score(a) - score(b);
  });
}

export function computeStreak(completedDates = [], todayKey = getLocalDateKey()) {
  const set = new Set(completedDates);
  if (set.size === 0) return 0;
  let cursor = set.has(todayKey) ? todayKey : addDaysToDateKey(todayKey, -1);
  let streak = 0;
  while (set.has(cursor)) {
    streak += 1;
    cursor = addDaysToDateKey(cursor, -1);
  }
  return streak;
}

export function computeStats(allWords, chapters, state = {}, todayKey = getLocalDateKey()) {
  const mastered = new Set(state.masteredIds || []);
  const studied = new Set(state.studiedIds || []);
  const reviewQueue = state.reviewQueue || {};
  const due = getDueReviewWords(allWords, reviewQueue, todayKey);

  const byChapter = {};
  for (const ch of chapters) {
    byChapter[ch.id] = { total: 0, studied: 0, mastered: 0, saved: 0 };
  }
  for (const w of allWords) {
    const bucket = byChapter[w.chapterId];
    if (!bucket) continue;
    bucket.total += 1;
    if (studied.has(w.id) || mastered.has(w.id)) bucket.studied += 1;
    if (mastered.has(w.id)) bucket.mastered += 1;
    if (reviewQueue[w.id]) bucket.saved += 1;
  }

  return {
    totalWords: allWords.length,
    studiedCount: new Set([...studied, ...mastered]).size,
    masteredCount: mastered.size,
    savedCount: Object.keys(reviewQueue).length,
    dueCount: due.length,
    completedSessions: (state.completedDates || []).length,
    streak: computeStreak(state.completedDates || [], todayKey),
    byChapter
  };
}
