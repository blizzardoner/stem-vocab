import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const BASE_URL = (process.env.BASE_URL || 'http://127.0.0.1:4189').replace(/\/+$/, '');
const TAKE_SHOTS = process.env.SKIP_SHOTS !== '1';

const browser = await chromium.launch({ channel: 'msedge', headless: true });

try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2
  });
  const page = await context.newPage();
  const pageErrors = [];
  const failedRequests = [];

  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('response', (res) => {
    if (res.status() >= 400 && res.url().startsWith(BASE_URL)) {
      failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });

  // 1. Load app on iPhone viewport
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
  const title = await page.title();
  assert.match(title, /NorthStar STEM/);

  // Verify PWA resources return HTTP 200
  for (const asset of [
    'manifest.webmanifest',
    'sw.js',
    'icons/icon-192.png',
    'icons/icon-512.png',
    'icons/apple-touch-icon.png'
  ]) {
    const resp = await page.request.get(`${BASE_URL}/${asset}`);
    assert.equal(resp.status(), 200, `Asset failed: ${asset}`);
  }
  const manifest = await (await page.request.get(`${BASE_URL}/manifest.webmanifest`)).json();
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.icons.length, 2);
  console.log('PASS PWA manifest, sw.js, and icons');

  // 2. Check no horizontal overflow and touch target sizes >= 44px on mobile
  const checkMobileGeometry = async (label) => {
    const metrics = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll('button:not([disabled])')]
        .map((b) => {
          const r = b.getBoundingClientRect();
          return {
            text: (b.getAttribute('aria-label') || b.textContent || '').trim().slice(0, 32),
            w: Math.round(r.width),
            h: Math.round(r.height)
          };
        })
        .filter((b) => b.w > 0 && b.h > 0 && (b.w < 44 || b.h < 44));
      return {
        innerWidth: window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        tinyButtons: buttons
      };
    });
    assert.equal(metrics.innerWidth, 390, `${label}: innerWidth zoomed to ${metrics.innerWidth}`);
    assert.ok(metrics.scrollWidth <= metrics.innerWidth, `${label}: horizontal overflow ${metrics.scrollWidth} > ${metrics.innerWidth}`);
    assert.deepEqual(metrics.tinyButtons, [], `${label}: buttons smaller than 44x44`);
  };

  await checkMobileGeometry('today-cards');
  if (TAKE_SHOTS) await page.screenshot({ path: 'qa-mobile-today.png' });

  // 3. Test completion gate is blocked initially
  await page.locator('.stepper-bar [data-action="today-step"][data-step="summary"]').click();
  const completeBtn = page.locator('[data-action="complete-session"]');
  assert.equal(await completeBtn.isDisabled(), true, 'Completion button must be disabled before studying & quizzing');
  console.log('PASS completion gate blocked initially');

  // 4. Return to cards, save first word to Review Queue, step through all 8 cards
  await page.locator('.stepper-bar [data-action="today-step"][data-step="cards"]').click();
  await page.locator('[data-action="toggle-save"]').click();
  assert.match(await page.locator('[data-action="toggle-save"]').textContent(), /已收藏复习/);

  for (let i = 0; i < 7; i++) {
    await page.locator('[data-action="card-next"]').click();
  }
  await page.locator('[data-action="go-quiz"]').click();

  // 5. Answer all 8 quiz questions
  await checkMobileGeometry('today-quiz');
  if (TAKE_SHOTS) await page.screenshot({ path: 'qa-mobile-quiz.png' });

  const qCards = page.locator('.quiz-card');
  const qCount = await qCards.count();
  assert.equal(qCount, 8, `Expected 8 quiz questions, got ${qCount}`);
  for (let i = 0; i < qCount; i++) {
    await qCards.nth(i).locator('[data-action="answer-quiz"]').first().click();
    await qCards.nth(i).locator('.quiz-feedback').waitFor();
  }
  await page.locator('.stepper-bar [data-action="today-step"][data-step="summary"]').click();
  assert.equal(await completeBtn.isEnabled(), true, 'Completion button should unlock after cards + quiz');
  await completeBtn.click();
  assert.match(await completeBtn.textContent(), /已完成本组打卡/);
  console.log('PASS full daily flow (8 cards + 8 quiz + completion gate)');

  // 6. Test Library tab: 480 words, Exam & Lab filter, Year filter, chapter micro-pack, search keeps focus, open detail modal
  await page.locator('.bottom-nav [data-action="nav"][data-tab="library"]').click();
  await checkMobileGeometry('library');
  assert.match(await page.locator('.hero-title').textContent(), /480/);
  if (TAKE_SHOTS) await page.screenshot({ path: 'qa-mobile-library.png' });

  await page.locator('[data-action="filter-subject"][data-value="skills"]').click();
  assert.equal(await page.locator('#library-results .word-row-card').count(), 80);
  await page.locator('[data-action="filter-chapter"][data-value="stem-exam-verbs"]').click();
  assert.equal(await page.locator('[data-action="switch-pack"]').count(), 5);
  await page.locator('[data-action="filter-subject"][data-value="all"]').click();
  await page.locator('[data-action="filter-chapter"][data-value="all"]').click();
  await page.locator('[data-action="filter-year"][data-value="Year 9"]').click();
  assert.ok((await page.locator('#library-results .word-row-card').count()) > 100);
  await page.locator('[data-action="filter-year"][data-value="all"]').click();

  const searchInput = page.locator('#library-search');
  await searchInput.fill('hypotenuse');
  assert.equal(await searchInput.evaluate((el) => document.activeElement === el), true, 'Search input lost focus');
  assert.ok((await page.locator('#library-results .word-row-card').count()) >= 1);
  await page.locator('#library-results .word-row-card').first().click();
  await page.locator('.modal-sheet').waitFor();
  assert.match(await page.locator('.modal-sheet .word-title').textContent(), /hypotenuse/i);
  await page.locator('[data-action="close-modal"]').click();
  console.log('PASS library 480-word search, filters, micro-packs, and detail modal');

  // 7. Test Review tab: saved word appears, reveal and rate 'remembered', persists across reload
  await page.locator('.bottom-nav [data-action="nav"][data-tab="review"]').click();
  await checkMobileGeometry('review');
  await page.locator('[data-action="reveal-review"]').click();
  if (TAKE_SHOTS) await page.screenshot({ path: 'qa-mobile-review.png' });
  await page.locator('[data-action="rate-review"][data-rating="remembered"]').click();
  assert.match(await page.locator('.hero-title').textContent(), /清空/);

  // Verify persistence across reload
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.bottom-nav [data-action="nav"][data-tab="progress"]').click();
  await checkMobileGeometry('progress');
  assert.match(await page.locator('.metric-box').first().textContent(), /1 天/);
  if (TAKE_SHOTS) await page.screenshot({ path: 'qa-mobile-progress.png' });
  console.log('PASS review scheduling and persistence across reload');

  // 8. Multi-viewport overflow checks (320, 360, 390, 430, 768, 1440)
  for (const width of [320, 360, 390, 430, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const ok = await page.evaluate(() => ({
      w: window.innerWidth,
      s: document.documentElement.scrollWidth
    }));
    assert.equal(ok.w, width, `Viewport ${width} zoomed to ${ok.w}`);
    assert.ok(ok.s <= ok.w, `Overflow at ${width}px: ${ok.s} > ${ok.w}`);
  }
  await page.setViewportSize({ width: 1280, height: 840 });
  await page.locator('.desktop-nav [data-action="nav"][data-tab="today"]').click();
  await page.locator('.stepper-bar [data-action="today-step"][data-step="cards"]').click();
  if (TAKE_SHOTS) await page.screenshot({ path: 'qa-desktop-today.png' });
  console.log('PASS multi-viewport overflow checks (320..1440px)');

  // 9. Offline reload under controlled service worker
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
    }
  });
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.hero-title').waitFor();
  assert.match(await page.locator('.brand-title').textContent(), /NorthStar STEM/);
  console.log('PASS service-worker-controlled offline reload');

  assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join('; ')}`);
  assert.deepEqual(failedRequests, [], `Failed requests: ${failedRequests.join('; ')}`);
  console.log(`ALL QA CHECKS PASSED against ${BASE_URL}`);
} finally {
  await browser.close();
}
