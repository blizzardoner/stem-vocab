import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAPTERS } from '../src/data/chapters.js';
import { ALL_WORDS, WORDS_BY_CHAPTER, getWordById } from '../src/data/index.js';

const EXPECTED_CHAPTER_COUNT = 12;
const EXPECTED_WORDS_PER_CHAPTER = 40;
const EXPECTED_TOTAL_WORDS = EXPECTED_CHAPTER_COUNT * EXPECTED_WORDS_PER_CHAPTER;

test('merged vocabulary library contains exactly 12 chapters and 480 words', () => {
  assert.equal(CHAPTERS.length, EXPECTED_CHAPTER_COUNT);
  assert.equal(ALL_WORDS.length, EXPECTED_TOTAL_WORDS);

  for (const chapter of CHAPTERS) {
    const list = WORDS_BY_CHAPTER[chapter.id] || [];
    assert.equal(
      list.length,
      EXPECTED_WORDS_PER_CHAPTER,
      `Chapter ${chapter.id} expected ${EXPECTED_WORDS_PER_CHAPTER} words, got ${list.length}`
    );
  }
});

test('original 160 word IDs are preserved to protect existing learner progress', () => {
  const legacyPrefixes = [
    'math-alg',
    'math-lin',
    'math-geo',
    'math-num',
    'math-stat',
    'sci-bio',
    'sci-chem',
    'sci-phys',
    'sci-es',
    'sci-inq'
  ];
  for (const prefix of legacyPrefixes) {
    for (let i = 1; i <= 16; i++) {
      const id = `${prefix}-${String(i).padStart(2, '0')}`;
      assert.ok(getWordById(id), `Legacy word ID missing: ${id}`);
    }
  }
});

test('every vocabulary entry has unique id/word and complete pedagogical fields', () => {
  const seenIds = new Set();
  const seenWords = new Set();
  const validChapters = new Set(CHAPTERS.map((c) => c.id));
  const validSubjects = new Set(['maths', 'science', 'skills']);
  const validYears = new Set(['Year 9', 'Year 10', 'Year 9–10']);

  for (const entry of ALL_WORDS) {
    assert.ok(entry.id && typeof entry.id === 'string', 'Missing id');
    assert.ok(!seenIds.has(entry.id), `Duplicate id: ${entry.id}`);
    seenIds.add(entry.id);

    const normWord = entry.word.trim().toLowerCase();
    assert.ok(!seenWords.has(normWord), `Duplicate word: ${entry.word}`);
    seenWords.add(normWord);

    assert.ok(validChapters.has(entry.chapterId), `Invalid chapterId for ${entry.id}: ${entry.chapterId}`);
    assert.ok(validSubjects.has(entry.subject), `Invalid subject for ${entry.id}`);
    assert.ok(validYears.has(entry.year), `Invalid year for ${entry.id}: ${entry.year}`);

    for (const field of ['word', 'ipa', 'pos', 'zh', 'enDef', 'etymology', 'sentence', 'sentenceZh', 'memoryHook', 'cloze', 'clozeHint']) {
      assert.ok(
        typeof entry[field] === 'string' && entry[field].trim().length >= 1,
        `Missing or empty ${field} on ${entry.id}`
      );
    }

    // Cloze must contain literal ___ exactly once
    const blankMatches = entry.cloze.match(/___/g) || [];
    assert.equal(blankMatches.length, 1, `Cloze on ${entry.id} must have exactly one ___`);

    // getWordById lookup consistency
    assert.equal(getWordById(entry.id), entry);
  }
});
