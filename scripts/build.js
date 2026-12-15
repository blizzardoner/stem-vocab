import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');

const COPY_FILES = [
  'index.html',
  'manifest.webmanifest',
  'sw.js',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'src/styles.css',
  'src/app.js',
  'src/speech.js',
  'src/domain/learning.js',
  'src/domain/storage.js',
  'src/data/chapters.js',
  'src/data/index.js',
  'src/data/math-algebra.js',
  'src/data/math-algebra-ext.js',
  'src/data/math-linear-functions.js',
  'src/data/math-linear-functions-ext.js',
  'src/data/math-geometry-trig.js',
  'src/data/math-geometry-trig-ext.js',
  'src/data/math-number-finance.js',
  'src/data/math-number-finance-ext.js',
  'src/data/math-stats-prob.js',
  'src/data/math-stats-prob-ext.js',
  'src/data/sci-biology.js',
  'src/data/sci-biology-ext.js',
  'src/data/sci-chemistry.js',
  'src/data/sci-chemistry-ext.js',
  'src/data/sci-physics.js',
  'src/data/sci-physics-ext.js',
  'src/data/sci-earth-space.js',
  'src/data/sci-earth-space-ext.js',
  'src/data/sci-inquiry.js',
  'src/data/sci-inquiry-ext.js',
  'src/data/stem-exam-verbs-a.js',
  'src/data/stem-exam-verbs-b.js',
  'src/data/stem-lab-units-a.js',
  'src/data/stem-lab-units-b.js'
];

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

for (const rel of COPY_FILES) {
  const srcPath = path.join(root, rel);
  if (!fs.existsSync(srcPath)) {
    throw new Error(`Missing build input: ${rel}`);
  }
  const destPath = path.join(dist, rel);
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.copyFileSync(srcPath, destPath);
}

// Prevent Jekyll processing on GitHub Pages
fs.writeFileSync(path.join(dist, '.nojekyll'), '');

// Verify sw.js precache list matches every built app asset (excluding sw.js itself)
const swSource = fs.readFileSync(path.join(dist, 'sw.js'), 'utf8');
for (const rel of COPY_FILES) {
  if (rel === 'sw.js') continue;
  if (!swSource.includes(`./${rel}`)) {
    throw new Error(`sw.js PRECACHE_ASSETS is missing ./${rel}`);
  }
}

console.log(`Built ${COPY_FILES.length} files into dist/`);
