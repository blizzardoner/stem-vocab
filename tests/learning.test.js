import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getLocalDateKey,
  getDailyPack,
  buildQuizQuestions,
  scoreQuiz,
  canCompleteSession,
  scheduleReview,
  getDueReviewWords,
  filterWords,
  computeStats,
  PACK_SIZE
} from '../src/domain/learning.js';

function makeMockWords(count = 40) {
  const chapters = [
    { id: 'math-algebra', subject: 'maths', year: 'Year 9' },
    { id: 'math-geometry-trig', subject: 'maths', year: 'Year 10' },
    { id: 'sci-biology', subject: 'science', year: 'Year 9' },
    { id: 'sci-physics', subject: 'science', year: 'Year 9–10' }
  ];
  return Array.from({ length: count }, (_, i) => {
    const ch = chapters[i % chapters.length];
    return {
      id: `w-${String(i + 1).padStart(2, '0')}`,
      word: `term${i + 1}`,
      ipa: `/tɜːm${i + 1}/`,
      pos: 'noun',
      subject: ch.subject,
      chapterId: ch.id,
      year: ch.year,
      zh: `术语${i + 1}`,
      enDef: `Definition for term ${i + 1} in ${ch.subject}.`,
      symbol: `S${i + 1}`,
      etymology: `root-${i + 1}`,
      sentence: `Students use term${i + 1} when solving classroom problems.`,
      sentenceZh: `学生在解题时使用术语${i + 1}。`,
      memoryHook: `Remember term${i + 1} by linking it to example ${i + 1}.`,
      cloze: `In this equation, ___ represents the key value.`,
      clozeHint: `Hint for ${i + 1}`
    };
  });
}

test('getLocalDateKey formats YYYY-MM-DD using local calendar date', () => {
  const d = new Date(2026, 11, 15, 9, 30, 0);
  assert.equal(getLocalDateKey(d), '2026-12-15');
});

test('getDailyPack is deterministic for the same local date and covers full library without repeats', () => {
  const words = makeMockWords(40); // 40 / 8 = 5 packs
  const d1 = getDailyPack(words, '2026-12-15');
  const d1Again = getDailyPack(words, '2026-12-15');
  assert.deepEqual(d1.words.map((w) => w.id), d1Again.words.map((w) => w.id));
  assert.equal(d1.words.length, PACK_SIZE);

  // 5 consecutive dates must visit all 40 words with zero repeats
  const seen = new Set();
  const packIndices = new Set();
  for (let offset = 0; offset < 5; offset++) {
    const date = new Date(Date.UTC(2026, 11, 15 + offset));
    const key = date.toISOString().slice(0, 10);
    const pack = getDailyPack(words, key);
    packIndices.add(pack.packIndex);
    for (const w of pack.words) seen.add(w.id);
  }
  assert.equal(packIndices.size, 5);
  assert.equal(seen.size, 40);
});

test('buildQuizQuestions creates deterministic mixed meaning and cloze questions with 4 unique options', () => {
  const words = makeMockWords(32);
  const pack = words.slice(0, 8);
  const q1 = buildQuizQuestions(pack, words, '2026-12-15');
  const q2 = buildQuizQuestions(pack, words, '2026-12-15');
  assert.deepEqual(q1, q2);
  assert.equal(q1.length, 8);
  const types = new Set(q1.map((q) => q.type));
  assert.ok(types.has('meaning'));
  assert.ok(types.has('cloze'));

  for (const q of q1) {
    assert.equal(q.options.length, 4);
    assert.equal(new Set(q.options.map((o) => o.id)).size, 4);
    assert.ok(q.correctIndex >= 0 && q.correctIndex < 4);
    assert.equal(q.options[q.correctIndex].id, q.wordId);
    assert.ok(q.explanation.length > 10);
  }
});

test('scoreQuiz computes accuracy, per-question correctness, and missed word IDs', () => {
  const words = makeMockWords(16);
  const questions = buildQuizQuestions(words.slice(0, 4), words, 'seed-1');
  const answers = {
    [questions[0].id]: questions[0].correctIndex,
    [questions[1].id]: (questions[1].correctIndex + 1) % 4,
    [questions[2].id]: questions[2].correctIndex,
    [questions[3].id]: questions[3].correctIndex
  };
  const result = scoreQuiz(questions, answers);
  assert.equal(result.total, 4);
  assert.equal(result.correct, 3);
  assert.equal(result.accuracy, 75);
  assert.deepEqual(result.missedWordIds, [questions[1].wordId]);
});

test('canCompleteSession enforces studying all cards and answering all quiz questions', () => {
  const packIds = ['w-01', 'w-02', 'w-03'];
  assert.equal(canCompleteSession({ packIds, studiedIds: ['w-01'], answeredCount: 3, totalQuestions: 3 }), false);
  assert.equal(canCompleteSession({ packIds, studiedIds: packIds, answeredCount: 2, totalQuestions: 3 }), false);
  assert.equal(canCompleteSession({ packIds, studiedIds: packIds, answeredCount: 3, totalQuestions: 3 }), true);
});

test('scheduleReview schedules difficult words sooner than remembered words and expands interval on success', () => {
  const today = '2026-12-15';
  const initial = { savedAt: today, intervalDays: 1, reps: 0, lapses: 0, nextDue: today };

  const again = scheduleReview(initial, 'again', today);
  assert.equal(again.intervalDays, 1);
  assert.equal(again.reps, 0);
  assert.equal(again.lapses, 1);
  assert.equal(again.nextDue, '2026-12-16');

  const remembered1 = scheduleReview(initial, 'remembered', today);
  assert.equal(remembered1.intervalDays, 3);
  assert.equal(remembered1.reps, 1);
  assert.equal(remembered1.nextDue, '2026-12-18');

  const remembered2 = scheduleReview(remembered1, 'remembered', '2026-12-18');
  assert.equal(remembered2.intervalDays, 7);
  assert.equal(remembered2.reps, 2);
  assert.equal(remembered2.nextDue, '2026-12-25');

  const hard = scheduleReview(remembered2, 'hard', '2026-12-25');
  assert.equal(hard.intervalDays, 2);
  assert.equal(hard.nextDue, '2026-12-27');
});

test('getDueReviewWords returns only learner-saved words whose nextDue <= today ordered oldest first', () => {
  const words = makeMockWords(6);
  const reviewQueue = {
    'w-01': { savedAt: '2026-12-10', intervalDays: 3, reps: 1, lapses: 0, nextDue: '2026-12-14' },
    'w-02': { savedAt: '2026-12-14', intervalDays: 7, reps: 2, lapses: 0, nextDue: '2026-12-21' },
    'w-03': { savedAt: '2026-12-12', intervalDays: 1, reps: 0, lapses: 1, nextDue: '2026-12-15' }
  };
  const due = getDueReviewWords(words, reviewQueue, '2026-12-15');
  assert.deepEqual(due.map((w) => w.id), ['w-01', 'w-03']);
});

test('filterWords combines subject, year, chapter, learning state, and search query', () => {
  const words = makeMockWords(12);
  const state = {
    masteredIds: ['w-01', 'w-03'],
    reviewQueue: { 'w-02': { nextDue: '2026-12-15' } }
  };
  assert.equal(filterWords(words, state, { subject: 'science' }).length, 6);
  assert.equal(filterWords(words, state, { status: 'mastered' }).length, 2);
  assert.equal(filterWords(words, state, { status: 'saved' }).length, 1);
  assert.equal(filterWords(words, state, { query: '术语3' }).map((w) => w.id).join(','), 'w-03');
  assert.equal(filterWords(words, state, { chapterId: 'math-geometry-trig', year: 'Year 10' }).length, 3);
});

test('computeStats accurately computes streak, mastered count, and chapter progress', () => {
  const words = makeMockWords(8);
  const chapters = [
    { id: 'math-algebra' },
    { id: 'math-geometry-trig' },
    { id: 'sci-biology' },
    { id: 'sci-physics' }
  ];
  const progress = {
    completedDates: ['2026-12-13', '2026-12-14', '2026-12-15'],
    masteredIds: ['w-01', 'w-05'],
    studiedIds: ['w-01', 'w-02', 'w-05'],
    reviewQueue: { 'w-02': { nextDue: '2026-12-15' } }
  };
  const stats = computeStats(words, chapters, progress, '2026-12-15');
  assert.equal(stats.streak, 3);
  assert.equal(stats.totalWords, 8);
  assert.equal(stats.masteredCount, 2);
  assert.equal(stats.savedCount, 1);
  assert.equal(stats.dueCount, 1);
  assert.equal(stats.byChapter['math-algebra'].mastered, 2);
  assert.equal(stats.byChapter['math-algebra'].total, 2);
});
