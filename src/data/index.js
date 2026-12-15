import { CHAPTERS } from './chapters.js';
import { MATH_ALGEBRA_WORDS } from './math-algebra.js';
import { MATH_ALGEBRA_EXT_WORDS } from './math-algebra-ext.js';
import { MATH_LINEAR_FUNCTIONS_WORDS } from './math-linear-functions.js';
import { MATH_LINEAR_FUNCTIONS_EXT_WORDS } from './math-linear-functions-ext.js';
import { MATH_GEOMETRY_TRIG_WORDS } from './math-geometry-trig.js';
import { MATH_GEOMETRY_TRIG_EXT_WORDS } from './math-geometry-trig-ext.js';
import { MATH_NUMBER_FINANCE_WORDS } from './math-number-finance.js';
import { MATH_NUMBER_FINANCE_EXT_WORDS } from './math-number-finance-ext.js';
import { MATH_STATS_PROB_WORDS } from './math-stats-prob.js';
import { MATH_STATS_PROB_EXT_WORDS } from './math-stats-prob-ext.js';
import { SCI_BIOLOGY_WORDS } from './sci-biology.js';
import { SCI_BIOLOGY_EXT_WORDS } from './sci-biology-ext.js';
import { SCI_CHEMISTRY_WORDS } from './sci-chemistry.js';
import { SCI_CHEMISTRY_EXT_WORDS } from './sci-chemistry-ext.js';
import { SCI_PHYSICS_WORDS } from './sci-physics.js';
import { SCI_PHYSICS_EXT_WORDS } from './sci-physics-ext.js';
import { SCI_EARTH_SPACE_WORDS } from './sci-earth-space.js';
import { SCI_EARTH_SPACE_EXT_WORDS } from './sci-earth-space-ext.js';
import { SCI_INQUIRY_WORDS } from './sci-inquiry.js';
import { SCI_INQUIRY_EXT_WORDS } from './sci-inquiry-ext.js';
import { STEM_EXAM_VERBS_A_WORDS } from './stem-exam-verbs-a.js';
import { STEM_EXAM_VERBS_B_WORDS } from './stem-exam-verbs-b.js';
import { STEM_LAB_UNITS_A_WORDS } from './stem-lab-units-a.js';
import { STEM_LAB_UNITS_B_WORDS } from './stem-lab-units-b.js';

export const ALL_WORDS = [
  ...MATH_ALGEBRA_WORDS,
  ...MATH_ALGEBRA_EXT_WORDS,
  ...MATH_LINEAR_FUNCTIONS_WORDS,
  ...MATH_LINEAR_FUNCTIONS_EXT_WORDS,
  ...MATH_GEOMETRY_TRIG_WORDS,
  ...MATH_GEOMETRY_TRIG_EXT_WORDS,
  ...MATH_NUMBER_FINANCE_WORDS,
  ...MATH_NUMBER_FINANCE_EXT_WORDS,
  ...MATH_STATS_PROB_WORDS,
  ...MATH_STATS_PROB_EXT_WORDS,
  ...SCI_BIOLOGY_WORDS,
  ...SCI_BIOLOGY_EXT_WORDS,
  ...SCI_CHEMISTRY_WORDS,
  ...SCI_CHEMISTRY_EXT_WORDS,
  ...SCI_PHYSICS_WORDS,
  ...SCI_PHYSICS_EXT_WORDS,
  ...SCI_EARTH_SPACE_WORDS,
  ...SCI_EARTH_SPACE_EXT_WORDS,
  ...SCI_INQUIRY_WORDS,
  ...SCI_INQUIRY_EXT_WORDS,
  ...STEM_EXAM_VERBS_A_WORDS,
  ...STEM_EXAM_VERBS_B_WORDS,
  ...STEM_LAB_UNITS_A_WORDS,
  ...STEM_LAB_UNITS_B_WORDS
];

export const WORDS_BY_CHAPTER = Object.fromEntries(
  CHAPTERS.map((ch) => [ch.id, ALL_WORDS.filter((w) => w.chapterId === ch.id)])
);

const WORD_MAP = new Map(ALL_WORDS.map((w) => [w.id, w]));

export function getWordById(id) {
  return WORD_MAP.get(id) || null;
}
