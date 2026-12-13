/* NLR app: dashboard, reader, flashcards, mock exams, analytics, vault. */
(function () {
  'use strict';

  const store = window.NLRStore;
  const TOPICS = window.NLR_TOPICS || [];
  const AREAS = window.NLR_AREAS || [];
  const CARDS = window.NLR_FLASHCARDS || [];
  const QUESTIONS = window.NLR_QUESTIONS || [];
  const INTEL = window.NLR_INTEL || null;

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const md = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  const shuffle = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
  const fmtDate = (ts) => { try { return new Date(ts).toLocaleString(); } catch (e) { return ''; } };
  const topicById = (id) => TOPICS.find((t) => t.id === id);
  const areaLabel = (code) => { const a = AREAS.find((x) => x.code === code); return a ? a.label : code; };

  function toast(msg) {
    const box = $('toasts');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 3600);
  }
  store.onError(() => toast('Storage full or blocked: progress may not save on this device.'));

  // ---------- Theme ----------
  function initTheme() {
    const saved = store.get('theme', null);
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-reduced-motion: no-preference)').matches;
    let theme = saved;
    if (!theme && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) theme = 'dark';
    document.documentElement.setAttribute('data-theme', theme || 'light');
    void prefersDark;
  }
  $('themeBtn').addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', cur);
    store.set('theme', cur);
  });

  // ---------- Router ----------
  const TAB_META = {
    landing: ['Welcome', 'Your PNLE boards companion.'],
    dashboard: ['Dashboard', 'NP1–NP5 coverage at a glance.'],
    reviewers: ['Reviewers', 'Scientific terms kept exact, with plain-English mates.'],
    viz: ['3D Lab', 'Rotate, zoom, and click anatomical and chemistry models.'],
    flash: ['Flashcards', 'Spaced repetition, Anki-style.'],
    exam: ['Go for Top 10', 'PNLE-modeled mocks with full rationales.'],
    vault: ['Contributor Vault', 'Raw transes and group notes, triaged.']
  };
  let activeTab = 'dashboard';
  function showTab(name, topicId) {
    activeTab = name;
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === name));
    document.querySelectorAll('.tab').forEach((s) => s.classList.toggle('is-active', s.id === 'tab-' + name));
    const meta = TAB_META[name] || ['', ''];
    $('tabTitle').textContent = meta[0];
    $('tabTag').textContent = meta[1];
    $('sidebar').classList.remove('open');
    $('backdrop').classList.remove('show');
    if (name === 'dashboard') renderDashboard();
    if (name === 'reviewers') renderReader(topicId);
    if (name === 'viz' && window.NLR_VIZ) window.NLR_VIZ.enter();
    if (name === 'flash') renderFlashSetup();
    if (name === 'vault') renderVault();
    try {
      const hash = name === 'reviewers' && topicId ? '#/reviewers/' + topicId : '#/' + name;
      if (window.location.hash !== hash) window.history.replaceState(null, '', hash);
    } catch (e) { /* noop */ }
  }
  document.querySelectorAll('.nav-btn').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
  $('menuBtn').addEventListener('click', () => { $('sidebar').classList.add('open'); $('backdrop').classList.add('show'); });
  $('backdrop').addEventListener('click', () => { $('sidebar').classList.remove('open'); $('backdrop').classList.remove('show'); });
  window.NLR_showTab = showTab;

  // ---------- Topic state + Dashboard ----------
  const STATUS_LABEL = { unread: 'Not started', reading: 'Reading', read: 'Read', mastered: 'Mastered' };
  function topicState() { return store.get('topicState', {}); }
  function setTopicStatus(id, status) {
    const st = topicState();
    st[id] = { status, updatedAt: Date.now() };
    store.set('topicState', st);
  }
  const getStatus = (id) => (topicState()[id] && topicState()[id].status) || 'unread';

  let dashNp = '';
  function renderDashboard() {
    const q = ($('dashSearch').value || '').toLowerCase();
    const sf = $('statusFilter').value;
    // NP filter chips
    const chips = [{ code: '', label: 'All areas' }].concat(AREAS.map((a) => ({ code: a.code, label: a.label })));
    $('npFilters').innerHTML = chips.map((c) =>
      '<button class="chip' + (dashNp === c.code ? ' is-active' : '') + '" data-np="' + esc(c.code) + '">' + esc(c.label) + '</button>').join('');
    $('npFilters').querySelectorAll('.chip').forEach((ch) => ch.addEventListener('click', () => { dashNp = ch.dataset.np; renderDashboard(); }));
    // Per-area progress
    $('npProgress').innerHTML = AREAS.map((a) => {
      const list = TOPICS.filter((t) => t.np === a.code);
      const done = list.filter((t) => { const s = getStatus(t.id); return s === 'read' || s === 'mastered'; }).length;
      const pct = list.length ? Math.round((done / list.length) * 100) : 0;
      return '<div class="np-card"><header><span>' + esc(a.label) + '</span><span>' + done + '/' + list.length + '</span></header>' +
        '<div class="bar"><i style="width:' + pct + '%"></i></div></div>';
    }).join('');
    // Topic grid
    const list = TOPICS.filter((t) => {
      if (dashNp && t.np !== dashNp) return false;
      if (sf && getStatus(t.id) !== sf) return false;
      if (q && (t.title + ' ' + t.sub + ' ' + t.id).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    $('topicGrid').innerHTML = list.length ? list.map((t) => {
      const s = getStatus(t.id);
      return '<div class="topic-card" data-topic="' + esc(t.id) + '" role="button" tabindex="0">' +
        '<span class="np-tag">' + esc(t.np) + ' · ' + esc(t.id) + '</span><h3>' + esc(t.title) + '</h3>' +
        '<p>' + esc(t.sub) + '</p><footer><span class="status ' + s + '">' + esc(STATUS_LABEL[s]) + '</span>' +
        '<span class="muted">' + t.mins + ' min</span></footer></div>';
    }).join('') : '<p class="muted">No topics match these filters.</p>';
    $('topicGrid').querySelectorAll('.topic-card').forEach((c) => {
      const open = () => showTab('reviewers', c.dataset.topic);
      c.addEventListener('click', open);
      c.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    });
    renderIntel();
    renderStats();
  }
  function renderIntel() {
    const box = $('boardIntel');
    if (!box || !INTEL) return;
    let html = '<h2>Official format (PRC Enhanced TOS, Res. No. 10 s. 2025)</h2><ul>' +
      INTEL.facts.map((f) => '<li>' + esc(f) + '</li>').join('') + '</ul>' +
      '<h2>High-yield checklist per NP</h2>' +
      INTEL.checklist.map((c) => '<p><strong>' + esc(c.np) + ':</strong> ' + c.items.map(esc).join(' · ') + '</p>').join('') +
      '<h2>Test-taking strategies that topnotchers swear by</h2><ol>' +
      INTEL.strategies.map((s) => '<li>' + esc(s) + '</li>').join('') + '</ol>' +
      '<h2>Sources</h2><ul>' +
      INTEL.sources.map((s) => '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.label) + '</a></li>').join('') + '</ul>';
    box.innerHTML = html;
  }
  function renderStats() {
    const done = TOPICS.filter((t) => { const s = getStatus(t.id); return s === 'read' || s === 'mastered'; }).length;
    $('statTopics').textContent = done + '/' + TOPICS.length;
    $('sideProgressLabel').textContent = done + ' of ' + TOPICS.length + ' topics read';
    $('sideProgressBar').style.width = (TOPICS.length ? Math.round((done / TOPICS.length) * 100) : 0) + '%';
    // Flash accuracy
    const fs = store.get('flash', {});
    let c = 0, n = 0;
    Object.keys(fs).forEach((k) => { c += fs[k].correct || 0; n += fs[k].seen || 0; });
    $('statFlash').textContent = n ? Math.round((c / n) * 100) + '%' : '0%';
    // Last mock
    const exams = store.get('exams', []);
    $('statMock').textContent = exams.length ? exams[exams.length - 1].pct + '%' : '–';
    $('statVault').textContent = String(store.get('vault', []).length);
  }
  $('dashSearch').addEventListener('input', renderDashboard);
  $('statusFilter').addEventListener('change', renderDashboard);

  // ---------- Reader ----------
  let readerId = null;
  function renderReader(topicId) {
    if (topicId && topicById(topicId)) readerId = topicId;
    if (!readerId || !topicById(readerId)) readerId = TOPICS.length ? TOPICS[0].id : null;
    const q = ($('readerSearch').value || '').toLowerCase();
    const list = TOPICS.filter((t) => !q || (t.title + ' ' + t.sub + ' ' + t.id).toLowerCase().indexOf(q) !== -1);
    $('readerList').innerHTML = list.map((t) =>
      '<button class="reader-item' + (t.id === readerId ? ' is-active' : '') + '" data-topic="' + esc(t.id) + '">' +
      '<span>' + esc(t.id) + ' · ' + esc(t.title) + '</span><small>' + esc(areaLabel(t.np)) + '</small></button>').join('') ||
      '<p class="muted">No reviewers match.</p>';
    $('readerList').querySelectorAll('.reader-item').forEach((b) =>
      b.addEventListener('click', () => { renderReader(b.dataset.topic); }));
    renderArticle();
  }
  function renderArticle() {
    const t = topicById(readerId);
    if (!t) { $('readerMain').innerHTML = '<p class="muted">No topics yet.</p>'; return; }
    if (getStatus(t.id) === 'unread') setTopicStatus(t.id, 'reading');
    const plainOn = store.get('plainShown', true);
    document.body.classList.toggle('hide-plain', !plainOn);
    let html = '<p class="muted">' + esc(areaLabel(t.np)) + ' · ' + esc(t.id) + ' · about ' + t.mins + ' min</p>' +
      '<h2>' + esc(t.title) + '</h2><p class="muted">' + esc(t.sub) + '</p>' +
      '<div class="reader-toolbar">' +
      '<label class="check"><input type="checkbox" id="eliToggle"' + (plainOn ? ' checked' : '') + '> Show "In Plain English"</label>' +
      '<button class="ghost-btn" data-status="reading">Mark reading</button>' +
      '<button class="ghost-btn" data-status="read">Mark read</button>' +
      '<button class="ghost-btn" data-status="mastered">Mark mastered</button>' +
      '<span class="status ' + getStatus(t.id) + '">' + esc(STATUS_LABEL[getStatus(t.id)]) + '</span></div>';
    t.sections.forEach((s) => {
      html += '<div class="reader-sec"><h3>' + esc(s.h) + '</h3>';
      (s.b || []).forEach((p) => { html += '<p>' + md(p) + '</p>'; });
      if (s.plain) html += '<div class="plain-box"><strong>In Plain English · ELI5</strong><span>' + esc(s.plain) + '</span></div>';
      if (s.steps && s.steps.length) html += '<ol class="steps-list">' + s.steps.map((x) => '<li>' + md(x) + '</li>').join('') + '</ol>';
      if (s.mn) html += '<div class="mn-box"><strong>' + esc(s.mn.t) + '</strong><br><span>' + md(s.mn.x) + '</span></div>';
      html += '</div>';
    });
    if (t.points && t.points.length) {
      html += '<div class="key-points"><strong>High-yield checks</strong><ul>' +
        t.points.map((p) => '<li>' + md(p) + '</li>').join('') + '</ul></div>';
    }
    const idx = TOPICS.indexOf(t);
    html += '<div class="exam-nav">' +
      (idx > 0 ? '<button class="ghost-btn" id="prevTopic">← ' + esc(TOPICS[idx - 1].id) + '</button>' : '') +
      (idx < TOPICS.length - 1 ? '<button class="ghost-btn" id="nextTopic">' + esc(TOPICS[idx + 1].id) + ' →</button>' : '') + '</div>';
    $('readerMain').innerHTML = html;
    $('eliToggle').addEventListener('change', (e) => { store.set('plainShown', e.target.checked); renderArticle(); });
    $('readerMain').querySelectorAll('[data-status]').forEach((b) => b.addEventListener('click', () => {
      setTopicStatus(t.id, b.dataset.status); renderArticle(); renderStats();
      toast(t.id + ' marked ' + STATUS_LABEL[b.dataset.status] + '.');
    }));
    const pv = $('prevTopic'); if (pv) pv.addEventListener('click', () => renderReader(TOPICS[idx - 1].id));
    const nx = $('nextTopic'); if (nx) nx.addEventListener('click', () => renderReader(TOPICS[idx + 1].id));
    try {
      if (window.location.hash !== '#/reviewers/' + t.id) window.history.replaceState(null, '', '#/reviewers/' + t.id);
    } catch (e) { /* noop */ }
  }
  $('readerSearch').addEventListener('input', () => renderReader());

  // ---------- Flashcards (SM-lite spaced repetition) ----------
  const GRADE_OK = { again: false, hard: true, good: true, easy: true };
  const BOX_DAYS = [0, 1, 3, 7, 14, 30];
  let deck = [], deckIdx = 0, sessCorrect = 0, sessGraded = 0, flipped = false;
  function flashStore() { return store.get('flash', {}); }
  function saveFlash(fs) { store.set('flash', fs); }
  function dueCards(list) {
    const fs = flashStore(), now = Date.now();
    return list.filter((c) => { const r = fs[c.id]; return !r || (r.nextDue || 0) <= now; });
  }
  function renderFlashSetup() {
    const nps = [{ code: '', label: 'All areas' }].concat(AREAS);
    $('deckNp').innerHTML = nps.map((a) => '<option value="' + esc(a.code) + '">' + esc(a.label) + '</option>').join('');
    fillDeckTopics('');
    const fs = flashStore();
    let seen = 0; Object.keys(fs).forEach((k) => { seen += fs[k].seen || 0; });
    $('flashBankStats').textContent = CARDS.length + ' cards in bank · ' + Object.keys(fs).length + ' studied · ' + dueCards(CARDS).length + ' due now.';
  }
  function fillDeckTopics(np) {
    const topics = TOPICS.filter((t) => !np || t.np === np);
    $('deckTopic').innerHTML = '<option value="">All topics</option>' +
      topics.map((t) => '<option value="' + esc(t.id) + '">' + esc(t.id) + ' · ' + esc(t.title) + '</option>').join('');
  }
  $('deckNp').addEventListener('change', (e) => fillDeckTopics(e.target.value));
  $('deckStart').addEventListener('click', () => {
    const np = $('deckNp').value, tp = $('deckTopic').value, dueOnly = $('deckDueOnly').checked;
    let list = CARDS.filter((c) => (!np || c.np === np) && (!tp || c.topic === tp));
    if (dueOnly) list = dueCards(list);
    if (!list.length) { toast('No cards match that deck.'); return; }
    deck = shuffle(list); deckIdx = 0; sessCorrect = 0; sessGraded = 0;
    $('flashSetup').hidden = true; $('flashSummary').hidden = true; $('flashSession').hidden = false;
    $('flashDeckName').textContent = (np || 'All') + (tp ? ' · ' + tp : '') + ' — ' + deck.length + ' cards';
    showCard();
  });
  function showCard() {
    if (deckIdx >= deck.length) { endSession(); return; }
    flipped = false;
    $('flashCard').classList.remove('flipped');
    const c = deck[deckIdx];
    $('flashTag').textContent = c.np + ' · ' + c.topic;
    $('flashFront').textContent = c.f;
    $('flashBack').textContent = c.b;
    updateFlashMeta();
  }
  function updateFlashMeta() {
    $('flashProgress').textContent = Math.min(deckIdx + 1, deck.length) + ' / ' + deck.length;
    $('flashCorrect').textContent = String(sessCorrect);
    $('flashAcc').textContent = (sessGraded ? Math.round((sessCorrect / sessGraded) * 100) : 0) + '%';
  }
  function flipCard() { flipped = !flipped; $('flashCard').classList.toggle('flipped', flipped); }
  $('flashCard').addEventListener('click', (e) => { if (e.target.id !== 'flashJump') flipCard(); });
  $('flashCard').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flipCard(); } });
  $('gradeRow').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => grade(b.dataset.grade)));
  function grade(g) {
    const c = deck[deckIdx];
    if (!c) return;
    const fs = flashStore();
    const r = fs[c.id] || { box: 0, seen: 0, correct: 0 };
    r.seen += 1;
    if (GRADE_OK[g]) { r.correct += 1; sessCorrect += 1; r.box = Math.min(r.box + (g === 'easy' ? 2 : 1), BOX_DAYS.length - 1); }
    else { r.box = 0; }
    r.lastGrade = g;
    r.nextDue = Date.now() + BOX_DAYS[r.box] * 86400000;
    fs[c.id] = r;
    saveFlash(fs);
    sessGraded += 1; deckIdx += 1;
    if (deckIdx >= deck.length) { updateFlashMeta(); endSession(); } else showCard();
  }
  $('flashJump').addEventListener('click', (e) => {
    e.stopPropagation();
    const c = deck[deckIdx];
    if (c) showTab('reviewers', c.topic);
  });
  $('flashEnd').addEventListener('click', endSession);
  function endSession() {
    $('flashSession').hidden = true;
    const acc = sessGraded ? Math.round((sessCorrect / sessGraded) * 100) : 0;
    const missed = deck.slice(0, sessGraded).filter((c) => { const r = flashStore()[c.id]; return r && r.lastGrade === 'again'; });
    $('flashSummary').hidden = false;
    $('flashSummary').innerHTML = '<h2>Session summary</h2><p>Correctly answered: <strong>' + sessCorrect + ' / ' + sessGraded +
      '</strong> (' + acc + '% accuracy)</p>' + (missed.length ? '<p class="muted">Review these reviewers next:</p><div class="chips">' +
      missed.slice(0, 8).map((c) => '<button class="chip" data-topic="' + esc(c.topic) + '">' + esc(c.topic) + '</button>').join('') + '</div>' : '<p>Clean run — nothing missed.</p>') +
      '<div class="exam-nav"><button class="primary-btn" id="flashAgain">Back to decks</button></div>';
    $('flashAgain').addEventListener('click', () => { $('flashSummary').hidden = true; $('flashSetup').hidden = false; renderFlashSetup(); renderStats(); });
    $('flashSummary').querySelectorAll('[data-topic]').forEach((b) => b.addEventListener('click', () => showTab('reviewers', b.dataset.topic)));
    renderStats();
  }

  // ---------- Mock exam ----------
  const EXAM_MODES = { quick: { n: 20, min: 30, label: 'Quick drill' }, standard: { n: 50, min: 75, label: 'Standard' }, full: { n: 100, min: 150, label: 'Full mock' } };
  let exam = null, examTimerId = null;
  function examNps() { return AREAS.filter((a) => a.code !== 'FND').map((a) => a.code); }
  function renderExamSetup() {
    $('examNpChecks').innerHTML = examNps().map((np) =>
      '<label><input type="checkbox" value="' + esc(np) + '" checked> ' + esc(areaLabel(np)) + '</label>').join('');
    const counts = examNps().map((np) => np + ': ' + QUESTIONS.filter((q) => q.np === np).length).join(' · ');
    $('examBankInfo').textContent = 'Bank: ' + QUESTIONS.length + ' questions (' + counts + '). Modes use up to the available questions.';
  }
  document.querySelectorAll('.subtab').forEach((b) => b.addEventListener('click', () => {
    if (b.disabled) return;
    document.querySelectorAll('.subtab').forEach((x) => x.classList.toggle('is-active', x === b));
    document.querySelectorAll('.examview').forEach((v) => v.classList.toggle('is-active', v.id === 'examview-' + b.dataset.examview));
    if (b.dataset.examview === 'history') renderHistory();
  }));
  function gotoExamView(name) {
    document.querySelectorAll('.subtab').forEach((x) => x.classList.toggle('is-active', x.dataset.examview === name));
    document.querySelectorAll('.examview').forEach((v) => v.classList.toggle('is-active', v.id === 'examview-' + name));
    if (name === 'history') renderHistory();
  }
  $('examStart').addEventListener('click', () => {
    const mode = (document.querySelector('input[name="examMode"]:checked') || {}).value || 'quick';
    const nps = Array.prototype.map.call(document.querySelectorAll('#examNpChecks input:checked'), (c) => c.value);
    if (!nps.length) { toast('Pick at least one NP area.'); return; }
    let pool = QUESTIONS.filter((q) => nps.indexOf(q.np) !== -1);
    if ($('examShuffle').checked) pool = shuffle(pool);
    // Stratify: round-robin across NP areas for balanced coverage
    const byNp = {};
    nps.forEach((np) => { byNp[np] = pool.filter((q) => q.np === np); });
    const want = Math.min(EXAM_MODES[mode].n, pool.length);
    const picked = [];
    let guard = 0;
    while (picked.length < want && guard < want * nps.length + 10) {
      nps.forEach((np) => { if (picked.length < want && byNp[np].length) picked.push(byNp[np].shift()); });
      guard += 1;
    }
    if ($('examShuffle').checked) { const sp = shuffle(picked); picked.length = 0; sp.forEach((q) => picked.push(q)); }
    exam = { mode, nps, qs: picked, idx: 0, answers: {}, flagged: {}, startedAt: Date.now(), timed: $('examTimed').checked, seconds: EXAM_MODES[mode].min * 60 };
    $('examTakeTab').disabled = false;
    $('examResultTab').disabled = true;
    startTimer();
    renderExamQ();
    gotoExamView('take');
    toast(picked.length + ' questions loaded. Good luck, future RN!');
  });
  function fmtClock(s) {
    const m = Math.floor(s / 60), ss = s % 60;
    return (m < 10 ? '0' + m : m) + ':' + (ss < 10 ? '0' + ss : ss);
  }
  function startTimer() {
    if (examTimerId) { clearInterval(examTimerId); examTimerId = null; }
    if (!exam || !exam.timed) { $('examTimer').textContent = 'Untimed'; return; }
    const tick = () => {
      $('examTimer').textContent = fmtClock(Math.max(exam.seconds, 0));
      $('examTimer').classList.toggle('urgent', exam.seconds <= 300);
      if (exam.seconds <= 0) { clearInterval(examTimerId); examTimerId = null; submitExam(true); return; }
      exam.seconds -= 1;
    };
    tick();
    examTimerId = setInterval(tick, 1000);
  }

  function renderExamQ() {
    if (!exam) return;
    const q = exam.qs[exam.idx];
    $('examTakeMeta').textContent = 'Q ' + (exam.idx + 1) + ' of ' + exam.qs.length + ' · ' + q.np + ' · ' + q.topic;
    let html = '';
    if (q.scenario) html += '<div class="scenario"><strong>Situation:</strong> ' + esc(q.scenario) + '</div>';
    html += '<p><strong>' + (exam.idx + 1) + '. ' + esc(q.stem) + '</strong></p>';
    q.options.forEach((op, i) => {
      const picked = exam.answers[q.id] === i;
      html += '<button class="opt' + (picked ? ' picked' : '') + '" data-opt="' + i + '">' +
        '<strong>' + 'ABCD'[i] + '.</strong> ' + esc(op) + '</button>';
    });
    html += '<div class="exam-nav"><button class="ghost-btn" id="examPrev"' + (exam.idx === 0 ? ' disabled' : '') + '>← Prev</button>' +
      '<button class="ghost-btn" id="examFlag">' + (exam.flagged[q.id] ? 'Unflag' : 'Flag ⚑') + '</button>' +
      (exam.idx < exam.qs.length - 1 ? '<button class="ghost-btn" id="examNext">Next →</button>' : '') + '</div>';
    $('examQ').innerHTML = html;
    $('examQ').querySelectorAll('.opt').forEach((b) => b.addEventListener('click', () => {
      exam.answers[q.id] = Number(b.dataset.opt);
      renderExamQ();
    }));
    const pv = $('examPrev'); if (pv) pv.addEventListener('click', () => { if (exam.idx > 0) { exam.idx -= 1; renderExamQ(); } });
    const nx = $('examNext'); if (nx) nx.addEventListener('click', () => { if (exam.idx < exam.qs.length - 1) { exam.idx += 1; renderExamQ(); } });
    $('examFlag').addEventListener('click', () => {
      if (exam.flagged[q.id]) delete exam.flagged[q.id]; else exam.flagged[q.id] = true;
      renderExamQ();
    });
    $('examPalette').innerHTML = exam.qs.map((qq, i) =>
      '<button class="pal-btn' + (exam.answers[qq.id] !== undefined ? ' answered' : '') + (i === exam.idx ? ' current' : '') + (exam.flagged[qq.id] ? ' flagged' : '') + '" data-i="' + i + '">' + (i + 1) + '</button>').join('');
    $('examPalette').querySelectorAll('.pal-btn').forEach((b) => b.addEventListener('click', () => { exam.idx = Number(b.dataset.i); renderExamQ(); }));
  }
  $('examSubmit').addEventListener('click', () => submitExam(false));
  function submitExam(auto) {
    if (!exam) return;
    if (examTimerId) { clearInterval(examTimerId); examTimerId = null; }
    const unanswered = exam.qs.filter((q) => exam.answers[q.id] === undefined).length;
    if (!auto && unanswered > 0 && !window.confirm(unanswered + ' unanswered. Submit anyway?')) {
      startTimerResume();
      return;
    }
    let score = 0;
    const perNP = {}, perTopic = {};
    exam.nps.forEach((np) => { perNP[np] = { c: 0, t: 0 }; });
    const detail = exam.qs.map((q) => {
      const picked = exam.answers[q.id];
      const ok = picked === q.answer;
      if (ok) score += 1;
      if (!perNP[q.np]) perNP[q.np] = { c: 0, t: 0 };
      perNP[q.np].t += 1; if (ok) perNP[q.np].c += 1;
      if (!perTopic[q.topic]) perTopic[q.topic] = { c: 0, t: 0 };
      perTopic[q.topic].t += 1; if (ok) perTopic[q.topic].c += 1;
      return { id: q.id, picked: picked === undefined ? null : picked, ok };
    });
    const rec = { id: store.uid('exam'), date: Date.now(), mode: exam.mode, total: exam.qs.length, score,
      pct: exam.qs.length ? Math.round((score / exam.qs.length) * 100) : 0,
      timeUsedSec: Math.round((Date.now() - exam.startedAt) / 1000), perNP, perTopic, detail };
    const exams = store.get('exams', []);
    exams.push(rec);
    store.set('exams', exams);
    $('examResultTab').disabled = false;
    renderResult(rec);
    gotoExamView('result');
    renderStats();
    toast(auto ? 'Time up — exam auto-submitted.' : 'Exam submitted. Score: ' + rec.pct + '%');
  }
  function startTimerResume() {
    if (exam && exam.timed && !examTimerId) startTimerContinue();
  }
  function startTimerContinue() {
    const tick = () => {
      $('examTimer').textContent = fmtClock(Math.max(exam.seconds, 0));
      $('examTimer').classList.toggle('urgent', exam.seconds <= 300);
      if (exam.seconds <= 0) { clearInterval(examTimerId); examTimerId = null; submitExam(true); return; }
      exam.seconds -= 1;
    };
    examTimerId = setInterval(tick, 1000);
  }
  function renderResult(rec) {
    let html = '<div class="panel"><p class="muted">' + esc(EXAM_MODES[rec.mode].label) + ' · ' + fmtDate(rec.date) + '</p>' +
      '<div class="score-hero">' + rec.score + ' / ' + rec.total + ' (' + rec.pct + '%)</div>' +
      '<p>' + (rec.pct >= 75 ? 'Above the 75% PNLE passing mark — keep pushing for Top 10. (Real boards also require no NP below 60%.)' : 'Below the 75% PNLE passing mark — hit the weak areas below. (Real boards also fail any NP below 60%.)') + '</p>' +
      '<div class="exam-nav"><button class="ghost-btn" id="resultReviewer">Review weak topics</button></div></div>';
    rec.detail.forEach((d, i) => {
      const q = QUESTIONS.find((x) => x.id === d.id);
      if (!q) return;
      html += '<div class="result-card ' + (d.ok ? 'correct-q' : 'wrong-q') + '"><p><strong>' + (i + 1) + '. ' + esc(q.stem) + '</strong> ' +
        '<span class="muted">(' + esc(q.np) + ' · ' + esc(q.topic) + ')</span></p>';
      q.options.forEach((op, oi) => {
        let mark = '';
        if (oi === q.answer) mark = ' ✓ Correct';
        else if (oi === d.picked) mark = ' ✕ Your pick';
        html += '<div>' + 'ABCD'[oi] + '. ' + esc(op) + '<strong>' + mark + '</strong></div>';
      });
      html += '<div class="rationale"><p><strong>Why correct:</strong> ' + esc(q.why) + '</p>';
      q.options.forEach((op, oi) => {
        if (oi !== q.answer && q.wrong && q.wrong[oi]) html += '<p class="why-bad"><strong>Why not ' + 'ABCD'[oi] + ':</strong> ' + esc(q.wrong[oi]) + '</p>';
      });
      html += '<p><button class="ghost-btn" data-topic="' + esc(q.topic) + '">Open ' + esc(q.topic) + ' reviewer →</button></p></div></div>';
    });
    $('examResult').innerHTML = html;
    $('examResult').querySelectorAll('[data-topic]').forEach((b) => b.addEventListener('click', () => showTab('reviewers', b.dataset.topic)));
    const rw = $('resultReviewer');
    if (rw) rw.addEventListener('click', () => gotoExamView('history'));
  }

  // ---------- History & weakness analytics ----------
  function weakClass(pct, n) {
    if (!n) return ['weak-none', 'No data'];
    if (pct >= 80) return ['weak-strong', 'Strong'];
    if (pct >= 60) return ['weak-review', 'Needs Review'];
    return ['weak-critical', 'Critical Weakness'];
  }
  function renderHistory() {
    const exams = store.get('exams', []);
    if (!exams.length) {
      $('scoreChart').innerHTML = '<p class="muted">No mocks yet — take one to start tracking.</p>';
      $('npBars').innerHTML = '<p class="muted">No data yet.</p>';
      $('topicWeak').innerHTML = '<p class="muted">No data yet.</p>';
      $('examHistory').innerHTML = '<p class="muted">No exams recorded.</p>';
      return;
    }
    // Score-over-time SVG line chart
    const W = 600, H = 180, P = 32;
    const pts = exams.map((e, i) => {
      const x = P + (exams.length === 1 ? (W - 2 * P) / 2 : (i / (exams.length - 1)) * (W - 2 * P));
      const y = H - P - (Math.max(0, Math.min(100, e.pct)) / 100) * (H - 2 * P);
      return [x, y, e];
    });
    const y75 = H - P - 0.75 * (H - 2 * P);
    let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto" role="img" aria-label="Scores over time">';
    svg += '<line x1="' + P + '" y1="' + y75 + '" x2="' + (W - P) + '" y2="' + y75 + '" stroke="#b91c1c" stroke-dasharray="4 3"/>';
    svg += '<text x="' + (W - P) + '" y="' + (y75 - 4) + '" font-size="10" text-anchor="end" fill="#b91c1c">75% pass</text>';
    if (pts.length > 1) svg += '<polyline fill="none" stroke="#0e7c6b" stroke-width="2" points="' + pts.map((p) => p[0] + ',' + p[1]).join(' ') + '"/>';
    pts.forEach((p) => { svg += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="4" fill="#0e7c6b"><title>' + esc(fmtDate(p[2].date)) + ': ' + p[2].pct + '%</title></circle>'; });
    svg += '</svg><p class="muted">Latest: ' + exams[exams.length - 1].pct + '% · Best: ' + Math.max.apply(null, exams.map((e) => e.pct)) + '% · Mocks taken: ' + exams.length + '</p>';
    $('scoreChart').innerHTML = svg;
    // Aggregate per NP and per topic across all exams
    const aggNP = {}, aggT = {};
    exams.forEach((e) => {
      Object.keys(e.perNP || {}).forEach((np) => {
        aggNP[np] = aggNP[np] || { c: 0, t: 0 };
        aggNP[np].c += e.perNP[np].c; aggNP[np].t += e.perNP[np].t;
      });
      Object.keys(e.perTopic || {}).forEach((tp) => {
        aggT[tp] = aggT[tp] || { c: 0, t: 0 };
        aggT[tp].c += e.perTopic[tp].c; aggT[tp].t += e.perTopic[tp].t;
      });
    });
    const barColor = (pct) => pct >= 80 ? '#15803d' : pct >= 60 ? '#b45309' : '#b91c1c';
    $('npBars').innerHTML = examNps().map((np) => {
      const a = aggNP[np] || { c: 0, t: 0 };
      const pct = a.t ? Math.round((a.c / a.t) * 100) : 0;
      const wc = weakClass(pct, a.t);
      return '<div class="bar-row"><span>' + esc(np) + ' <small class="muted">' + a.c + '/' + a.t + '</small></span>' +
        '<div class="bar"><i style="width:' + pct + '%;background:' + barColor(pct) + '"></i></div>' +
        '<span class="weak-tag ' + wc[0] + '">' + wc[1] + '</span></div>';
    }).join('');
    const topics = Object.keys(aggT).sort((a, b) => (aggT[a].c / aggT[a].t) - (aggT[b].c / aggT[b].t));
    $('topicWeak').innerHTML = topics.map((tp) => {
      const a = aggT[tp], pct = Math.round((a.c / a.t) * 100), wc = weakClass(pct, a.t);
      const t = topicById(tp);
      return '<div class="bar-row"><span>' + esc(tp) + ' <small class="muted">' + a.c + '/' + a.t + '</small></span>' +
        '<div class="bar"><i style="width:' + pct + '%;background:' + barColor(pct) + '"></i></div>' +
        '<span class="weak-tag ' + wc[0] + '">' + wc[1] + (t ? ' <button class="ghost-btn" data-topic="' + esc(tp) + '" style="padding:0 0.4rem;font-size:0.72rem">→</button>' : '') + '</span></div>';
    }).join('') || '<p class="muted">No data yet.</p>';
    $('topicWeak').querySelectorAll('[data-topic]').forEach((b) => b.addEventListener('click', () => showTab('reviewers', b.dataset.topic)));
    $('examHistory').innerHTML = '<table class="hist-table"><thead><tr><th>Date</th><th>Mode</th><th>Score</th><th>Time</th><th></th></tr></thead><tbody>' +
      exams.slice().reverse().map((e) => '<tr><td>' + esc(fmtDate(e.date)) + '</td><td>' + esc(EXAM_MODES[e.mode].label) + '</td><td>' +
      e.score + '/' + e.total + ' (' + e.pct + '%)</td><td>' + Math.round(e.timeUsedSec / 60) + ' min</td>' +
      '<td><button class="ghost-btn" data-exam="' + esc(e.id) + '">Review</button></td></tr>').join('') + '</tbody></table>';
    $('examHistory').querySelectorAll('[data-exam]').forEach((b) => b.addEventListener('click', () => {
      const rec = store.get('exams', []).find((e) => e.id === b.dataset.exam);
      if (rec) { $('examResultTab').disabled = false; renderResult(rec); gotoExamView('result'); }
    }));
  }

  // ---------- Contributor vault ----------
  const VAULT_STATUS = ['Raw', 'Being Edited', 'Added to Reviewer'];
  const badgeClass = (s) => s === 'Raw' ? 'badge-raw' : s === 'Being Edited' ? 'badge-editing' : 'badge-added';
  function seedVault() {
    if (store.get('vaultSeeded', false)) return;
    store.set('vault', [
      { id: 'seed1', title: 'Cardio trans — Heart failure lecture', by: 'Sample Contributor', np: 'NP3', topic: 'Heart failure', type: 'text',
        text: 'LEFT = lungs (crackles, orthopnea, pink-frothy sputum). RIGHT = body (JVD, edema, weight gain). Daily weights same scale/time. +1kg/day call MD. Meds: ACE + BB + diuretics. Low salt, fluid limits.', status: 'Being Edited', createdAt: Date.now() - 86400000 },
      { id: 'seed2', title: 'EPI schedule crib sheet', by: 'Sample Contributor', np: 'NP1', topic: 'EPI', type: 'text',
        text: 'FIC 1-3-3-3-1 before 12 months: BCGx1, OPVx3, DPTx3, HepBx3, measlesx1. Never freeze DPT/HepB/TT. OPV most heat-sensitive. Measles at 9 months.', status: 'Raw', createdAt: Date.now() - 3600000 }
    ]);
    store.set('vaultSeeded', true);
  }
  function fillNpSelect(el, withAll) {
    el.innerHTML = (withAll ? '<option value="">All NP areas</option>' : '') +
      AREAS.map((a) => '<option value="' + esc(a.code) + '">' + esc(a.label) + '</option>').join('');
  }
  function renderVault() {
    fillNpSelect($('vaultNp'), false);
    fillNpSelect($('vaultNpFilter'), true);
    const q = ($('vaultSearch').value || '').toLowerCase();
    const sf = $('vaultStatusFilter').value, nf = $('vaultNpFilter').value;
    const items = store.get('vault', []).slice().reverse().filter((v) => {
      if (sf && v.status !== sf) return false;
      if (nf && v.np !== nf) return false;
      if (q && ((v.title || '') + ' ' + (v.by || '') + ' ' + (v.topic || '') + ' ' + (v.text || '')).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    $('vaultList').innerHTML = items.length ? items.map((v) =>
      '<div class="vault-item"><header><h4>' + esc(v.title) + '</h4><span class="badge ' + badgeClass(v.status) + '">' + esc(v.status) + '</span></header>' +
      '<div class="meta">by ' + esc(v.by || 'Anonymous') + ' · ' + esc(v.np) + (v.topic ? ' · ' + esc(v.topic) : '') + ' · ' + esc(fmtDate(v.createdAt)) +
      (v.fileName ? ' · Attached: ' + esc(v.fileName) : '') + '</div>' +
      '<div class="actions"><button class="ghost-btn" data-act="preview" data-id="' + esc(v.id) + '">Preview</button>' +
      '<button class="ghost-btn" data-act="status" data-id="' + esc(v.id) + '">Advance status</button>' +
      '<button class="ghost-btn danger" data-act="del" data-id="' + esc(v.id) + '">Delete</button></div></div>').join('')
      : '<p class="muted">Vault is empty for these filters. Add the first trans above.</p>';
    $('vaultList').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => vaultAction(b.dataset.act, b.dataset.id)));
    renderStats();
  }
  function vaultAction(act, id) {
    const items = store.get('vault', []);
    const v = items.find((x) => x.id === id);
    if (!v) return;
    if (act === 'del') {
      if (!window.confirm('Delete "' + v.title + '"?')) return;
      store.set('vault', items.filter((x) => x.id !== id));
      renderVault(); toast('Vault entry deleted.');
    } else if (act === 'status') {
      const i = VAULT_STATUS.indexOf(v.status);
      v.status = VAULT_STATUS[(i + 1) % VAULT_STATUS.length];
      store.set('vault', items);
      renderVault(); toast('Status: ' + v.status);
    } else if (act === 'preview') {
      openVaultModal(v);
    }
  }
  function openVaultModal(v) {
    $('vaultModalTitle').textContent = v.title;
    let body = '<p class="muted">by ' + esc(v.by || 'Anonymous') + ' · ' + esc(v.np) + (v.topic ? ' · ' + esc(v.topic) : '') + '</p>';
    if (v.text) body += '<pre style="white-space:pre-wrap;font:inherit">' + esc(v.text) + '</pre>';
    if (v.dataUrl) {
      if ((v.mime || '').indexOf('image/') === 0) body += '<img src="' + v.dataUrl + '" style="max-width:100%" alt="Uploaded preview">';
      else if ((v.mime || '') === 'application/pdf') body += '<embed src="' + v.dataUrl + '" type="application/pdf" style="width:100%;height:50vh">';
      else body += '<p><a href="' + v.dataUrl + '" download="' + esc(v.fileName || 'file') + '">Download ' + esc(v.fileName || 'file') + '</a></p>';
    } else if (v.fileName) body += '<p class="muted">File "' + esc(v.fileName) + '" was too large to store on-device; only notes were kept.</p>';
    $('vaultModalBody').innerHTML = body;
    $('vaultModal').hidden = false;
  }
  $('vaultModalClose').addEventListener('click', () => { $('vaultModal').hidden = true; });
  $('vaultModal').addEventListener('click', (e) => { if (e.target === $('vaultModal')) $('vaultModal').hidden = true; });
  $('vaultSearch').addEventListener('input', renderVault);
  $('vaultStatusFilter').addEventListener('change', renderVault);
  $('vaultNpFilter').addEventListener('change', renderVault);
  $('vaultAdd').addEventListener('click', () => {
    const title = $('vaultTitle').value.trim();
    if (!title) { toast('Give the material a title first.'); return; }
    const file = $('vaultFile').files && $('vaultFile').files[0];
    const base = { id: store.uid('vault'), title, by: $('vaultBy').value.trim() || 'Anonymous',
      np: $('vaultNp').value || 'FND', topic: $('vaultTopic').value.trim(), type: 'text',
      text: $('vaultText').value.trim(), status: 'Raw', createdAt: Date.now() };
    const save = (rec) => {
      const items = store.get('vault', []);
      items.push(rec);
      if (store.set('vault', items)) {
        $('vaultTitle').value = ''; $('vaultBy').value = ''; $('vaultTopic').value = '';
        $('vaultText').value = ''; $('vaultFile').value = '';
        renderVault(); toast('Saved to vault.');
      } else toast('Could not save — storage is full.');
    };
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        base.fileName = file.name + ' (not stored — over 2 MB)';
        save(base);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => { base.type = 'file'; base.fileName = file.name; base.mime = file.type; base.dataUrl = reader.result; save(base); };
      reader.onerror = () => toast('Could not read that file.');
      reader.readAsDataURL(file);
    } else {
      if (!base.text) { toast('Paste some notes or attach a file.'); return; }
      save(base);
    }
  });

  // ---------- 3D Lab wiring (renderer lives in viz3d.js) ----------
  function renderModelList() {
    if (!window.NLR_VIZ) return;
    const q = ($('vizSearch').value || '').toLowerCase();
    const models = window.NLR_VIZ.models().filter((m) =>
      !q || (m.name + ' ' + m.tags).toLowerCase().indexOf(q) !== -1);
    $('modelList').innerHTML = models.map((m) =>
      '<button class="model-btn' + (window.NLR_VIZ.current() === m.id ? ' is-active' : '') + '" data-model="' + m.id + '">' +
      esc(m.name) + '<small>' + esc(m.tags) + '</small></button>').join('') || '<p class="muted">No models match.</p>';
    $('modelList').querySelectorAll('.model-btn').forEach((b) =>
      b.addEventListener('click', () => { window.NLR_VIZ.setModel(b.dataset.model); renderModelList(); }));
    renderVizRequests();
  }
  function renderVizRequests() {
    const reqs = store.get('vizReq', []);
    $('vizRequests').innerHTML = reqs.length ? '<strong>Requested:</strong>' + reqs.map((r) =>
      '<div class="req"><strong>' + esc(r.name) + '</strong><br><span class="muted">' + esc(r.notes || 'No details') + '</span></div>').join('')
      : '<span class="muted">No requests yet.</span>';
  }
  $('vizSearch').addEventListener('input', renderModelList);
  $('vizReqAdd').addEventListener('click', () => {
    const name = $('vizReqName').value.trim();
    if (!name) { toast('Name the structure first.'); return; }
    const reqs = store.get('vizReq', []);
    reqs.push({ name, notes: $('vizReqNotes').value.trim(), date: Date.now() });
    store.set('vizReq', reqs);
    $('vizReqName').value = ''; $('vizReqNotes').value = '';
    renderVizRequests(); toast('Request saved.');
  });
  $('vizLabelsToggle').addEventListener('change', (e) => { if (window.NLR_VIZ) window.NLR_VIZ.showLabels(e.target.checked); });
  $('vizSpinToggle').addEventListener('change', (e) => { if (window.NLR_VIZ) window.NLR_VIZ.spin(e.target.checked); });

  // ---------- Landing: 8-beat ECG + entry ----------
  function buildEcg() {
    try {
      const svg = document.getElementById('ecg');
      if (!svg || !document.createElementNS) return;
      let d = 'M -12 110 L 8 110';
      for (let i = 0; i < 8; i++) {
        const x = i * 100;
        d += ' L ' + (x + 15) + ' 110' +
          ' Q ' + (x + 21) + ' 94 ' + (x + 27) + ' 110' +
          ' L ' + (x + 44) + ' 110' +
          ' L ' + (x + 49) + ' 120' +
          ' L ' + (x + 57) + ' 58' +
          ' L ' + (x + 65) + ' 126' +
          ' L ' + (x + 72) + ' 110' +
          ' Q ' + (x + 81) + ' 88 ' + (x + 92) + ' 110';
      }
      d += ' L 812 110';
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      if (!p || !p.setAttribute) return;
      p.setAttribute('d', d);
      if (svg.appendChild) svg.appendChild(p);
      const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!reduce && p.getTotalLength && p.style) {
        const len = Math.ceil(p.getTotalLength());
        p.style.strokeDasharray = String(len);
        if (p.style.setProperty) p.style.setProperty('--ecg-len', String(len));
      }
    } catch (e) { /* static trace stays visible */ }
  }
  function renderLandingCounts() {
    $('landStatTopics').textContent = String(TOPICS.length);
    $('landStatCards').textContent = String(CARDS.length);
    $('landStatQs').textContent = String(QUESTIONS.length);
    $('landStatModels').textContent = String(window.NLR_VIZ ? window.NLR_VIZ.models().length : 8);
  }
  $('enterHub').addEventListener('click', () => showTab('dashboard'));
  $('landingGrid').addEventListener('click', (e) => {
    const c = e.target && e.target.closest ? e.target.closest('[data-goto]') : null;
    if (c) showTab(c.dataset.goto);
  });
  $('landingGrid').addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset && e.target.dataset.goto) {
      e.preventDefault();
      showTab(e.target.dataset.goto);
    }
  });
  $('brandHome').addEventListener('click', () => showTab('landing'));
  $('brandHome').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showTab('landing'); }
  });

  // ---------- Wipe + boot ----------
  $('wipeBtn').addEventListener('click', () => {
    if (!window.confirm('Erase ALL saved progress, exams, vault, and requests on this device?')) return;
    ['theme', 'topicState', 'flash', 'exams', 'vault', 'vaultSeeded', 'vizReq', 'plainShown'].forEach((k) => store.remove(k));
    renderDashboard(); renderReader(TOPICS.length ? TOPICS[0].id : null); renderFlashSetup(); renderHistory(); renderVault();
    toast('All saved data cleared.');
  });

  function boot() {
    initTheme();
    seedVault();
    renderDashboard();
    renderReader();
    renderFlashSetup();
    renderExamSetup();
    renderHistory();
    renderVault();
    renderModelList();
    window.addEventListener('viz-ready', renderModelList);
    buildEcg();
    renderLandingCounts();
    const h = window.location.hash || '';
    const m = h.match(/^#\/reviewers\/(\w+)/);
    if (m && topicById(m[1])) showTab('reviewers', m[1]);
    else if (h.indexOf('#/') === 0) {
      const tab = h.slice(2).split('/')[0];
      if (TAB_META[tab]) showTab(tab);
      else showTab('landing');
    } else showTab('landing');
    if (window.NLR_VIZ) window.NLR_VIZ.preload();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
