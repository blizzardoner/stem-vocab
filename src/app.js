import { CHAPTERS, CHAPTER_MAP } from './data/chapters.js';
import { ALL_WORDS, WORDS_BY_CHAPTER, getWordById } from './data/index.js';
import {
  getLocalDateKey,
  getDailyPack,
  buildQuizQuestions,
  scoreQuiz,
  canCompleteSession,
  createReviewRecord,
  scheduleReview,
  getDueReviewWords,
  filterWords,
  computeStats
} from './domain/learning.js';
import { loadState, saveState, resetState } from './domain/storage.js';
import { canSpeak, speakText } from './speech.js';

const root = document.getElementById('app');

let state = loadState();
const todayKey = getLocalDateKey();

const ui = {
  tab: 'today', // 'today' | 'library' | 'review' | 'progress'
  todayStep: 'cards', // 'cards' | 'quiz' | 'summary'
  activePackMode: 'daily', // 'daily' | chapterId
  filters: {
    subject: 'all',
    chapterId: 'all',
    year: 'all',
    status: 'all',
    query: ''
  },
  selectedWordId: null,
  reviewRevealed: false,
  toast: null,
  toastTimer: null
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function highlightWordInSentence(sentence, word) {
  const safeSentence = escapeHtml(sentence);
  const safeWord = escapeHtml(word);
  if (!safeWord) return safeSentence;
  const escapedRe = safeWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(${escapedRe}[a-z]*)`, 'i');
  return safeSentence.replace(re, '<mark class="word-highlight">$1</mark>');
}

function renderClozeHtml(cloze, filledWord) {
  const safe = escapeHtml(cloze);
  const replacement = filledWord
    ? `<span class="cloze-blank">${escapeHtml(filledWord)}</span>`
    : `<span class="cloze-blank">______</span>`;
  return safe.replace('___', replacement);
}

function getActivePack() {
  if (ui.activePackMode === 'daily') {
    const pack = getDailyPack(ALL_WORDS, todayKey);
    return {
      key: `daily:${todayKey}`,
      title: `今日词包 · 第 ${pack.packIndex + 1} / ${pack.totalPacks} 组`,
      subtitle: `${todayKey} · 覆盖 Year 9–10 科学、数学与考题核心词（60 天完整轮换不重复）`,
      words: pack.words,
      isDaily: true
    };
  }
  const [chapterId, partStr] = String(ui.activePackMode).split(':part:');
  const ch = CHAPTER_MAP[chapterId] || CHAPTERS[0];
  const allChapterWords = WORDS_BY_CHAPTER[ch.id] || [];
  const partNum = Number(partStr);
  if (Number.isInteger(partNum) && partNum >= 1) {
    const start = (partNum - 1) * 8;
    const slice = allChapterWords.slice(start, start + 8);
    return {
      key: `chapter:${ch.id}:part:${partNum}`,
      title: `${ch.zhTitle} · 第 ${partNum} 组`,
      subtitle: `${ch.title} · 第 ${start + 1}–${start + slice.length} 词（共 ${slice.length} 词精学包）`,
      words: slice,
      isDaily: false,
      chapter: ch
    };
  }
  return {
    key: `chapter:${ch.id}`,
    title: `${ch.title} · ${ch.zhTitle}`,
    subtitle: `${ch.subjectLabel} · ${ch.year} · 共 ${allChapterWords.length} 个高频术语`,
    words: allChapterWords,
    isDaily: false,
    chapter: ch
  };
}

function getSession(packKey) {
  if (!state.sessions[packKey]) {
    state.sessions[packKey] = { studiedIds: [], quizAnswers: {}, completed: false, cardIndex: 0 };
  }
  return state.sessions[packKey];
}

function persist() {
  saveState(state);
}

function showToast(message) {
  ui.toast = message;
  if (ui.toastTimer) clearTimeout(ui.toastTimer);
  renderToastOnly();
  ui.toastTimer = setTimeout(() => {
    ui.toast = null;
    renderToastOnly();
  }, 2400);
}

function renderToastOnly() {
  const existing = document.getElementById('app-toast');
  if (existing) existing.remove();
  if (!ui.toast) return;
  const el = document.createElement('div');
  el.id = 'app-toast';
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.textContent = ui.toast;
  document.body.appendChild(el);
}

function markWordStudied(packKey, wordId) {
  const session = getSession(packKey);
  if (!session.studiedIds.includes(wordId)) {
    session.studiedIds.push(wordId);
  }
  if (!state.studiedIds.includes(wordId)) {
    state.studiedIds.push(wordId);
  }
  persist();
}

function toggleSaveWord(wordId) {
  if (state.reviewQueue[wordId]) {
    delete state.reviewQueue[wordId];
    persist();
    showToast('已移出复习词本');
  } else {
    state.reviewQueue[wordId] = createReviewRecord(todayKey);
    persist();
    showToast('已加入间隔复习词本');
  }
  render();
}

function toggleMasteredWord(wordId) {
  const idx = state.masteredIds.indexOf(wordId);
  if (idx >= 0) {
    state.masteredIds.splice(idx, 1);
    showToast('已取消掌握标记');
  } else {
    state.masteredIds.push(wordId);
    if (!state.studiedIds.includes(wordId)) state.studiedIds.push(wordId);
    showToast('已标记为掌握 ✓');
  }
  persist();
  render();
}

function renderNavButtons(stats, isDesktop) {
  const items = [
    { id: 'today', label: '今日学习', icon: '✦', badge: 0 },
    { id: 'library', label: '词库', icon: '📚', badge: 0 },
    { id: 'review', label: '复习', icon: '↻', badge: stats.dueCount },
    { id: 'progress', label: '进度', icon: '◎', badge: 0 }
  ];
  return items
    .map(
      (item) => `
      <button
        type="button"
        class="nav-btn ${ui.tab === item.id ? 'is-active' : ''}"
        data-action="nav"
        data-tab="${item.id}"
        aria-current="${ui.tab === item.id ? 'page' : 'false'}"
        aria-label="${item.label}"
      >
        <span class="nav-icon" aria-hidden="true">${item.icon}</span>
        <span>${item.label}</span>
        ${item.badge > 0 ? `<span class="nav-badge" aria-label="${item.badge}个待复习">${item.badge}</span>` : ''}
      </button>
    `
    )
    .join('');
}

function renderWordDetailContent(word, { showNav = false, cardIndex = 0, totalCards = 1, isStudied = false } = {}) {
  const ch = CHAPTER_MAP[word.chapterId];
  const isSaved = Boolean(state.reviewQueue[word.id]);
  const isMastered = state.masteredIds.includes(word.id);
  const accent = ch?.accent || '#2563EB';
  const tint = ch?.tint || '#EFF6FF';

  return `
    <div class="card-meta-row">
      <div class="badge-group">
        <span class="pill pill-subject" style="--pill-bg:${tint};--pill-color:${accent}">
          ${escapeHtml(ch?.icon || '')} ${escapeHtml(ch?.subjectLabel || word.subject)} · ${escapeHtml(ch?.zhTitle || '')}
        </span>
        <span class="pill pill-neutral">${escapeHtml(word.year)}</span>
        ${word.symbol ? `<span class="pill pill-symbol">${escapeHtml(word.symbol)}</span>` : ''}
      </div>
      ${isMastered ? `<span class="pill pill-success">✓ 已掌握</span>` : ''}
    </div>

    <div class="word-head">
      <div>
        <h2 class="word-title">${escapeHtml(word.word)}</h2>
        <div class="word-phonetic">
          <span class="ipa-text">${escapeHtml(word.ipa)}</span>
          <span>${escapeHtml(word.pos)}</span>
        </div>
      </div>
      <div class="badge-group">
        ${
          canSpeak()
            ? `<button type="button" class="btn btn-soft" data-action="speak" data-text="${escapeHtml(word.word)}" aria-label="朗读单词 ${escapeHtml(word.word)}">🔊 朗读</button>`
            : ''
        }
        <button
          type="button"
          class="btn ${isSaved ? 'btn-saved' : ''}"
          data-action="toggle-save"
          data-word-id="${escapeHtml(word.id)}"
          aria-pressed="${isSaved ? 'true' : 'false'}"
        >
          ${isSaved ? '★ 已收藏复习' : '☆ 收藏难词'}
        </button>
      </div>
    </div>

    <p class="word-zh">${escapeHtml(word.zh)}</p>
    <p class="word-endef">${escapeHtml(word.enDef)}</p>

    <div class="info-blocks">
      <div class="info-box info-box-sentence">
        <div class="info-label">
          <span>课堂语境例句 · Context Sentence</span>
          ${
            canSpeak()
              ? `<button type="button" class="btn" style="min-height:44px;padding:6px 12px;font-size:13px" data-action="speak" data-text="${escapeHtml(word.sentence)}" aria-label="朗读例句">🔊 读句</button>`
              : ''
          }
        </div>
        <p class="sentence-en">${highlightWordInSentence(word.sentence, word.word)}</p>
        <p class="sentence-zh">${escapeHtml(word.sentenceZh)}</p>
      </div>

      <div class="info-box info-box-memory">
        <div class="info-label"><span>💡 记忆联想 · Memory Hook</span></div>
        <p class="memory-text">${escapeHtml(word.memoryHook)}</p>
      </div>

      <div class="info-box info-box-etymology">
        <div class="info-label"><span>🧩 词根构词 · Word Parts</span></div>
        <p class="etymology-text">${escapeHtml(word.etymology)}</p>
      </div>
    </div>

    ${
      showNav
        ? `
      <div class="card-action-row">
        <div class="card-nav-group">
          <button type="button" class="btn" data-action="card-prev" ${cardIndex === 0 ? 'disabled' : ''}>← 上一个</button>
          <button
            type="button"
            class="btn ${isStudied ? 'btn-soft' : ''}"
            data-action="mark-studied"
            data-word-id="${escapeHtml(word.id)}"
          >
            ${isStudied ? '✓ 已学习' : '标记已学'}
          </button>
        </div>
        <div class="card-nav-group">
          ${
            cardIndex < totalCards - 1
              ? `<button type="button" class="btn btn-primary" data-action="card-next">下一个 (${cardIndex + 2}/${totalCards}) →</button>`
              : `<button type="button" class="btn btn-primary" data-action="go-quiz">进入语境测验 →</button>`
          }
        </div>
      </div>
    `
        : `
      <div class="card-action-row">
        <button
          type="button"
          class="btn ${isMastered ? 'btn-soft' : 'btn-primary'}"
          data-action="toggle-mastered"
          data-word-id="${escapeHtml(word.id)}"
        >
          ${isMastered ? '✓ 已掌握（点此取消）' : '✓ 标记已掌握'}
        </button>
        <button type="button" class="btn" data-action="close-modal">关闭</button>
      </div>
    `
    }
  `;
}

function renderTodayTab(stats) {
  const pack = getActivePack();
  const session = getSession(pack.key);
  const questions = buildQuizQuestions(pack.words, ALL_WORDS, pack.key);
  const quizResult = scoreQuiz(questions, session.quizAnswers);
  const answeredCount = Object.keys(session.quizAnswers).length;
  const studiedCountInPack = pack.words.filter((w) => session.studiedIds.includes(w.id)).length;
  const allCardsStudied = studiedCountInPack >= pack.words.length;
  const allQuizAnswered = answeredCount >= questions.length;
  const gateOpen = canCompleteSession({
    packIds: pack.words.map((w) => w.id),
    studiedIds: session.studiedIds,
    answeredCount,
    totalQuestions: questions.length
  });

  const safeIndex = Math.min(session.cardIndex || 0, Math.max(0, pack.words.length - 1));
  const currentWord = pack.words[safeIndex];
  const currentChapter = currentWord ? CHAPTER_MAP[currentWord.chapterId] : null;

  let bodyHtml = '';

  if (ui.todayStep === 'cards' && currentWord) {
    const pct = Math.round((studiedCountInPack / pack.words.length) * 100);
    bodyHtml = `
      <div class="pack-progress-row">
        <div class="progress-track" aria-label="精学进度">
          <div class="progress-fill" style="width:${pct}%"></div>
        </div>
        <span class="progress-label">词卡 ${safeIndex + 1} / ${pack.words.length} · 已学 ${studiedCountInPack}/${pack.words.length}</span>
      </div>
      <article class="surface-card study-card" style="--card-accent:${currentChapter?.accent || '#2563EB'}">
        ${renderWordDetailContent(currentWord, {
          showNav: true,
          cardIndex: safeIndex,
          totalCards: pack.words.length,
          isStudied: session.studiedIds.includes(currentWord.id)
        })}
      </article>
    `;
  } else if (ui.todayStep === 'quiz') {
    const pct = Math.round((answeredCount / questions.length) * 100);
    bodyHtml = `
      <div class="pack-progress-row">
        <div class="progress-track" aria-label="测验进度">
          <div class="progress-fill" style="width:${pct}%"></div>
        </div>
        <span class="progress-label">已答 ${answeredCount} / ${questions.length} · 当前正确 ${quizResult.correct} 题</span>
      </div>
      <div class="quiz-list">
        ${questions
          .map((q, idx) => {
            const chosen = session.quizAnswers[q.id];
            const isAnswered = typeof chosen === 'number';
            const isCorrect = isAnswered && chosen === q.correctIndex;
            const isSaved = Boolean(state.reviewQueue[q.wordId]);
            return `
              <article class="quiz-card" data-question-id="${escapeHtml(q.id)}">
                <div class="badge-group">
                  <span class="pill pill-neutral">第 ${idx + 1} 题</span>
                  <span class="pill pill-subject" style="--pill-bg:${q.type === 'cloze' ? '#EFF6FF' : '#ECFDF5'};--pill-color:${q.type === 'cloze' ? '#2563EB' : '#059669'}">
                    ${q.type === 'cloze' ? '句子填空 · Context Cloze' : '释义选词 · Definition Match'}
                  </span>
                </div>
                <p class="quiz-prompt">
                  ${q.type === 'cloze' ? renderClozeHtml(q.prompt, isAnswered ? q.word : '') : escapeHtml(q.prompt)}
                </p>
                <p class="quiz-hint">提示：${escapeHtml(q.hint)}</p>
                <div class="option-grid">
                  ${q.options
                    .map((opt, optIdx) => {
                      let cls = 'option-btn';
                      let tag = '';
                      if (isAnswered) {
                        if (optIdx === q.correctIndex) {
                          cls += ' is-correct';
                          tag = '✓ 正确';
                        } else if (optIdx === chosen) {
                          cls += ' is-wrong';
                          tag = '✗ 你的选择';
                        }
                      }
                      return `
                        <button
                          type="button"
                          class="${cls}"
                          data-action="answer-quiz"
                          data-question-id="${escapeHtml(q.id)}"
                          data-option-index="${optIdx}"
                          ${isAnswered ? 'disabled' : ''}
                        >
                          <span>${escapeHtml(opt.word)}</span>
                          ${tag ? `<span class="option-tag">${tag}</span>` : ''}
                        </button>
                      `;
                    })
                    .join('')}
                </div>
                ${
                  isAnswered
                    ? `
                  <div class="quiz-feedback ${isCorrect ? 'is-correct' : 'is-wrong'}">
                    <strong>${isCorrect ? '✓ 回答正确' : '✗ 再核对一下'}：</strong>
                    ${escapeHtml(q.explanation)}
                    ${
                      !isCorrect
                        ? `<div style="margin-top:8px">
                             <button type="button" class="btn ${isSaved ? 'btn-saved' : ''}" data-action="toggle-save" data-word-id="${escapeHtml(q.wordId)}">
                               ${isSaved ? '★ 已加入复习词本' : '☆ 收藏此错词到复习本'}
                             </button>
                           </div>`
                        : ''
                    }
                  </div>
                `
                    : ''
                }
              </article>
            `;
          })
          .join('')}
      </div>
      <div style="margin-top:16px;display:flex;justify-content:flex-end">
        <button type="button" class="btn btn-primary" data-action="today-step" data-step="summary">
          查看本组小结与打卡 →
        </button>
      </div>
    `;
  } else {
    const missedWords = quizResult.missedWordIds.map(getWordById).filter(Boolean);
    bodyHtml = `
      <section class="surface-card">
        <h2 style="margin:0 0 6px;font-size:21px">${session.completed ? '✓ 本组学习已打卡完成' : '本组学习小结与打卡'}</h2>
        <p style="margin:0;color:var(--ink-secondary);font-size:15px">
          完成全部精学词卡与语境测验后，即可解锁打卡并记录掌握进度（预计用时 8–12 分钟）。
        </p>

        <div class="summary-grid">
          <div class="metric-box">
            <div class="metric-value">${studiedCountInPack}/${pack.words.length}</div>
            <div class="metric-label">词卡精学</div>
          </div>
          <div class="metric-box">
            <div class="metric-value">${answeredCount}/${questions.length}</div>
            <div class="metric-label">语境测验</div>
          </div>
          <div class="metric-box">
            <div class="metric-value">${answeredCount > 0 ? `${quizResult.accuracy}%` : '—'}</div>
            <div class="metric-label">测验正确率</div>
          </div>
        </div>

        <ul class="gate-checklist">
          <li class="gate-item ${allCardsStudied ? 'is-met' : ''}">
            <span>${allCardsStudied ? '✓' : '○'}</span>
            <span>精学本组全部 ${pack.words.length} 张词卡（当前 ${studiedCountInPack}/${pack.words.length}）</span>
          </li>
          <li class="gate-item ${allQuizAnswered ? 'is-met' : ''}">
            <span>${allQuizAnswered ? '✓' : '○'}</span>
            <span>完成全部 ${questions.length} 道语境测验（当前 ${answeredCount}/${questions.length}）</span>
          </li>
        </ul>

        ${
          missedWords.length > 0
            ? `
          <div style="margin-bottom:18px">
            <h3 style="margin:0 0 10px;font-size:16px">本组错词（可一键收藏进间隔复习）</h3>
            <div class="word-grid">
              ${missedWords
                .map((w) => {
                  const isSaved = Boolean(state.reviewQueue[w.id]);
                  return `
                    <div class="word-row-card" style="cursor:default">
                      <div class="word-row-top">
                        <span class="word-row-term">${escapeHtml(w.word)}</span>
                        <span class="word-row-zh">${escapeHtml(w.zh)}</span>
                      </div>
                      <div class="word-row-def">${escapeHtml(w.enDef)}</div>
                      <div style="margin-top:6px">
                        <button type="button" class="btn ${isSaved ? 'btn-saved' : 'btn-soft'}" data-action="toggle-save" data-word-id="${escapeHtml(w.id)}">
                          ${isSaved ? '★ 已在复习词本' : '☆ 收藏到复习词本'}
                        </button>
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>
        `
            : ''
        }

        <div class="card-nav-group">
          <button
            type="button"
            class="btn ${session.completed ? 'btn-success' : 'btn-primary'}"
            data-action="complete-session"
            ${!gateOpen || session.completed ? 'disabled' : ''}
          >
            ${session.completed ? '✓ 已完成本组打卡' : '✓ 完成本组打卡'}
          </button>
          ${
            !allCardsStudied
              ? `<button type="button" class="btn" data-action="today-step" data-step="cards">回到词卡精学</button>`
              : ''
          }
          ${
            !allQuizAnswered
              ? `<button type="button" class="btn" data-action="today-step" data-step="quiz">去完成测验</button>`
              : ''
          }
        </div>
      </section>
    `;
  }

  return `
    <section class="hero-card">
      <div class="hero-top">
        <div>
          <span class="eyebrow">✦ Year 9–10 Australian STEM Curriculum Practice</span>
          <h1 class="hero-title">${escapeHtml(pack.title)}</h1>
          <p class="hero-desc">${escapeHtml(pack.subtitle)}</p>
        </div>
        ${
          !pack.isDaily
            ? `<button type="button" class="btn btn-soft" data-action="switch-pack" data-pack="daily">返回今日推荐词包</button>`
            : ''
        }
      </div>
      <div class="stepper-bar" role="tablist" aria-label="学习步骤">
        <button
          type="button"
          class="step-btn ${ui.todayStep === 'cards' ? 'is-active' : ''} ${allCardsStudied ? 'is-done' : ''}"
          data-action="today-step"
          data-step="cards"
        >
          <span>${allCardsStudied ? '✓' : '1'}</span>
          <span>精学词卡</span>
        </button>
        <button
          type="button"
          class="step-btn ${ui.todayStep === 'quiz' ? 'is-active' : ''} ${allQuizAnswered ? 'is-done' : ''}"
          data-action="today-step"
          data-step="quiz"
        >
          <span>${allQuizAnswered ? '✓' : '2'}</span>
          <span>语境测验</span>
        </button>
        <button
          type="button"
          class="step-btn ${ui.todayStep === 'summary' ? 'is-active' : ''} ${session.completed ? 'is-done' : ''}"
          data-action="today-step"
          data-step="summary"
        >
          <span>${session.completed ? '✓' : '3'}</span>
          <span>小结打卡</span>
        </button>
      </div>
    </section>
    ${bodyHtml}
  `;
}

function renderLibraryResultsHtml() {
  const filtered = filterWords(ALL_WORDS, state, ui.filters);
  const activeChapter = ui.filters.chapterId !== 'all' ? CHAPTER_MAP[ui.filters.chapterId] : null;
  const chapterTotal = activeChapter ? (WORDS_BY_CHAPTER[activeChapter.id] || []).length : 0;
  const partCount = activeChapter ? Math.ceil(chapterTotal / 8) : 0;

  return `
    <div style="display:flex;flex-direction:column;gap:10px;margin-bottom:14px">
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px">
        <span style="font-size:14px;font-weight:700;color:var(--ink-secondary)">
          共找到 ${filtered.length} / ${ALL_WORDS.length} 个词条
        </span>
      </div>
      ${
        activeChapter
          ? `<div class="filter-row" aria-label="本章分组精学">
               ${Array.from({ length: partCount }, (_, idx) => {
                 const p = idx + 1;
                 const from = idx * 8 + 1;
                 const to = Math.min(chapterTotal, p * 8);
                 return `
                   <button type="button" class="btn btn-soft" data-action="switch-pack" data-pack="${escapeHtml(activeChapter.id)}:part:${p}">
                     ✦ 第 ${p} 组 (${from}–${to})
                   </button>
                 `;
               }).join('')}
             </div>`
          : ''
      }
    </div>
    ${
      filtered.length === 0
        ? `
      <div class="surface-card empty-state">
        <h3>没有匹配的词汇</h3>
        <p>试试清空搜索词或切换学科/状态筛选。</p>
        <button type="button" class="btn btn-soft" data-action="reset-filters">重置全部筛选</button>
      </div>
    `
        : `
      <div class="word-grid">
        ${filtered
          .map((w) => {
            const ch = CHAPTER_MAP[w.chapterId];
            const isSaved = Boolean(state.reviewQueue[w.id]);
            const isMastered = state.masteredIds.includes(w.id);
            return `
              <button type="button" class="word-row-card" data-action="open-word" data-word-id="${escapeHtml(w.id)}">
                <div class="word-row-top">
                  <span class="word-row-term">${escapeHtml(w.word)}</span>
                  <span class="word-row-zh">${escapeHtml(w.zh)}</span>
                </div>
                <div class="word-row-def">${escapeHtml(w.enDef)}</div>
                <div class="badge-group" style="margin-top:4px">
                  <span class="pill pill-subject" style="--pill-bg:${ch?.tint || '#EFF6FF'};--pill-color:${ch?.accent || '#2563EB'}">
                    ${escapeHtml(ch?.icon || '')} ${escapeHtml(ch?.zhTitle || '')}
                  </span>
                  <span class="pill pill-neutral">${escapeHtml(w.year)}</span>
                  ${isMastered ? `<span class="pill pill-success">✓ 已掌握</span>` : ''}
                  ${isSaved ? `<span class="pill" style="background:var(--amber-bg);color:var(--amber);border-color:var(--amber-border)">★ 复习中</span>` : ''}
                </div>
              </button>
            `;
          })
          .join('')}
      </div>
    `
    }
  `;
}

function renderLibraryTab(stats) {
  const chaptersToShow =
    ui.filters.subject === 'all' ? CHAPTERS : CHAPTERS.filter((c) => c.subject === ui.filters.subject);
  const mathsCount = ALL_WORDS.filter((w) => w.subject === 'maths').length;
  const scienceCount = ALL_WORDS.filter((w) => w.subject === 'science').length;
  const skillsCount = ALL_WORDS.filter((w) => w.subject === 'skills').length;

  return `
    <section class="hero-card">
      <span class="eyebrow">📚 Complete Year 9–10 STEM Lexicon</span>
      <h1 class="hero-title">全量科学 & 数学词库（${ALL_WORDS.length} 词）</h1>
      <p class="hero-desc">按澳洲 Year 9–10 课程划分为 ${CHAPTERS.length} 大章节（数学 5 章 + 科学 5 章 + 考题与实验 2 章），支持中英文检索与 8 词分组精学。</p>
    </section>

    <section class="filter-panel" aria-label="词库筛选">
      <input
        id="library-search"
        type="search"
        class="search-input"
        placeholder="搜索英文术语、中文释义、公式或例句（如 hypotenuse / Punnett / justify / V=IR）"
        value="${escapeHtml(ui.filters.query)}"
        aria-label="搜索词汇"
      />
      <div class="filter-row" role="group" aria-label="按学科筛选">
        ${[
          ['all', `全部学科 (${ALL_WORDS.length})`],
          ['maths', `Mathematics 数学 (${mathsCount})`],
          ['science', `Science 科学 (${scienceCount})`],
          ['skills', `Exam & Lab 考题实验 (${skillsCount})`]
        ]
          .map(
            ([val, label]) => `
            <button type="button" class="chip-btn ${ui.filters.subject === val ? 'is-active' : ''}" data-action="filter-subject" data-value="${val}">
              ${label}
            </button>
          `
          )
          .join('')}
      </div>
      <div class="filter-row" role="group" aria-label="按年级筛选">
        ${[
          ['all', '全部年级'],
          ['Year 9', 'Year 9'],
          ['Year 10', 'Year 10']
        ]
          .map(
            ([val, label]) => `
            <button type="button" class="chip-btn ${ui.filters.year === val ? 'is-active' : ''}" data-action="filter-year" data-value="${val}">
              ${label}
            </button>
          `
          )
          .join('')}
      </div>
      <div class="filter-row" role="group" aria-label="按学习状态筛选">
        ${[
          ['all', '全部状态'],
          ['unstudied', '未学习'],
          ['mastered', '✓ 已掌握'],
          ['saved', '★ 已收藏复习']
        ]
          .map(
            ([val, label]) => `
            <button type="button" class="chip-btn ${ui.filters.status === val ? 'is-active' : ''}" data-action="filter-status" data-value="${val}">
              ${label}
            </button>
          `
          )
          .join('')}
      </div>
    </section>

    <section class="chapter-scroller" aria-label="章节导航">
      <button
        type="button"
        class="chapter-card ${ui.filters.chapterId === 'all' ? 'is-active' : ''}"
        style="--ch-accent:#0F172A;--ch-tint:#F1F5F9"
        data-action="filter-chapter"
        data-value="all"
      >
        <span class="chapter-icon">All</span>
        <span class="chapter-info">
          <div class="chapter-name">全部 ${CHAPTERS.length} 个章节</div>
          <div class="chapter-meta">已掌握 ${stats.masteredCount}/${stats.totalWords}</div>
        </span>
      </button>
      ${chaptersToShow
        .map((ch) => {
          const prog = stats.byChapter[ch.id] || { total: 16, mastered: 0 };
          return `
            <button
              type="button"
              class="chapter-card ${ui.filters.chapterId === ch.id ? 'is-active' : ''}"
              style="--ch-accent:${ch.accent};--ch-tint:${ch.tint}"
              data-action="filter-chapter"
              data-value="${escapeHtml(ch.id)}"
            >
              <span class="chapter-icon">${escapeHtml(ch.icon)}</span>
              <span class="chapter-info">
                <div class="chapter-name">${escapeHtml(ch.zhTitle)}</div>
                <div class="chapter-meta">${escapeHtml(ch.title)} · ${prog.mastered}/${prog.total}</div>
              </span>
            </button>
          `;
        })
        .join('')}
    </section>

    <section id="library-results">
      ${renderLibraryResultsHtml()}
    </section>
  `;
}

function renderReviewTab(stats) {
  const dueWords = getDueReviewWords(ALL_WORDS, state.reviewQueue, todayKey);
  const allSavedIds = Object.keys(state.reviewQueue);

  if (allSavedIds.length === 0) {
    return `
      <section class="hero-card">
        <span class="eyebrow">↻ Learner-Selected Spaced Review</span>
        <h1 class="hero-title">间隔复习词本</h1>
        <p class="hero-desc">只收录你自己主动收藏的难词与错词，不会自动塞满无关词汇。记住的词间隔会从 3 天逐步拉长到 30 天。</p>
      </section>
      <section class="surface-card empty-state">
        <h3>复习词本目前为空</h3>
        <p>在「今日学习」或「词库」中点击 <strong>☆ 收藏难词</strong>，生词就会进入这里的间隔复习队列。</p>
        <button type="button" class="btn btn-primary" data-action="nav" data-tab="today">去今日学习挑选生词</button>
      </section>
    `;
  }

  if (dueWords.length === 0) {
    const upcoming = allSavedIds
      .map((id) => ({ word: getWordById(id), rec: state.reviewQueue[id] }))
      .filter((x) => x.word)
      .sort((a, b) => a.rec.nextDue.localeCompare(b.rec.nextDue));

    return `
      <section class="hero-card">
        <span class="eyebrow">↻ Learner-Selected Spaced Review</span>
        <h1 class="hero-title">今日待复习已全部清空 ✓</h1>
        <p class="hero-desc">词本中共有 ${allSavedIds.length} 个收藏词，系统已按艾宾浩斯间隔排好下次复习日期。</p>
      </section>
      <section class="surface-card">
        <h2 style="margin:0 0 12px;font-size:18px">即将到期的复习计划</h2>
        <div class="word-grid">
          ${upcoming
            .map(
              ({ word, rec }) => `
              <button type="button" class="word-row-card" data-action="open-word" data-word-id="${escapeHtml(word.id)}">
                <div class="word-row-top">
                  <span class="word-row-term">${escapeHtml(word.word)}</span>
                  <span class="word-row-zh">${escapeHtml(word.zh)}</span>
                </div>
                <div class="word-row-def">下次复习：${escapeHtml(rec.nextDue)}（当前间隔 ${rec.intervalDays} 天 · 成功 ${rec.reps} 次）</div>
              </button>
            `
            )
            .join('')}
        </div>
      </section>
    `;
  }

  const current = dueWords[0];
  const ch = CHAPTER_MAP[current.chapterId];

  return `
    <section class="hero-card">
      <span class="eyebrow">↻ Spaced Review · Active Recall</span>
      <h1 class="hero-title">今日待复习：${dueWords.length} 个词</h1>
      <p class="hero-desc">先看单词与填空例句，自己回忆意思后再翻转核对；根据熟练度选择「再记一次 / 有点模糊 / 记住了」。</p>
    </section>

    <article class="surface-card study-card" style="--card-accent:${ch?.accent || '#2563EB'}">
      <div class="card-meta-row">
        <div class="badge-group">
          <span class="pill pill-subject" style="--pill-bg:${ch?.tint || '#EFF6FF'};--pill-color:${ch?.accent || '#2563EB'}">
            ${escapeHtml(ch?.icon || '')} ${escapeHtml(ch?.zhTitle || '')}
          </span>
          <span class="pill pill-neutral">已成功 ${current.review.reps} 次 · 失误 ${current.review.lapses} 次</span>
        </div>
        <button type="button" class="btn btn-danger-outline" style="padding:6px 12px;font-size:13px" data-action="toggle-save" data-word-id="${escapeHtml(current.id)}">
          移出词本
        </button>
      </div>

      <div class="word-head">
        <div>
          <h2 class="word-title">${escapeHtml(current.word)}</h2>
          <div class="word-phonetic">
            <span class="ipa-text">${escapeHtml(current.ipa)}</span>
            <span>${escapeHtml(current.pos)}</span>
          </div>
        </div>
        ${
          canSpeak()
            ? `<button type="button" class="btn btn-soft" data-action="speak" data-text="${escapeHtml(current.word)}">🔊 朗读</button>`
            : ''
        }
      </div>

      <div class="info-box info-box-sentence" style="margin-bottom:14px">
        <div class="info-label"><span>语境回想线索 · Recall Prompt</span></div>
        <p class="sentence-en">${renderClozeHtml(current.cloze, ui.reviewRevealed ? current.word : '')}</p>
      </div>

      ${
        !ui.reviewRevealed
          ? `
        <button type="button" class="btn btn-primary" style="width:100%" data-action="reveal-review">
          显示释义、完整例句与记忆联想
        </button>
      `
          : `
        <p class="word-zh">${escapeHtml(current.zh)}</p>
        <p class="word-endef">${escapeHtml(current.enDef)}</p>
        <div class="info-blocks">
          <div class="info-box info-box-sentence">
            <div class="info-label"><span>完整例句 · Example</span></div>
            <p class="sentence-en">${highlightWordInSentence(current.sentence, current.word)}</p>
            <p class="sentence-zh">${escapeHtml(current.sentenceZh)}</p>
          </div>
          <div class="info-box info-box-memory">
            <div class="info-label"><span>💡 记忆联想 · Memory Hook</span></div>
            <p class="memory-text">${escapeHtml(current.memoryHook)}</p>
          </div>
        </div>
        <div class="review-rating-grid">
          <button type="button" class="rate-btn rate-again" data-action="rate-review" data-word-id="${escapeHtml(current.id)}" data-rating="again">
            <span>再记一次</span>
            <small>明天 (+1天)</small>
          </button>
          <button type="button" class="rate-btn rate-hard" data-action="rate-review" data-word-id="${escapeHtml(current.id)}" data-rating="hard">
            <span>有点模糊</span>
            <small>后天 (+2天)</small>
          </button>
          <button type="button" class="rate-btn rate-good" data-action="rate-review" data-word-id="${escapeHtml(current.id)}" data-rating="remembered">
            <span>记住了 ✓</span>
            <small>延长间隔</small>
          </button>
        </div>
      `
      }
    </article>
  `;
}

function renderProgressTab(stats) {
  return `
    <section class="hero-card">
      <span class="eyebrow">◎ Local-First Learning Summary</span>
      <h1 class="hero-title">学习进度与章节覆盖</h1>
      <p class="hero-desc">所有学习记录、收藏生词和打卡天数仅保存在本设备浏览器中，不上传云端，无广告无追踪。</p>
    </section>

    <section class="surface-card">
      <div class="summary-grid" style="margin-top:0">
        <div class="metric-box">
          <div class="metric-value">${stats.streak} 天</div>
          <div class="metric-label">连续打卡</div>
        </div>
        <div class="metric-box">
          <div class="metric-value">${stats.masteredCount}/${stats.totalWords}</div>
          <div class="metric-label">已掌握词条</div>
        </div>
        <div class="metric-box">
          <div class="metric-value">${stats.savedCount}</div>
          <div class="metric-label">复习本收藏</div>
        </div>
      </div>

      <h2 style="margin:18px 0 6px;font-size:18px">${CHAPTERS.length} 个章节掌握进度</h2>
      <div class="chapter-progress-list">
        ${CHAPTERS.map((ch) => {
          const p = stats.byChapter[ch.id] || { total: 40, mastered: 0, studied: 0 };
          const pct = Math.round((p.mastered / p.total) * 100);
          return `
            <div class="chapter-prog-item">
              <div class="chapter-prog-head">
                <span>${escapeHtml(ch.icon)} ${escapeHtml(ch.zhTitle)} <small style="color:var(--ink-muted);font-weight:500">(${escapeHtml(ch.title)})</small></span>
                <span>掌握 ${p.mastered}/${p.total}</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill" style="width:${pct}%;background:${ch.accent}"></div>
              </div>
            </div>
          `;
        }).join('')}
      </div>

      <div class="privacy-banner">
        <strong>隐私与课程说明：</strong>
        本应用为面向 Year 9–10 学生的独立科学/数学词汇练习工具（非官方学校测评）。全部进度数据存储于本机 <code>localStorage</code>，无任何账号或外部数据采集；在 iPhone Safari 中点击「分享 → 添加到主屏幕」后可离线使用。
      </div>

      <div style="margin-top:16px;display:flex;flex-wrap:wrap;gap:10px">
        <button type="button" class="btn btn-danger-outline" data-action="reset-progress">清空本机学习记录</button>
      </div>
    </section>
  `;
}

function renderModal() {
  if (!ui.selectedWordId) return '';
  const word = getWordById(ui.selectedWordId);
  if (!word) return '';
  const ch = CHAPTER_MAP[word.chapterId];
  return `
    <div class="modal-backdrop" data-action="close-modal-backdrop" role="dialog" aria-modal="true" aria-label="${escapeHtml(word.word)} 词汇详情">
      <div class="modal-sheet" style="--card-accent:${ch?.accent || '#2563EB'}">
        ${renderWordDetailContent(word)}
      </div>
    </div>
  `;
}

function render() {
  const stats = computeStats(ALL_WORDS, CHAPTERS, state, todayKey);
  let tabContent = '';
  if (ui.tab === 'today') tabContent = renderTodayTab(stats);
  else if (ui.tab === 'library') tabContent = renderLibraryTab(stats);
  else if (ui.tab === 'review') tabContent = renderReviewTab(stats);
  else tabContent = renderProgressTab(stats);

  root.innerHTML = `
    <header class="top-header">
      <div class="top-header-inner">
        <div class="brand-lockup">
          <div class="brand-mark" aria-hidden="true">✦</div>
          <div class="brand-text">
            <div class="brand-title">NorthStar STEM</div>
            <div class="brand-sub">Year 9–10 科学 & 数学词库</div>
          </div>
        </div>
        <nav class="desktop-nav" aria-label="主导航">
          ${renderNavButtons(stats, true)}
        </nav>
        <div class="header-pill" aria-label="已掌握 ${stats.masteredCount} 词">
          <span>★</span>
          <span>${stats.masteredCount}/${stats.totalWords}</span>
        </div>
      </div>
    </header>

    <main class="main-content">
      ${tabContent}
    </main>

    <nav class="bottom-nav" aria-label="底部导航">
      <div class="bottom-nav-grid">
        ${renderNavButtons(stats, false)}
      </div>
    </nav>

    ${renderModal()}
  `;

  renderToastOnly();
}

// Event delegation
root.addEventListener('click', (event) => {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  const action = target.dataset.action;

  if (action === 'close-modal-backdrop' && event.target !== target) return;

  const pack = getActivePack();
  const session = getSession(pack.key);

  switch (action) {
    case 'nav':
      ui.tab = target.dataset.tab;
      ui.reviewRevealed = false;
      render();
      window.scrollTo({ top: 0, behavior: 'instant' });
      break;

    case 'today-step':
      ui.todayStep = target.dataset.step;
      render();
      window.scrollTo({ top: 0, behavior: 'instant' });
      break;

    case 'switch-pack':
      ui.activePackMode = target.dataset.pack;
      ui.tab = 'today';
      ui.todayStep = 'cards';
      render();
      window.scrollTo({ top: 0, behavior: 'instant' });
      break;

    case 'card-prev': {
      const idx = Math.max(0, (session.cardIndex || 0) - 1);
      session.cardIndex = idx;
      persist();
      render();
      break;
    }

    case 'card-next': {
      const curIdx = session.cardIndex || 0;
      const curWord = pack.words[curIdx];
      if (curWord) markWordStudied(pack.key, curWord.id);
      session.cardIndex = Math.min(pack.words.length - 1, curIdx + 1);
      persist();
      render();
      break;
    }

    case 'mark-studied': {
      const wordId = target.dataset.wordId;
      if (wordId) markWordStudied(pack.key, wordId);
      showToast('已记录为已学 ✓');
      render();
      break;
    }

    case 'go-quiz': {
      const curWord = pack.words[session.cardIndex || 0];
      if (curWord) markWordStudied(pack.key, curWord.id);
      ui.todayStep = 'quiz';
      render();
      window.scrollTo({ top: 0, behavior: 'instant' });
      break;
    }

    case 'answer-quiz': {
      const qId = target.dataset.questionId;
      const optIdx = Number(target.dataset.optionIndex);
      if (qId && Number.isInteger(optIdx) && !(qId in session.quizAnswers)) {
        session.quizAnswers[qId] = optIdx;
        persist();
        render();
      }
      break;
    }

    case 'complete-session': {
      const questions = buildQuizQuestions(pack.words, ALL_WORDS, pack.key);
      const answeredCount = Object.keys(session.quizAnswers).length;
      if (
        !canCompleteSession({
          packIds: pack.words.map((w) => w.id),
          studiedIds: session.studiedIds,
          answeredCount,
          totalQuestions: questions.length
        })
      ) {
        return;
      }
      session.completed = true;
      if (!state.completedDates.includes(todayKey)) {
        state.completedDates.push(todayKey);
        state.completedDates.sort();
      }
      const res = scoreQuiz(questions, session.quizAnswers);
      for (const item of res.breakdown) {
        if (item.isCorrect && !state.masteredIds.includes(item.wordId)) {
          state.masteredIds.push(item.wordId);
        }
      }
      persist();
      showToast('今日打卡完成！已更新掌握进度 🎉');
      render();
      break;
    }

    case 'toggle-save':
      toggleSaveWord(target.dataset.wordId);
      break;

    case 'toggle-mastered':
      toggleMasteredWord(target.dataset.wordId);
      break;

    case 'speak':
      if (!speakText(target.dataset.text)) {
        showToast('当前浏览器不支持语音朗读');
      }
      break;

    case 'filter-subject':
      ui.filters.subject = target.dataset.value;
      if (
        ui.filters.chapterId !== 'all' &&
        ui.filters.subject !== 'all' &&
        CHAPTER_MAP[ui.filters.chapterId]?.subject !== ui.filters.subject
      ) {
        ui.filters.chapterId = 'all';
      }
      render();
      break;

    case 'filter-status':
      ui.filters.status = target.dataset.value;
      render();
      break;

    case 'filter-year':
      ui.filters.year = target.dataset.value;
      render();
      break;

    case 'filter-chapter':
      ui.filters.chapterId = target.dataset.value;
      render();
      break;

    case 'reset-filters':
      ui.filters = { subject: 'all', chapterId: 'all', year: 'all', status: 'all', query: '' };
      render();
      break;

    case 'open-word':
      ui.selectedWordId = target.dataset.wordId;
      render();
      break;

    case 'close-modal':
    case 'close-modal-backdrop':
      ui.selectedWordId = null;
      render();
      break;

    case 'reveal-review':
      ui.reviewRevealed = true;
      render();
      break;

    case 'rate-review': {
      const wordId = target.dataset.wordId;
      const rating = target.dataset.rating;
      if (wordId && state.reviewQueue[wordId]) {
        const nextRec = scheduleReview(state.reviewQueue[wordId], rating, todayKey);
        state.reviewQueue[wordId] = nextRec;
        if (rating === 'remembered' && nextRec.reps >= 2 && !state.masteredIds.includes(wordId)) {
          state.masteredIds.push(wordId);
        }
        ui.reviewRevealed = false;
        persist();
        showToast(`已排期：下次复习 ${nextRec.nextDue}`);
        render();
      }
      break;
    }

    case 'reset-progress':
      state = resetState();
      ui.reviewRevealed = false;
      showToast('已清空本机学习记录');
      render();
      break;
  }
});

// Keep search input focus intact while filtering library results
root.addEventListener('input', (event) => {
  if (event.target && event.target.id === 'library-search') {
    ui.filters.query = event.target.value;
    const container = document.getElementById('library-results');
    if (container) {
      container.innerHTML = renderLibraryResultsHtml();
    }
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && ui.selectedWordId) {
    ui.selectedWordId = null;
    render();
  }
});

// Register service worker in production/HTTP(S) contexts
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

render();
