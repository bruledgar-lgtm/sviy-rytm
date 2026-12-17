(function () {
  'use strict';

  const STORAGE_KEY = 'sviy_rytm_state_v2';
  const ACCOUNTS_KEY = 'sviy_rytm_accounts_v1';
  const SESSION_KEY = 'sviy_rytm_session_v1';
  const THEME_KEY = 'sviy_rytm_theme_v2';
  const { SUBJECTS, MOODS, TASK_TEMPLATES, MVP_SPEC, createInitialState } = window.SVIY_RYTM_DATA;

  let currentSession = loadSession();
  let state = createInitialState();
  let activeView = 'dashboard';
  let dashBlitzRevealed = false;

  // Filters
  let taskFilterStatus = 'all';
  let taskFilterSubject = 'all';
  let taskSearchQuery = '';
  let noteFilterSubject = 'all';
  let noteSearchQuery = '';

  // Flashcards & Quiz state
  let studyMode = 'flip'; // 'flip' | 'quiz'
  let cardDeckSubject = 'all';
  let cardIndex = 0;
  let cardFlipped = false;
  let quizScore = 0;
  let quizTotal = 0;
  let quizCurrentCard = null;
  let quizAnswered = false;

  // Timer state (r = 108)
  const RING_CIRCUMFERENCE = 2 * Math.PI * 108;
  let timerTotalSeconds = 25 * 60;
  let timerRemainingSeconds = 25 * 60;
  let timerMode = 'focus';
  let timerRunning = false;
  let timerIntervalId = null;
  let timerElapsedSessionSeconds = 0;
  let activeFocusTaskId = '';

  // Web Audio ambient synthesizer (offline, lazy-init on user click)
  const AmbientAudio = {
    ctx: null,
    gainNode: null,
    sourceNode: null,
    filterNode: null,
    lfoNode: null,
    lfoGain: null,
    mode: 'off',
    volume: 0.35,

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      return this.ctx;
    },

    stop() {
      ['lfoNode', 'sourceNode'].forEach((k) => {
        if (this[k]) {
          try { this[k].stop(); } catch (_) {}
          try { this[k].disconnect(); } catch (_) {}
          this[k] = null;
        }
      });
      ['lfoGain', 'filterNode', 'gainNode'].forEach((k) => {
        if (this[k]) {
          try { this[k].disconnect(); } catch (_) {}
          this[k] = null;
        }
      });
    },

    setMode(mode) {
      this.mode = mode;
      this.stop();
      const eq = document.getElementById('sound-eq-indicator');
      if (eq) eq.classList.toggle('is-playing', mode !== 'off');
      if (mode === 'off') return;

      const ctx = this.ensureContext();
      if (!ctx) return;

      const bufferSize = ctx.sampleRate * 3;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);

      if (mode === 'brown') {
        let lastOut = 0;
        for (let i = 0; i < bufferSize; i++) {
          const white = Math.random() * 2 - 1;
          data[i] = (lastOut + 0.02 * white) / 1.02;
          lastOut = data[i];
          data[i] *= 2.8;
        }
      } else {
        for (let i = 0; i < bufferSize; i++) {
          data[i] = (Math.random() * 2 - 1) * 0.42;
        }
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      if (mode === 'rain') {
        filter.type = 'bandpass';
        filter.frequency.value = 980;
        filter.Q.value = 0.65;
      } else if (mode === 'wind') {
        filter.type = 'bandpass';
        filter.frequency.value = 440;
        filter.Q.value = 2.4;

        // Gentle wind swell LFO
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.type = 'sine';
        lfo.frequency.value = 0.16;
        lfoGain.gain.value = 180;
        lfo.connect(lfoGain);
        lfoGain.connect(filter.frequency);
        lfo.start();
        this.lfoNode = lfo;
        this.lfoGain = lfoGain;
      } else {
        filter.type = 'lowpass';
        filter.frequency.value = 310;
      }

      const gain = ctx.createGain();
      gain.gain.value = this.volume * 0.25;

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start();

      this.sourceNode = source;
      this.filterNode = filter;
      this.gainNode = gain;
    },

    setVolume(val) {
      this.volume = val;
      if (this.gainNode && this.ctx) {
        this.gainNode.gain.setTargetAtTime(val * 0.25, this.ctx.currentTime, 0.05);
      }
    },

    playChime() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      [523.25, 659.25, 783.99].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.001, now + idx * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.12 + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.48);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.12);
        osc.stop(now + idx * 0.12 + 0.52);
      });
    }
  };

  function getStateStorageKey() {
    if (currentSession && currentSession.userId) {
      return `${STORAGE_KEY}_${currentSession.userId}`;
    }
    return STORAGE_KEY;
  }

  function loadSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.userId) return parsed;
      }
    } catch (_) {}
    return null;
  }

  function saveSession(session) {
    currentSession = session;
    try {
      if (session) {
        localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      } else {
        localStorage.removeItem(SESSION_KEY);
      }
    } catch (_) {}
  }

  function loadAccounts() {
    try {
      const raw = localStorage.getItem(ACCOUNTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (_) {}
    return [];
  }

  function saveAccounts(accounts) {
    try {
      localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
    } catch (_) {}
  }

  async function hashPassword(password, salt) {
    const input = `${salt}:${password}`;
    if (window.crypto && window.crypto.subtle && typeof TextEncoder !== 'undefined') {
      const encoded = new TextEncoder().encode(input);
      const digest = await window.crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
    // Fallback for restricted file:// origins
    let hash = 2166136261;
    for (let i = 0; i < input.length; i++) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16);
  }

  function generateSalt() {
    if (window.crypto && window.crypto.getRandomValues) {
      const arr = new Uint8Array(8);
      window.crypto.getRandomValues(arr);
      return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
    }
    return String(Date.now());
  }

  function loadState() {
    const defaults = createInitialState();
    try {
      const raw = localStorage.getItem(getStateStorageKey());
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.tasks) && Array.isArray(parsed.flashcards) && Array.isArray(parsed.notes)) {
          return Object.assign({}, defaults, parsed);
        }
      }
    } catch (_) {}
    return defaults;
  }

  function saveState() {
    try {
      localStorage.setItem(getStateStorageKey(), JSON.stringify(state));
    } catch (_) {}
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getSubject(id) {
    return (
      SUBJECTS.find((s) => s.id === id) || {
        id: 'other',
        name: 'Загальне',
        short: 'Загальне',
        color: '#4F6EF7',
        bg: '#EEF2FF',
        icon: '📌'
      }
    );
  }

  const SVG_ICONS = {
    feather: '<path d="M20.24 12.24a6 6 0 0 0-8.49-8.49L5 10.5V19h8.5z"/><line x1="16" y1="8" x2="2" y2="22"/><line x1="17.5" y1="15" x2="9" y2="15"/>',
    calculator: '<rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="10" x2="8" y2="10.01"/><line x1="12" y1="10" x2="12" y2="10.01"/><line x1="16" y1="10" x2="16" y2="10.01"/><line x1="8" y1="14" x2="8" y2="14.01"/><line x1="12" y1="14" x2="12" y2="14.01"/><line x1="16" y1="14" x2="16" y2="14.01"/><line x1="8" y1="18" x2="16" y2="18"/>',
    landmark: '<line x1="3" y1="22" x2="21" y2="22"/><line x1="6" y1="18" x2="6" y2="11"/><line x1="10" y1="18" x2="10" y2="11"/><line x1="14" y1="18" x2="14" y2="11"/><line x1="18" y1="18" x2="18" y2="11"/><polygon points="12 2 20 7 4 7"/>',
    globe: '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
    atom: '<circle cx="12" cy="12" r="1.5"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(45 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-45 12 12)"/>',
    code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
    book: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
    bolt: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
    leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
    cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
    pencil: '<path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
    play: '<polygon points="6 4 20 12 6 20 6 4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
    pin: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="M4.93 4.93l1.41 1.41"/><path d="M17.66 17.66l1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="M6.34 17.66l-1.41 1.41"/><path d="M19.07 4.93l-1.41 1.41"/>',
    moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
    wave: '<path d="M2 12c2-3 4-3 6 0s4 3 6 0 4-3 6 0"/>',
    sparkles: '<path d="M12 3l1.9 4.2L18 9l-4.1 1.8L12 15l-1.9-4.2L6 9l4.1-1.8z"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>'
  };

  function iconSvg(name, size = 14) {
    const inner = SVG_ICONS[name] || SVG_ICONS.book;
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  }

  function showToast(message) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    while (container.children.length >= 2) {
      container.firstElementChild.remove();
    }
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 2600);
  }

  function formatDueDate(isoDate) {
    if (!isoDate) return { text: 'Без дати', urgent: false };
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(isoDate + 'T00:00:00');
    const diffDays = Math.round((target - today) / 86400000);
    if (diffDays < 0) return { text: 'Прострочено', urgent: true };
    if (diffDays === 0) return { text: 'Сьогодні', urgent: true };
    if (diffDays === 1) return { text: 'Завтра', urgent: true };
    return {
      text: target.toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' }),
      urgent: false
    };
  }

  function priorityMeta(prio) {
    if (prio === 'high') return { label: 'Високий', cls: 'prio-high' };
    if (prio === 'low') return { label: 'Спокійний', cls: 'prio-low' };
    return { label: 'Середній', cls: 'prio-medium' };
  }

  // View Switching
  function switchView(viewName) {
    activeView = viewName;
    document.querySelectorAll('.view').forEach((sec) => {
      const match = sec.id === `view-${viewName}`;
      sec.hidden = !match;
      sec.classList.toggle('is-active', match);
    });
    document.querySelectorAll('[data-view]').forEach((btn) => {
      const isActive = btn.getAttribute('data-view') === viewName;
      btn.classList.toggle('is-active', isActive);
      if (isActive) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    renderAll();
  }

  // Theme (Light Porcelain by default!)
  function initTheme() {
    let saved = 'light';
    try {
      saved = localStorage.getItem(THEME_KEY) || 'light';
    } catch (_) {}
    applyTheme(saved);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const label = document.getElementById('theme-toggle-label');
    const badge = document.getElementById('theme-toggle-badge');
    const themeIco = document.getElementById('theme-toggle-ico');
    const mIco = document.getElementById('mobile-theme-ico');
    const authIco = document.getElementById('auth-theme-ico');
    const authText = document.getElementById('auth-theme-text');
    const nextSvg = theme === 'dark' ? iconSvg('sun', 16) : iconSvg('moon', 16);

    if (label) label.textContent = theme === 'dark' ? 'Світла тема' : 'Темна тема';
    if (badge) badge.textContent = theme === 'dark' ? 'День' : 'Ніч';
    if (themeIco) themeIco.innerHTML = nextSvg;
    if (mIco) mIco.innerHTML = nextSvg;
    if (authIco) authIco.innerHTML = nextSvg;
    if (authText) authText.textContent = theme === 'dark' ? 'Світла тема' : 'Темна тема';
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch (_) {}
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    showToast(next === 'light' ? 'Увімкнено світлу денну палітру' : 'Увімкнено м’який вечірній режим');
  }

  // Populate Subject Selects & Templates
  function populateStaticControls() {
    const formSelects = ['task-subject-input', 'card-subject-input', 'note-subject-input'];
    formSelects.forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.innerHTML = SUBJECTS.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');
    });

    const filterSelects = ['task-subject-filter', 'note-subject-filter'];
    filterSelects.forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.innerHTML =
        '<option value="all">Усі предмети</option>' +
        SUBJECTS.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');
    });

    const tplContainer = document.getElementById('task-templates-container');
    if (tplContainer) {
      tplContainer.innerHTML = TASK_TEMPLATES.map((tpl, idx) => {
        const s = getSubject(tpl.subject);
        return `<button type="button" class="template-chip" data-tpl-idx="${idx}">${iconSvg(s.icon, 14)} <span>${escapeHtml(tpl.label)}</span></button>`;
      }).join('');
    }
  }

  // Dashboard
  function renderMoodBanner() {
    const pillsEl = document.getElementById('mood-pills-container');
    const recEl = document.getElementById('mood-recommendation-box');
    if (!pillsEl || !recEl) return;

    const currentMood = MOODS.find((m) => m.id === state.mood) || MOODS[1];

    pillsEl.innerHTML = MOODS.map(
      (m) => `
        <button type="button" class="mood-pill ${m.id === currentMood.id ? 'is-active' : ''}" data-mood-id="${m.id}">
          ${iconSvg(m.icon, 15)}
          <span>${escapeHtml(m.label)}</span>
        </button>
      `
    ).join('');

    recEl.innerHTML = `
      <p class="mood-tip-text">${escapeHtml(currentMood.tip)}</p>
      <button type="button" class="btn btn-primary btn-sm" data-mood-start="${currentMood.recommendedMins}">
        ${iconSvg('play', 13)}
        <span>${escapeHtml(currentMood.actionLabel)}</span>
      </button>
    `;
  }

  function renderDashboard() {
    const hour = new Date().getHours();
    const firstName =
      currentSession && currentSession.name && !currentSession.isGuest
        ? currentSession.name.trim().split(/\s+/)[0]
        : '';
    const nameSuffix = firstName ? `, ${firstName}` : '';
    const greeting =
      hour < 12
        ? `Доброго ранку${nameSuffix}!`
        : hour < 18
          ? `Продуктивного дня${nameSuffix}!`
          : `Спокійного вечора${nameSuffix}!`;
    const dashTitle = document.getElementById('dash-title');
    if (dashTitle) dashTitle.textContent = greeting;

    // Sidebar + Mobile User Profile Card (never breaks on parentheses)
    const avatarEl = document.getElementById('sidebar-user-avatar');
    const userNameEl = document.getElementById('sidebar-user-name');
    const userMetaEl = document.getElementById('sidebar-user-meta');
    const mAvatarEl = document.getElementById('mobile-user-avatar');
    const mNameEl = document.getElementById('mobile-user-name');
    const mMetaEl = document.getElementById('mobile-user-meta');

    if (currentSession) {
      const cleanWords = (currentSession.name || 'Гість')
        .replace(/[^A-Za-zА-Яа-яІіЇїЄєҐґ\s]/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      const initials =
        cleanWords.length >= 2
          ? (cleanWords[0][0] + cleanWords[1][0]).toUpperCase()
          : (cleanWords[0] ? cleanWords[0].slice(0, 2) : 'Г').toUpperCase();
      const avatarHtml = currentSession.isGuest ? iconSvg('user', 16) : escapeHtml(initials);
      const displayName = currentSession.name || 'Гість';
      const displayMeta = currentSession.isGuest
        ? 'Демо-режим'
        : `${currentSession.grade || 'Учень'} • ${currentSession.email || ''}`;

      if (avatarEl) avatarEl.innerHTML = avatarHtml;
      if (userNameEl) userNameEl.textContent = displayName;
      if (userMetaEl) userMetaEl.textContent = displayMeta;
      if (mAvatarEl) mAvatarEl.innerHTML = avatarHtml;
      if (mNameEl) mNameEl.textContent = displayName;
      if (mMetaEl) mMetaEl.textContent = displayMeta;
    }

    const dateLabel = document.getElementById('dash-date-label');
    if (dateLabel) {
      dateLabel.textContent = new Date().toLocaleDateString('uk-UA', {
        weekday: 'long',
        day: 'numeric',
        month: 'long'
      });
    }

    renderMoodBanner();

    const pending = state.tasks.filter((t) => !t.done);
    const doneCount = state.tasks.length - pending.length;
    const masteredCount = state.flashcards.filter((c) => c.known).length;
    const totalCards = state.flashcards.length;
    const masteredPct = totalCards ? Math.round((masteredCount / totalCards) * 100) : 0;
    const goal = state.dailyGoalMinutes || 60;
    const goalPct = Math.min(100, Math.round((state.todayFocusMinutes / goal) * 100));

    document.getElementById('kpi-pending').textContent = String(pending.length);
    document.getElementById('kpi-done-sub').textContent = `${doneCount} із ${state.tasks.length} виконано`;
    document.getElementById('kpi-focus-mins').textContent = String(state.todayFocusMinutes);
    document.getElementById('kpi-goal-hint').textContent =
      state.todayFocusMinutes >= goal
        ? `🎉 Денну ціль (${goal} хв) виконано!`
        : `Ціль: ${goal} хв (${goalPct}% виконано)`;

    document.querySelectorAll('.goal-chip').forEach((chip) => {
      chip.classList.toggle('is-active', Number(chip.getAttribute('data-goal')) === goal);
    });

    document.getElementById('sidebar-goal-label').textContent = `${state.todayFocusMinutes} / ${goal} хв`;
    document.getElementById('sidebar-goal-bar').style.width = `${goalPct}%`;
    const mGoalLabel = document.getElementById('mobile-goal-label');
    const mStreakVal = document.getElementById('mobile-streak-val');
    if (mGoalLabel) mGoalLabel.textContent = `${state.todayFocusMinutes} / ${goal} хв`;
    if (mStreakVal) mStreakVal.textContent = `${state.streakDays} дн.`;

    document.getElementById('kpi-cards-mastered').textContent = `${masteredCount}/${totalCards}`;
    document.getElementById('kpi-cards-pct').textContent = `${masteredPct}% карток засвоєно`;
    document.getElementById('kpi-streak').textContent = String(state.streakDays);
    document.getElementById('sidebar-streak-days').textContent = String(state.streakDays);
    document.getElementById('nav-tasks-count').textContent = String(pending.length);

    // Top 4 priority tasks
    const dashTasksList = document.getElementById('dash-tasks-list');
    const prioWeight = { high: 0, medium: 1, low: 2 };
    const topTasks = [...pending]
      .sort((a, b) => {
        const dCmp = (a.dueDate || '9999').localeCompare(b.dueDate || '9999');
        if (dCmp !== 0) return dCmp;
        return (prioWeight[a.priority] || 1) - (prioWeight[b.priority] || 1);
      })
      .slice(0, 4);

    if (topTasks.length === 0) {
      dashTasksList.innerHTML =
        '<div class="empty-state">🎉 Усі домашні завдання виконано! Час відпочити або пройти міні-тест.</div>';
    } else {
      dashTasksList.innerHTML = topTasks.map((t) => renderTaskRowHtml(t, true)).join('');
    }

    // Interactive 7-day SVG Bar Chart (rolling 7 days ending on today)
    const weekdayShortMap = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
    const weekdayFullMap = ['Неділя', 'Понеділок', 'Вівторок', 'Середа', 'Четвер', 'П’ятниця', 'Субота'];
    const todayDow = new Date().getDay();
    const daysShort = [];
    const daysFull = [];
    for (let offset = 6; offset >= 0; offset--) {
      const idxDow = (todayDow - offset + 7) % 7;
      daysShort.push(weekdayShortMap[idxDow]);
      daysFull.push(offset === 0 ? `Сьогодні (${weekdayFullMap[idxDow]})` : weekdayFullMap[idxDow]);
    }

    const minsArr = Array.isArray(state.weekMinutes) && state.weekMinutes.length === 7
      ? state.weekMinutes
      : [30, 45, 25, 65, 50, 35, 35];
    const totalWeek = minsArr.reduce((acc, v) => acc + v, 0);
    document.getElementById('week-total-mins').textContent = `${totalWeek} хв за тиждень`;

    const selIdx = typeof state.selectedDayIndex === 'number' ? state.selectedDayIndex : 6;
    const maxVal = Math.max(...minsArr, 60);
    const chartW = 360;
    const chartH = 165;
    const colW = chartW / 7;

    const barsSvg = minsArr
      .map((val, idx) => {
        const barH = Math.max(10, Math.round((val / maxVal) * 104));
        const x = idx * colW + 12;
        const y = chartH - 28 - barH;
        const isToday = idx === 6;
        const isSelected = idx === selIdx;
        return `
          <g class="chart-bar-group" data-day-idx="${idx}">
            <text class="chart-val" x="${x + 14}" y="${y - 6}" text-anchor="middle">${val}</text>
            <rect class="chart-bar ${isToday ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''}" x="${x}" y="${y}" width="28" height="${barH}" rx="8"></rect>
            <text class="chart-label" x="${x + 14}" y="${chartH - 8}" text-anchor="middle">${daysShort[idx]}</text>
          </g>
        `;
      })
      .join('');

    document.getElementById('dash-week-chart').innerHTML = `<svg viewBox="0 0 ${chartW} ${chartH}" role="img" aria-label="Інтерактивна діаграма фокусу">${barsSvg}</svg>`;

    const maxDayMins = Math.max(...minsArr);
    const selMins = minsArr[selIdx];
    const detailText =
      selMins === maxDayMins && selMins > 0
        ? `${daysFull[selIdx]}: ${selMins} хв — рекорд тижня!`
        : `${daysFull[selIdx]}: ${selMins} хв зосередженого навчання`;
    document.getElementById('chart-day-detail').textContent = detailText;

    // Clickable Subject Progress Bars (sorted by completion % descending so done subjects are visible)
    const subContainer = document.getElementById('dash-subject-bars');
    const activeSubjects = SUBJECTS
      .map((s) => {
        const allSub = state.tasks.filter((t) => t.subject === s.id);
        const doneSub = allSub.filter((t) => t.done).length;
        const pct = allSub.length ? Math.round((doneSub / allSub.length) * 100) : 0;
        return { subject: s, total: allSub.length, done: doneSub, pct };
      })
      .filter((item) => item.total > 0)
      .sort((a, b) => b.pct - a.pct || b.total - a.total);

    if (activeSubjects.length === 0) {
      subContainer.innerHTML = '<div class="empty-state">Додай завдання, щоб бачити баланс по предметах.</div>';
    } else {
      subContainer.innerHTML = activeSubjects
        .slice(0, 6)
        .map(({ subject: s, total, done, pct }) => `
            <div class="sub-bar-item" data-jump-subject="${s.id}" title="Відкрити завдання з предмета ${escapeHtml(s.name)}">
              <div class="sub-bar-top">
                <span class="sub-bar-name">${iconSvg(s.icon, 14)} ${escapeHtml(s.name)}</span>
                <span>${done}/${total} (${pct}%)</span>
              </div>
              <div class="progress-bar-track">
                <div class="progress-bar-fill" style="width:${pct}%; background:${s.color}"></div>
              </div>
            </div>
          `)
        .join('');
    }

    // Interactive Blitz Card Preview
    const preview = document.getElementById('dash-card-preview');
    const nextCard = state.flashcards.find((c) => !c.known) || state.flashcards[0];
    if (nextCard) {
      const subj = getSubject(nextCard.subject);
      preview.innerHTML = `
        <span class="subject-pill" style="--pill-color:${subj.color}">${iconSvg(subj.icon, 13)} ${escapeHtml(subj.name)}</span>
        <div class="q-title">${escapeHtml(nextCard.front)}</div>
        ${
          dashBlitzRevealed
            ? `<div class="q-answer">✓ ${escapeHtml(nextCard.back)}</div>
               <div class="q-sub">Натисни ще раз, щоб сховати відповідь</div>`
            : `<div class="q-sub">Натисни сюди, щоб миттєво перевірити себе</div>`
        }
      `;
    } else {
      preview.innerHTML = '<div class="q-sub">Створи свою першу картку знань!</div>';
    }
  }

  // Tasks View
  function renderTaskRowHtml(task, compact) {
    const subj = getSubject(task.subject);
    const due = formatDueDate(task.dueDate);
    const prio = priorityMeta(task.priority);
    const pomos = Number(task.pomodoros) || 1;
    return `
      <div class="task-row ${task.done ? 'is-done' : ''}" data-task-id="${escapeHtml(task.id)}">
        <button type="button" class="task-check" data-action="toggle-task" aria-label="Позначити виконаним">
          ${task.done ? '✓' : ''}
        </button>
        <div class="task-main">
          <div class="task-title">${escapeHtml(task.title)}</div>
          <div class="task-meta">
            <span class="subject-pill" style="--pill-color:${subj.color}">${iconSvg(subj.icon, 13)} ${escapeHtml(subj.name)}</span>
            <span class="due-pill ${due.urgent && !task.done ? 'is-urgent' : ''}">${iconSvg('calendar', 12)} ${escapeHtml(due.text)}</span>
            <span class="prio-badge ${prio.cls}">${prio.label}</span>
            <span class="pomo-est-pill" title="Орієнтовна тривалість">${iconSvg('clock', 12)} ${pomos * 25} хв</span>
          </div>
        </div>
        <div class="task-actions">
          ${!task.done ? `<button type="button" class="mini-btn" data-action="focus-task">${iconSvg('play', 12)} <span>У фокус</span></button>` : ''}
          ${!compact ? `<button type="button" class="mini-btn" data-action="edit-task" title="Редагувати" aria-label="Редагувати завдання">${iconSvg('pencil', 13)}</button>` : ''}
          ${!compact ? `<button type="button" class="mini-btn is-danger" data-action="delete-task" aria-label="Видалити завдання">${iconSvg('trash', 13)}</button>` : ''}
        </div>
      </div>
    `;
  }

  function renderTasks() {
    const total = state.tasks.length;
    const done = state.tasks.filter((t) => t.done).length;
    const pct = total ? Math.round((done / total) * 100) : 0;

    document.getElementById('tasks-summary-title').textContent = `Виконано ${done} із ${total} завдань (${pct}%)`;
    document.getElementById('tasks-summary-sub').textContent =
      total === 0
        ? 'Додай перше завдання зі швидких шаблонів вище'
        : done === total
          ? 'Усі завдання закрито — блискучий результат! 🌟'
          : `Залишилось активних: ${total - done}`;
    document.getElementById('tasks-summary-bar').style.width = `${pct}%`;

    const subjFilterEl = document.getElementById('task-subject-filter');
    if (subjFilterEl && subjFilterEl.value !== taskFilterSubject) {
      subjFilterEl.value = taskFilterSubject;
    }

    const container = document.getElementById('tasks-list-container');
    const q = taskSearchQuery.trim().toLowerCase();

    const filtered = state.tasks
      .filter((t) => {
        if (taskFilterStatus === 'active' && t.done) return false;
        if (taskFilterStatus === 'done' && !t.done) return false;
        if (taskFilterSubject !== 'all' && t.subject !== taskFilterSubject) return false;
        if (q && !t.title.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.done !== b.done) return a.done ? 1 : -1;
        return (a.dueDate || '9999').localeCompare(b.dueDate || '9999');
      });

    if (filtered.length === 0) {
      container.innerHTML =
        '<div class="empty-state">За обраним фільтром завдань немає. Спробуй змінити фільтр або натисни шаблон вище!</div>';
      return;
    }

    container.innerHTML = filtered.map((t) => renderTaskRowHtml(t, false)).join('');
  }

  // Focus Timer Studio
  function populateFocusTaskSelect() {
    const select = document.getElementById('focus-task-select');
    if (!select) return;
    const activeTasks = state.tasks.filter((t) => !t.done);
    select.innerHTML =
      '<option value="">Вільна сесія (без конкретного завдання)</option>' +
      activeTasks
        .map((t) => {
          const s = getSubject(t.subject);
          return `<option value="${escapeHtml(t.id)}">${escapeHtml(s.short)}: ${escapeHtml(t.title)}</option>`;
        })
        .join('');

    if (activeFocusTaskId && activeTasks.some((t) => t.id === activeFocusTaskId)) {
      select.value = activeFocusTaskId;
    } else {
      activeFocusTaskId = '';
      select.value = '';
    }
    updateActiveFocusTaskLabel();
    renderPomoDots();
  }

  function updateActiveFocusTaskLabel() {
    const label = document.getElementById('timer-active-task-label');
    const box = document.getElementById('focus-linked-task-box');
    const boxName = document.getElementById('focus-linked-task-name');
    const task = state.tasks.find((t) => t.id === activeFocusTaskId && !t.done);

    if (label) label.textContent = task ? task.title : 'Вільна сесія';
    if (box && boxName) {
      box.hidden = !task;
      if (task) boxName.textContent = task.title;
    }
  }

  function renderPomoDots() {
    const container = document.getElementById('pomo-dots-container');
    if (!container) return;
    const count = Math.max(0, Number(state.completedPomodorosToday) || 0);
    if (count === 0) {
      container.innerHTML = '<span>ще попереду</span>';
      return;
    }
    container.innerHTML = Array.from({ length: Math.min(count, 8) }, () => '<span title="Завершена сесія">🍅</span>').join('') +
      (count > 8 ? ` <strong>+${count - 8}</strong>` : '');
  }

  function updateTimerUI() {
    const mins = Math.floor(timerRemainingSeconds / 60);
    const secs = timerRemainingSeconds % 60;
    const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    document.getElementById('timer-display').textContent = formatted;

    const ring = document.getElementById('timer-progress-ring');
    const ratio = timerTotalSeconds > 0 ? timerRemainingSeconds / timerTotalSeconds : 0;
    ring.style.strokeDasharray = String(RING_CIRCUMFERENCE);
    ring.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - ratio));
    ring.classList.toggle('is-break', timerMode === 'break');

    document.getElementById('timer-mode-label').textContent =
      timerMode === 'break' ? '☕ Час перепочити' : '🎯 Час для фокусу';

    const startBtn = document.getElementById('timer-start-btn');
    startBtn.textContent = timerRunning ? '⏸ Пауза' : '▶ Старт';

    const livePill = document.getElementById('nav-timer-pill');
    if (livePill) {
      livePill.hidden = !timerRunning;
      livePill.textContent = formatted;
    }

    const logoMark = document.getElementById('sidebar-logo-mark');
    if (logoMark) {
      logoMark.classList.toggle('is-pulsing', timerRunning);
    }
  }

  function selectTimerPreset(mins, mode) {
    timerMode = mode || 'focus';
    timerTotalSeconds = mins * 60;
    document.querySelectorAll('.preset-btn').forEach((b) => {
      const bMins = Number(b.getAttribute('data-mins'));
      const bMode = b.getAttribute('data-mode');
      b.classList.toggle('is-active', bMins === mins && bMode === timerMode);
    });
    resetTimer();
  }

  function logFocusMinutes(mins, incrementSession) {
    if (mins <= 0) return;
    state.todayFocusMinutes += mins;
    if (!Array.isArray(state.weekMinutes) || state.weekMinutes.length !== 7) {
      state.weekMinutes = [30, 45, 25, 65, 50, 35, 35];
    }
    state.weekMinutes[6] += mins;
    state.selectedDayIndex = 6;
    if (incrementSession) {
      state.completedPomodorosToday = (Number(state.completedPomodorosToday) || 0) + 1;
    }
    saveState();
    renderDashboard();
    renderPomoDots();
    showToast(`Чудово! Додано +${mins} хв у скарбничку фокусу ✨`);
  }

  function startOrPauseTimer() {
    if (timerRunning) {
      clearInterval(timerIntervalId);
      timerIntervalId = null;
      timerRunning = false;
      updateTimerUI();
      return;
    }

    timerRunning = true;
    updateTimerUI();
    timerIntervalId = setInterval(() => {
      if (timerRemainingSeconds > 0) {
        timerRemainingSeconds -= 1;
        if (timerMode === 'focus') {
          timerElapsedSessionSeconds += 1;
        }
        updateTimerUI();
      } else {
        clearInterval(timerIntervalId);
        timerIntervalId = null;
        timerRunning = false;
        AmbientAudio.playChime();
        if (timerMode === 'focus') {
          const earnedMins = Math.max(1, Math.round(timerElapsedSessionSeconds / 60));
          timerElapsedSessionSeconds = 0;
          logFocusMinutes(earnedMins, true);
        } else {
          showToast('Перерва завершилась! Можна повертатися до навчання 🌿');
        }
        timerRemainingSeconds = timerTotalSeconds;
        updateTimerUI();
      }
    }, 1000);
  }

  function resetTimer() {
    clearInterval(timerIntervalId);
    timerIntervalId = null;
    timerRunning = false;
    timerElapsedSessionSeconds = 0;
    timerRemainingSeconds = timerTotalSeconds;
    updateTimerUI();
  }

  // Flashcards & Interactive Quiz
  function getFilteredCards() {
    if (cardDeckSubject === 'all') return state.flashcards;
    return state.flashcards.filter((c) => c.subject === cardDeckSubject);
  }

  function renderFlashcards() {
    const deckPills = document.getElementById('cards-deck-pills');
    const deckSubjects = SUBJECTS.filter((s) => state.flashcards.some((c) => c.subject === s.id));
    deckPills.innerHTML =
      `<button type="button" class="deck-pill ${cardDeckSubject === 'all' ? 'is-active' : ''}" data-deck="all">Усі предмети (${state.flashcards.length})</button>` +
      deckSubjects
        .map((s) => {
          const count = state.flashcards.filter((c) => c.subject === s.id).length;
          return `<button type="button" class="deck-pill ${cardDeckSubject === s.id ? 'is-active' : ''}" data-deck="${s.id}">${iconSvg(s.icon, 13)} <span>${escapeHtml(s.short)} (${count})</span></button>`;
        })
        .join('');

    const cards = getFilteredCards();
    const knownCount = cards.filter((c) => c.known).length;
    const pct = cards.length ? Math.round((knownCount / cards.length) * 100) : 0;

    document.getElementById('cards-progress-text').textContent = `Засвоєно ${knownCount} із ${cards.length} (${pct}%)`;
    document.getElementById('cards-progress-fill').style.width = `${pct}%`;

    const flipStage = document.getElementById('study-flip-stage');
    const quizStage = document.getElementById('study-quiz-stage');
    flipStage.hidden = studyMode !== 'flip';
    quizStage.hidden = studyMode !== 'quiz';

    document.querySelectorAll('[data-study-mode]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-study-mode') === studyMode);
    });

    if (studyMode === 'quiz') {
      if (!quizCurrentCard || (cardDeckSubject !== 'all' && quizCurrentCard.subject !== cardDeckSubject)) {
        prepareNextQuizQuestion();
      }
      return;
    }

    const flashcardEl = document.getElementById('flashcard-el');
    const deleteBtn = document.getElementById('fc-delete-btn');

    if (cards.length === 0) {
      document.getElementById('fc-front-text').textContent = 'У цій категорії ще немає карток';
      document.getElementById('fc-back-text').textContent = 'Натисни «+ Своя картка», щоб створити нову.';
      document.getElementById('fc-counter-front').textContent = '0 / 0';
      flashcardEl.classList.remove('is-flipped');
      deleteBtn.hidden = true;
      return;
    }

    if (cardIndex >= cards.length) cardIndex = 0;
    if (cardIndex < 0) cardIndex = cards.length - 1;

    const card = cards[cardIndex];
    const subj = getSubject(card.subject);

    const subjFront = document.getElementById('fc-subject-front');
    subjFront.innerHTML = `${iconSvg(subj.icon, 13)} ${escapeHtml(subj.name)}`;
    subjFront.style.setProperty('--pill-color', subj.color);

    const subjBack = document.getElementById('fc-subject-back');
    subjBack.innerHTML = `${iconSvg(subj.icon, 13)} ${escapeHtml(subj.name)}`;
    subjBack.style.setProperty('--pill-color', subj.color);

    document.getElementById('fc-counter-front').textContent = `${cardIndex + 1} / ${cards.length}`;
    document.getElementById('fc-front-text').textContent = card.front;
    document.getElementById('fc-back-text').textContent = card.back;

    const statusBadge = document.getElementById('fc-mastered-badge');
    statusBadge.textContent = card.known ? 'Засвоєно ✓' : 'На вивченні';
    statusBadge.classList.toggle('is-known', card.known);

    flashcardEl.classList.toggle('is-flipped', cardFlipped);
    deleteBtn.hidden = !card.custom;
  }

  function prepareNextQuizQuestion() {
    const pool = getFilteredCards();
    const qText = document.getElementById('quiz-question-text');
    const optsContainer = document.getElementById('quiz-options-container');
    const feedback = document.getElementById('quiz-feedback-box');
    const nextBtn = document.getElementById('quiz-next-btn');
    const subjPill = document.getElementById('quiz-subject-pill');

    feedback.hidden = true;
    nextBtn.hidden = true;
    quizAnswered = false;

    document.getElementById('quiz-score-val').textContent = `${quizScore} / ${quizTotal}`;

    if (pool.length === 0) {
      qText.textContent = 'Додай хоча б одну картку, щоб запустити міні-тест!';
      optsContainer.innerHTML = '';
      return;
    }

    // Prefer unmastered cards first, with randomness
    const unmastered = pool.filter((c) => !c.known);
    const candidates = unmastered.length > 0 ? unmastered : pool;
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    quizCurrentCard = chosen;

    const subj = getSubject(chosen.subject);
    subjPill.innerHTML = `${iconSvg(subj.icon, 13)} ${escapeHtml(subj.name)}`;
    subjPill.style.setProperty('--pill-color', subj.color);

    qText.textContent = chosen.front;

    // Build 3 distractors from the SAME subject first, then fallback if fewer than 3
    const sameSubjOthers = state.flashcards
      .filter((c) => c.id !== chosen.id && c.subject === chosen.subject)
      .sort(() => Math.random() - 0.5);
    const anyOthers = state.flashcards
      .filter((c) => c.id !== chosen.id && c.subject !== chosen.subject)
      .sort(() => Math.random() - 0.5);
    const distractorSource = [...sameSubjOthers.slice(0, 3), ...anyOthers].slice(0, 3);

    const shuffledDistractors = distractorSource.map((c) => ({ text: c.back, correct: false }));

    const options = [{ text: chosen.back, correct: true }, ...shuffledDistractors].sort(() => Math.random() - 0.5);

    optsContainer.innerHTML = options
      .map(
        (opt, idx) => `
          <button type="button" class="quiz-opt-btn" data-correct="${opt.correct ? '1' : '0'}">
            <strong>${idx + 1}.</strong> ${escapeHtml(opt.text)}
          </button>
        `
      )
      .join('');
  }

  // Notes View
  function renderNotes() {
    const grid = document.getElementById('notes-grid');
    const q = noteSearchQuery.trim().toLowerCase();

    const filtered = state.notes
      .filter((n) => {
        if (noteFilterSubject !== 'all' && n.subject !== noteFilterSubject) return false;
        if (q && !n.title.toLowerCase().includes(q) && !n.body.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => (a.pinned === b.pinned ? 0 : a.pinned ? -1 : 1));

    if (filtered.length === 0) {
      grid.innerHTML =
        '<div class="bento-card empty-state" style="grid-column:1/-1">Нотаток за цим запитом не знайдено.</div>';
      return;
    }

    grid.innerHTML = filtered
      .map((n) => {
        const subj = getSubject(n.subject);
        return `
          <article class="bento-card note-card ${n.pinned ? 'is-pinned' : ''}" data-note-id="${escapeHtml(n.id)}">
            <span class="note-stripe" style="background:${subj.color}"></span>
            <div class="note-top">
              <span class="subject-pill" style="--pill-color:${subj.color}">${iconSvg(subj.icon, 13)} ${escapeHtml(subj.name)}</span>
              <div class="task-actions">
                <button type="button" class="mini-btn" data-action="pin-note" title="Закріпити нагорі">${iconSvg('pin', 12)} <span>${n.pinned ? 'Закріплено' : 'Закріпити'}</span></button>
                <button type="button" class="mini-btn" data-action="edit-note" title="Редагувати нотатку" aria-label="Редагувати нотатку">${iconSvg('pencil', 13)}</button>
                <button type="button" class="mini-btn is-danger" data-action="delete-note" aria-label="Видалити нотатку">${iconSvg('trash', 13)}</button>
              </div>
            </div>
            <h3 class="note-title">${escapeHtml(n.title)}</h3>
            <p class="note-body">${escapeHtml(n.body)}</p>
            <div class="note-footer">
              <span>Оновлено: ${escapeHtml(n.updatedAt || 'сьогодні')}</span>
              <div class="task-actions">
                <button type="button" class="mini-btn" data-action="copy-note" title="Скопіювати текст" aria-label="Скопіювати текст">${iconSvg('copy', 13)}</button>
                <button type="button" class="mini-btn" data-action="note-to-card" title="Створити флеш-картку з цієї нотатки">+ У картку</button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  // MVP Passport & Bespoke Logo Showcase
  function renderMvp() {
    const container = document.getElementById('mvp-content');
    const swatchesHtml = MVP_SPEC.colors
      .map(
        (c) => `
          <button type="button" class="swatch-btn" data-copy-hex="${c.hex}">
            <span class="swatch-chip" style="background:${c.hex}"></span>
            <span>
              <span class="swatch-hex">${c.hex}</span>
              <span class="swatch-name">${escapeHtml(c.name)} — ${escapeHtml(c.role)}</span>
            </span>
          </button>
        `
      )
      .join('');

    const featuresHtml = MVP_SPEC.features
      .map(
        (f) => `
          <div class="mvp-feature-item">
            <strong>${escapeHtml(f.title)}</strong>
            <span>${escapeHtml(f.desc)}</span>
          </div>
        `
      )
      .join('');

    container.innerHTML = `
      <article class="bento-card mvp-card span-full brand-showcase">
        <div class="brand-showcase-logo" aria-hidden="true">
          <svg viewBox="0 0 64 64" width="82" height="82" fill="none">
            <rect x="2" y="2" width="60" height="60" rx="19" fill="#FAFBFD" stroke="#D6E2FF" stroke-width="1.6"/>
            <path d="M13 22C20 19 26.5 21 32 25.5V47.5C26.5 43 20 41 13 44V22Z" fill="#4F6EF7" fill-opacity="0.18"/>
            <path d="M51 22C44 19 37.5 21 32 25.5V47.5C37.5 43 44 41 51 44V22Z" fill="#20A47B" fill-opacity="0.22"/>
            <path d="M32 25.5V47.5" stroke="#4F6EF7" stroke-opacity="0.35" stroke-width="1.8" stroke-linecap="round"/>
            <path d="M11 38.5C16.5 38.5 19.5 23.5 25 23.5C30 23.5 32.5 41.5 37.5 41.5C42.5 41.5 45.5 22 52.5 22" stroke="url(#mvpWaveGrad)" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M48.5 9.5L50.3 13.7L54.5 15.5L50.3 17.3L48.5 21.5L46.7 17.3L42.5 15.5L46.7 13.7L48.5 9.5Z" fill="#F48C42"/>
            <circle cx="15" cy="16" r="2.2" fill="#4F6EF7" fill-opacity="0.45"/>
            <defs>
              <linearGradient id="mvpWaveGrad" x1="11" y1="32" x2="53" y2="24" gradientUnits="userSpaceOnUse">
                <stop stop-color="#4F6EF7"/>
                <stop offset="1" stop-color="#20A47B"/>
              </linearGradient>
            </defs>
          </svg>
        </div>
        <div>
          <span class="mvp-num">АВТОРСЬКА АЙДЕНТИКА ТА ЛОГОТИП</span>
          <h2>Знак «Книга-Хвиля» — ${escapeHtml(MVP_SPEC.name)}</h2>
          <p>${escapeHtml(MVP_SPEC.logoStory)}</p>
          <div class="logo-anatomy-pills">
            <span class="anatomy-pill">${iconSvg('book', 13)} Крила зошита</span>
            <span class="anatomy-pill">${iconSvg('wave', 13)} Хвиля ритму</span>
            <span class="anatomy-pill">${iconSvg('sparkles', 13)} Іскра фокусу</span>
          </div>
        </div>
      </article>

      <article class="bento-card mvp-card span-full">
        <span class="mvp-num">01 / НАЗВА ПРОЄКТУ</span>
        <h2>${escapeHtml(MVP_SPEC.name)}</h2>
        <p>${escapeHtml(MVP_SPEC.tagline)}</p>
      </article>

      <article class="bento-card mvp-card span-full">
        <span class="mvp-num">02 / ЦІЛЬ АБО ПРОБЛЕМА</span>
        <h2>Яку проблему вирішує застосунок</h2>
        <p>${escapeHtml(MVP_SPEC.problem)}</p>
      </article>

      <article class="bento-card mvp-card">
        <span class="mvp-num">03 / ЦІЛЬОВА АУДИТОРІЯ</span>
        <h2>Для кого створено</h2>
        <p>${escapeHtml(MVP_SPEC.audience)}</p>
      </article>

      <article class="bento-card mvp-card">
        <span class="mvp-num">04 / ДИЗАЙН ТА UX</span>
        <h2>Візуальна система Airy Bento UI</h2>
        <p>${escapeHtml(MVP_SPEC.design)}</p>
      </article>

      <article class="bento-card mvp-card span-full">
        <span class="mvp-num">05 / СВІТЛА КОЛЬОРОВА ГАМА (клікни, щоб скопіювати HEX)</span>
        <h2>Палітра «Сонячна порцеляна»</h2>
        <div class="swatch-grid">${swatchesHtml}</div>
      </article>

      <article class="bento-card mvp-card span-full">
        <span class="mvp-num">06 / П’ЯТЬ ОСНОВНИХ ФУНКЦІЙ</span>
        <h2>Інтерактивні можливості MVP</h2>
        <div class="mvp-features-list">${featuresHtml}</div>
      </article>
    `;
  }

  function buildMvpPlainText() {
    const colorsLines = MVP_SPEC.colors.map((c) => `- ${c.hex} (${c.name} — ${c.role})`).join('\n');
    const featLines = MVP_SPEC.features.map((f) => `${f.title}: ${f.desc}`).join('\n');
    return [
      'MVP проєкту',
      '',
      `Назва: ${MVP_SPEC.name} — ${MVP_SPEC.tagline}`,
      '',
      `Ціль або проблема:\n${MVP_SPEC.problem}`,
      '',
      `Цільова аудиторія:\n${MVP_SPEC.audience}`,
      '',
      `Дизайн та логотип:\n${MVP_SPEC.design}\n${MVP_SPEC.logoStory}`,
      '',
      `Кольори:\n${colorsLines}`,
      '',
      `Основні функції (5):\n${featLines}`
    ].join('\n');
  }

  async function copyToClipboard(text, successMsg) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        showToast(successMsg);
        return;
      }
    } catch (_) {}
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(successMsg);
    } catch (_) {
      showToast('Не вдалося скопіювати автоматично');
    }
    ta.remove();
  }

  function renderAll() {
    renderDashboard();
    renderTasks();
    populateFocusTaskSelect();
    renderFlashcards();
    renderNotes();
    renderMvp();
  }

  // Event Listeners
  function bindEvents() {
    // Brand logo -> home
    const brandHome = document.getElementById('brand-home-trigger');
    if (brandHome) {
      brandHome.addEventListener('click', () => switchView('dashboard'));
    }

    // Global navigation & delegated interactive controls
    document.addEventListener('click', (e) => {
      const navTarget = e.target.closest('[data-view]');
      if (navTarget) {
        switchView(navTarget.getAttribute('data-view'));
        return;
      }

      // Goal chips inside KPI card (must check before [data-goto])
      const goalChip = e.target.closest('.goal-chip[data-goal]');
      if (goalChip) {
        state.dailyGoalMinutes = Number(goalChip.getAttribute('data-goal')) || 60;
        saveState();
        renderDashboard();
        showToast(`Денну ціль змінено на ${state.dailyGoalMinutes} хв 🎯`);
        return;
      }

      const gotoTarget = e.target.closest('[data-goto]');
      if (gotoTarget) {
        switchView(gotoTarget.getAttribute('data-goto'));
        return;
      }

      // Mood selection
      const moodBtn = e.target.closest('[data-mood-id]');
      if (moodBtn) {
        state.mood = moodBtn.getAttribute('data-mood-id');
        saveState();
        renderMoodBanner();
        return;
      }

      // Mood recommended timer launch
      const moodStartBtn = e.target.closest('[data-mood-start]');
      if (moodStartBtn) {
        const mins = Number(moodStartBtn.getAttribute('data-mood-start')) || 25;
        selectTimerPreset(mins, 'focus');
        switchView('focus');
        showToast(`Налаштовано фокус-сесію на ${mins} хв!`);
        return;
      }

      // Interactive week chart bar click
      const chartGroup = e.target.closest('.chart-bar-group[data-day-idx]');
      if (chartGroup) {
        state.selectedDayIndex = Number(chartGroup.getAttribute('data-day-idx'));
        saveState();
        renderDashboard();
        return;
      }

      // Clickable Subject Progress Bar -> filter tasks
      const subJump = e.target.closest('[data-jump-subject]');
      if (subJump) {
        taskFilterSubject = subJump.getAttribute('data-jump-subject');
        switchView('tasks');
        return;
      }

      // Task Quick Template Chip
      const tplChip = e.target.closest('.template-chip[data-tpl-idx]');
      if (tplChip) {
        const tpl = TASK_TEMPLATES[Number(tplChip.getAttribute('data-tpl-idx'))];
        if (tpl) {
          const taskForm = document.getElementById('task-form');
          document.getElementById('task-edit-id').value = '';
          document.getElementById('task-form-heading').textContent = 'Нове завдання із шаблону';
          document.getElementById('task-title-input').value = tpl.title;
          document.getElementById('task-subject-input').value = tpl.subject;
          document.getElementById('task-priority-input').value = tpl.priority;
          document.getElementById('task-pomodoros-input').value = String(tpl.pomodoros);
          document.getElementById('task-due-input').value = new Date().toISOString().slice(0, 10);
          taskForm.hidden = false;
          document.getElementById('task-title-input').focus();
          showToast('Шаблон підставлено — за потреби уточни номер вправи!');
        }
        return;
      }
    });

    // Dashboard blitz card reveal & open quiz
    document.getElementById('dash-card-preview').addEventListener('click', () => {
      dashBlitzRevealed = !dashBlitzRevealed;
      renderDashboard();
    });

    document.getElementById('dash-open-quiz-btn').addEventListener('click', () => {
      studyMode = 'quiz';
      prepareNextQuizQuestion();
      switchView('cards');
    });

    document.getElementById('quick-add-15m-btn').addEventListener('click', () => {
      logFocusMinutes(15, false);
    });

    // Theme toggles
    document.getElementById('theme-toggle-btn').addEventListener('click', toggleTheme);
    document.getElementById('mobile-theme-btn').addEventListener('click', toggleTheme);
    const authThemeBtn = document.getElementById('auth-theme-btn');
    if (authThemeBtn) authThemeBtn.addEventListener('click', toggleTheme);

    // Auth UI & Handlers
    const authScreen = document.getElementById('auth-screen');
    const appShell = document.getElementById('app-shell');
    const authMsg = document.getElementById('auth-message');
    const regForm = document.getElementById('register-form');
    const loginForm = document.getElementById('login-form');

    function showAuthMessage(text, type) {
      if (!authMsg) return;
      authMsg.textContent = text;
      authMsg.className = `auth-msg ${type === 'success' ? 'is-success' : 'is-error'}`;
      authMsg.hidden = false;
    }

    function clearAuthMessage() {
      if (authMsg) authMsg.hidden = true;
    }

    function switchAuthTab(tab) {
      clearAuthMessage();
      document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
        const active = btn.getAttribute('data-auth-tab') === tab;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      if (regForm) regForm.hidden = tab !== 'register';
      if (loginForm) loginForm.hidden = tab !== 'login';
    }

    function enterApp() {
      state = loadState();
      if (authScreen) authScreen.hidden = true;
      if (appShell) appShell.hidden = false;
      activeView = 'dashboard';
      switchView('dashboard');
      updateTimerUI();
    }

    function logoutUser() {
      if (timerRunning) {
        clearInterval(timerIntervalId);
        timerIntervalId = null;
        timerRunning = false;
      }
      AmbientAudio.setMode('off');
      document.querySelectorAll('.sound-btn').forEach((b) => {
        b.classList.toggle('is-active', b.getAttribute('data-sound') === 'off');
      });
      saveSession(null);
      if (regForm) regForm.reset();
      if (loginForm) loginForm.reset();
      updatePasswordStrength('');
      clearAuthMessage();
      if (appShell) appShell.hidden = true;
      if (authScreen) authScreen.hidden = false;
      switchAuthTab('login');
      showToast('Ти вийшов із профілю');
    }

    function updatePasswordStrength(pw) {
      const meter = document.getElementById('pw-strength-meter');
      const label = document.getElementById('pw-strength-label');
      if (!meter || !label) return;
      meter.className = 'pw-strength-bars';
      if (!pw) {
        label.textContent = 'Введи пароль';
        return;
      }
      let score = 0;
      if (pw.length >= 6) score += 1;
      if (pw.length >= 8 && /[0-9]/.test(pw)) score += 1;
      if (/[A-ZА-ЯІЇЄҐ]/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score += 1;

      if (score <= 1) {
        meter.classList.add('is-weak');
        label.textContent = 'Слабкий';
      } else if (score === 2) {
        meter.classList.add('is-medium');
        label.textContent = 'Середній';
      } else {
        meter.classList.add('is-strong');
        label.textContent = 'Надійний';
      }
    }

    document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchAuthTab(btn.getAttribute('data-auth-tab'));
      });
    });

    document.querySelectorAll('[data-toggle-pw]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = document.getElementById(btn.getAttribute('data-toggle-pw'));
        if (!target) return;
        target.type = target.type === 'password' ? 'text' : 'password';
      });
    });

    const regPwInput = document.getElementById('reg-password');
    if (regPwInput) {
      regPwInput.addEventListener('input', (e) => updatePasswordStrength(e.target.value));
    }

    if (regForm) {
      regForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearAuthMessage();
        const name = document.getElementById('reg-name').value.trim();
        const grade = document.getElementById('reg-grade').value;
        const email = document.getElementById('reg-email').value.trim().toLowerCase();
        const password = document.getElementById('reg-password').value;

        if (name.length < 2) {
          showAuthMessage('Вкажи своє ім’я (мінімум 2 символи).', 'error');
          return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          showAuthMessage('Введи коректний email (наприклад, olena@school.ua).', 'error');
          return;
        }
        if (password.length < 6) {
          showAuthMessage('Пароль має містити щонайменше 6 символів.', 'error');
          return;
        }

        const accounts = loadAccounts();
        if (accounts.some((acc) => acc.email === email)) {
          showAuthMessage('Цей email уже зареєстровано. Спробуй увійти!', 'error');
          return;
        }

        const salt = generateSalt();
        const hash = await hashPassword(password, salt);
        const userId = 'u_' + Date.now();
        accounts.push({ userId, name, grade, email, salt, hash, createdAt: new Date().toISOString() });
        saveAccounts(accounts);

        saveSession({ userId, name, grade, email, isGuest: false });
        enterApp();
        showToast(`Вітаємо, ${name.split(/\s+/)[0]}! Акаунт створено ✨`);
      });
    }

    if (loginForm) {
      loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearAuthMessage();
        const email = document.getElementById('login-email').value.trim().toLowerCase();
        const password = document.getElementById('login-password').value;

        if (!email || !password) {
          showAuthMessage('Введи email та пароль.', 'error');
          return;
        }

        const accounts = loadAccounts();
        const account = accounts.find((acc) => acc.email === email);
        if (!account) {
          showAuthMessage('Невірний email або пароль.', 'error');
          return;
        }

        const candidateHash = await hashPassword(password, account.salt);
        if (candidateHash !== account.hash) {
          showAuthMessage('Невірний email або пароль.', 'error');
          return;
        }

        saveSession({
          userId: account.userId,
          name: account.name,
          grade: account.grade,
          email: account.email,
          isGuest: false
        });
        enterApp();
        showToast(`З поверненням, ${account.name.split(/\s+/)[0]}! 👋`);
      });
    }

    const guestBtn = document.getElementById('guest-demo-btn');
    if (guestBtn) {
      guestBtn.addEventListener('click', () => {
        saveSession({
          userId: 'guest',
          name: 'Гість (Демо)',
          grade: '10 клас',
          email: '',
          isGuest: true
        });
        enterApp();
        showToast('Відкрито демо-режим «СвійРитм» 👀');
      });
    }

    const logoutBtn = document.getElementById('logout-btn');
    if (logoutBtn) logoutBtn.addEventListener('click', logoutUser);
    const mobileLogoutBtn = document.getElementById('mobile-logout-btn');
    if (mobileLogoutBtn) mobileLogoutBtn.addEventListener('click', logoutUser);

    // Demo reset (2-step safe click)
    const resetBtn = document.getElementById('reset-demo-btn');
    let resetArmed = false;
    resetBtn.addEventListener('click', () => {
      if (!resetArmed) {
        resetArmed = true;
        resetBtn.textContent = 'Підтвердити оновлення?';
        setTimeout(() => {
          resetArmed = false;
          resetBtn.textContent = 'Оновити демо-дані';
        }, 3200);
        return;
      }
      resetArmed = false;
      resetBtn.textContent = 'Оновити демо-дані';
      state = createInitialState();
      saveState();
      cardIndex = 0;
      cardFlipped = false;
      quizScore = 0;
      quizTotal = 0;
      quizCurrentCard = null;
      resetTimer();
      renderAll();
      showToast('Стартові демо-дані оновлено');
    });

    const mobileResetBtn = document.getElementById('mobile-reset-btn');
    if (mobileResetBtn) {
      mobileResetBtn.addEventListener('click', () => {
        state = createInitialState();
        saveState();
        cardIndex = 0;
        cardFlipped = false;
        quizScore = 0;
        quizTotal = 0;
        quizCurrentCard = null;
        resetTimer();
        renderAll();
        showToast('Стартові демо-дані оновлено');
      });
    }

    // Task Form (Create + Edit)
    const taskForm = document.getElementById('task-form');
    const dueInput = document.getElementById('task-due-input');
    dueInput.value = new Date().toISOString().slice(0, 10);

    document.getElementById('toggle-task-form-btn').addEventListener('click', () => {
      document.getElementById('task-edit-id').value = '';
      document.getElementById('task-form-heading').textContent = 'Нове завдання';
      taskForm.reset();
      dueInput.value = new Date().toISOString().slice(0, 10);
      taskForm.hidden = !taskForm.hidden;
      if (!taskForm.hidden) document.getElementById('task-title-input').focus();
    });

    document.getElementById('cancel-task-form-btn').addEventListener('click', () => {
      taskForm.hidden = true;
    });

    taskForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = document.getElementById('task-title-input').value.trim();
      if (!title) return;
      const editId = document.getElementById('task-edit-id').value;
      const payload = {
        title,
        subject: document.getElementById('task-subject-input').value,
        dueDate: document.getElementById('task-due-input').value,
        priority: document.getElementById('task-priority-input').value,
        pomodoros: Number(document.getElementById('task-pomodoros-input').value) || 1
      };

      if (editId) {
        const existing = state.tasks.find((t) => t.id === editId);
        if (existing) Object.assign(existing, payload);
        showToast('Завдання оновлено ✓');
      } else {
        state.tasks.unshift(Object.assign({ id: 't-' + Date.now(), done: false }, payload));
        showToast('Завдання додано у план!');
      }

      saveState();
      taskForm.reset();
      document.getElementById('task-edit-id').value = '';
      dueInput.value = new Date().toISOString().slice(0, 10);
      taskForm.hidden = true;
      renderAll();
    });

    // Task Filters
    document.getElementById('task-search-input').addEventListener('input', (e) => {
      taskSearchQuery = e.target.value;
      renderTasks();
    });
    document.getElementById('task-subject-filter').addEventListener('change', (e) => {
      taskFilterSubject = e.target.value;
      renderTasks();
    });
    document.querySelectorAll('.seg-btn[data-status]').forEach((btn) => {
      btn.addEventListener('click', () => {
        taskFilterStatus = btn.getAttribute('data-status');
        document.querySelectorAll('.seg-btn[data-status]').forEach((b) => b.classList.toggle('is-active', b === btn));
        renderTasks();
      });
    });

    // Delegated Task, Note, Quiz & MVP Swatch Actions
    document.getElementById('main-content').addEventListener('click', (e) => {
      // Task actions
      const row = e.target.closest('.task-row[data-task-id]');
      if (row) {
        const id = row.getAttribute('data-task-id');
        const actionBtn = e.target.closest('[data-action]');
        if (!actionBtn) return;
        const action = actionBtn.getAttribute('data-action');
        const task = state.tasks.find((t) => t.id === id);

        if (action === 'toggle-task' && task) {
          task.done = !task.done;
          saveState();
          renderAll();
          showToast(task.done ? 'Завдання виконано! Молодець ✓' : 'Завдання повернуто в роботу');
        } else if (action === 'delete-task') {
          state.tasks = state.tasks.filter((t) => t.id !== id);
          saveState();
          renderAll();
          showToast('Завдання видалено');
        } else if (action === 'edit-task' && task) {
          document.getElementById('task-edit-id').value = task.id;
          document.getElementById('task-form-heading').textContent = 'Редагувати завдання';
          document.getElementById('task-title-input').value = task.title;
          document.getElementById('task-subject-input').value = task.subject;
          document.getElementById('task-due-input').value = task.dueDate;
          document.getElementById('task-priority-input').value = task.priority || 'medium';
          document.getElementById('task-pomodoros-input').value = String(task.pomodoros || 1);
          taskForm.hidden = false;
          document.getElementById('task-title-input').focus();
        } else if (action === 'focus-task') {
          activeFocusTaskId = id;
          switchView('focus');
          showToast('Завдання прив’язано до фокус-таймера 🎯');
        }
        return;
      }

      // Note actions
      const noteCard = e.target.closest('.note-card[data-note-id]');
      if (noteCard) {
        const noteId = noteCard.getAttribute('data-note-id');
        const actionBtn = e.target.closest('[data-action]');
        if (!actionBtn) return;
        const action = actionBtn.getAttribute('data-action');
        const note = state.notes.find((n) => n.id === noteId);
        if (!note) return;

        if (action === 'pin-note') {
          note.pinned = !note.pinned;
          saveState();
          renderNotes();
          showToast(note.pinned ? 'Нотатку закріплено нагорі 📌' : 'Нотатку відкріплено');
        } else if (action === 'edit-note') {
          const noteForm = document.getElementById('note-form');
          document.getElementById('note-edit-id').value = note.id;
          document.getElementById('note-form-heading').textContent = 'Редагувати нотатку';
          document.getElementById('note-title-input').value = note.title;
          document.getElementById('note-subject-input').value = note.subject;
          document.getElementById('note-body-input').value = note.body;
          noteForm.hidden = false;
          document.getElementById('note-title-input').focus();
        } else if (action === 'copy-note') {
          copyToClipboard(`${note.title}\n${note.body}`, 'Конспект скопійовано у буфер 📋');
        } else if (action === 'note-to-card') {
          state.flashcards.unshift({
            id: 'fc-' + Date.now(),
            subject: note.subject,
            front: note.title,
            back: note.body.slice(0, 320),
            known: false,
            custom: true
          });
          saveState();
          renderDashboard();
          showToast('Нотатку перетворено на картку знань! 🗂️');
        } else if (action === 'delete-note') {
          state.notes = state.notes.filter((n) => n.id !== noteId);
          saveState();
          renderNotes();
          showToast('Нотатку видалено');
        }
        return;
      }

      // Quiz option click
      const quizOpt = e.target.closest('.quiz-opt-btn');
      if (quizOpt && !quizAnswered) {
        quizAnswered = true;
        quizTotal += 1;
        const isCorrect = quizOpt.getAttribute('data-correct') === '1';
        if (isCorrect) {
          quizScore += 1;
          quizOpt.classList.add('is-correct');
          if (quizCurrentCard) {
            quizCurrentCard.known = true;
            saveState();
          }
        } else {
          quizOpt.classList.add('is-wrong');
          document.querySelectorAll('.quiz-opt-btn[data-correct="1"]').forEach((b) => b.classList.add('is-correct'));
        }

        document.getElementById('quiz-score-val').textContent = `${quizScore} / ${quizTotal}`;
        const fb = document.getElementById('quiz-feedback-box');
        fb.hidden = false;
        fb.className = 'quiz-feedback ' + (isCorrect ? 'is-good' : 'is-retry');
        fb.textContent = isCorrect
          ? '🎉 Правильно! Картку позначено як засвоєну.'
          : '💡 Не зовсім — правильну відповідь підсвічено зеленим. Запам’ятай і рухайся далі!';
        document.getElementById('quiz-next-btn').hidden = false;
        renderDashboard();
        return;
      }

      // MVP color swatch copy
      const swatch = e.target.closest('[data-copy-hex]');
      if (swatch) {
        const hex = swatch.getAttribute('data-copy-hex');
        copyToClipboard(hex, `HEX-код ${hex} скопійовано!`);
      }
    });

    // Focus Timer Controls
    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mins = Number(btn.getAttribute('data-mins')) || 25;
        const mode = btn.getAttribute('data-mode') || 'focus';
        selectTimerPreset(mins, mode);
      });
    });

    document.getElementById('timer-start-btn').addEventListener('click', startOrPauseTimer);
    document.getElementById('timer-reset-btn').addEventListener('click', resetTimer);
    document.getElementById('timer-plus5-btn').addEventListener('click', () => {
      timerTotalSeconds += 5 * 60;
      timerRemainingSeconds += 5 * 60;
      updateTimerUI();
      showToast('Додано +5 хвилин до поточної сесії');
    });
    document.getElementById('timer-finish-btn').addEventListener('click', () => {
      if (timerElapsedSessionSeconds < 3) {
        showToast('Запусти таймер хоча б на кілька секунд, щоб зарахувати сесію');
        return;
      }
      const mins = Math.max(1, Math.round(timerElapsedSessionSeconds / 60));
      timerElapsedSessionSeconds = 0;
      resetTimer();
      logFocusMinutes(mins, true);
    });

    document.getElementById('focus-task-select').addEventListener('change', (e) => {
      activeFocusTaskId = e.target.value;
      updateActiveFocusTaskLabel();
    });

    document.getElementById('complete-linked-task-btn').addEventListener('click', () => {
      const task = state.tasks.find((t) => t.id === activeFocusTaskId);
      if (task) {
        task.done = true;
        activeFocusTaskId = '';
        saveState();
        renderAll();
        showToast('Прив’язане завдання виконано! 🎉');
      }
    });

    document.querySelectorAll('.sound-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-sound');
        document.querySelectorAll('.sound-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
        AmbientAudio.setMode(mode);
      });
    });

    document.getElementById('sound-volume-slider').addEventListener('input', (e) => {
      const pct = Number(e.target.value);
      document.getElementById('sound-volume-val').textContent = `${pct}%`;
      AmbientAudio.setVolume(pct / 100);
    });

    // Study Mode Switch (3D Cards vs Mini-Quiz)
    document.querySelectorAll('[data-study-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        studyMode = btn.getAttribute('data-study-mode');
        if (studyMode === 'quiz') {
          prepareNextQuizQuestion();
        }
        renderFlashcards();
      });
    });

    document.getElementById('quiz-next-btn').addEventListener('click', () => {
      prepareNextQuizQuestion();
    });

    // Flashcards Deck & Controls
    document.getElementById('cards-deck-pills').addEventListener('click', (e) => {
      const pill = e.target.closest('[data-deck]');
      if (!pill) return;
      cardDeckSubject = pill.getAttribute('data-deck');
      cardIndex = 0;
      cardFlipped = false;
      quizCurrentCard = null;
      renderFlashcards();
    });

    const flashcardEl = document.getElementById('flashcard-el');
    flashcardEl.addEventListener('click', () => {
      if (getFilteredCards().length === 0) return;
      cardFlipped = !cardFlipped;
      flashcardEl.classList.toggle('is-flipped', cardFlipped);
    });

    document.getElementById('fc-prev-btn').addEventListener('click', () => {
      cardIndex -= 1;
      cardFlipped = false;
      renderFlashcards();
    });
    document.getElementById('fc-next-btn').addEventListener('click', () => {
      cardIndex += 1;
      cardFlipped = false;
      renderFlashcards();
    });
    document.getElementById('fc-know-btn').addEventListener('click', () => {
      const cards = getFilteredCards();
      if (!cards[cardIndex]) return;
      cards[cardIndex].known = true;
      saveState();
      cardIndex += 1;
      cardFlipped = false;
      renderAll();
      showToast('Картку засвоєно ✓');
    });
    document.getElementById('fc-repeat-btn').addEventListener('click', () => {
      const cards = getFilteredCards();
      if (!cards[cardIndex]) return;
      cards[cardIndex].known = false;
      saveState();
      cardIndex += 1;
      cardFlipped = false;
      renderAll();
    });
    document.getElementById('fc-delete-btn').addEventListener('click', () => {
      const cards = getFilteredCards();
      const target = cards[cardIndex];
      if (!target || !target.custom) return;
      state.flashcards = state.flashcards.filter((c) => c.id !== target.id);
      saveState();
      cardFlipped = false;
      renderAll();
      showToast('Власну картку видалено');
    });

    document.getElementById('cards-shuffle-btn').addEventListener('click', () => {
      for (let i = state.flashcards.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [state.flashcards[i], state.flashcards[j]] = [state.flashcards[j], state.flashcards[i]];
      }
      cardIndex = 0;
      cardFlipped = false;
      if (studyMode === 'quiz') prepareNextQuizQuestion();
      renderFlashcards();
      showToast('Колоду карток перемішано 🔀');
    });

    const cardForm = document.getElementById('card-form');
    document.getElementById('toggle-card-form-btn').addEventListener('click', () => {
      cardForm.hidden = !cardForm.hidden;
      if (!cardForm.hidden) document.getElementById('card-front-input').focus();
    });
    document.getElementById('cancel-card-form-btn').addEventListener('click', () => {
      cardForm.hidden = true;
    });
    cardForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const front = document.getElementById('card-front-input').value.trim();
      const back = document.getElementById('card-back-input').value.trim();
      const subject = document.getElementById('card-subject-input').value;
      if (!front || !back) return;
      state.flashcards.unshift({
        id: 'fc-' + Date.now(),
        subject,
        front,
        back,
        known: false,
        custom: true
      });
      saveState();
      cardForm.reset();
      cardForm.hidden = true;
      cardDeckSubject = subject;
      studyMode = 'flip';
      cardIndex = 0;
      cardFlipped = false;
      renderAll();
      showToast('Нову картку додано у колоду!');
    });

    // Keyboard shortcuts in Flashcards flip view
    document.addEventListener('keydown', (e) => {
      if (activeView !== 'cards' || studyMode !== 'flip') return;
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (getFilteredCards().length > 0) {
          cardFlipped = !cardFlipped;
          flashcardEl.classList.toggle('is-flipped', cardFlipped);
        }
      } else if (e.code === 'ArrowRight') {
        cardIndex += 1;
        cardFlipped = false;
        renderFlashcards();
      } else if (e.code === 'ArrowLeft') {
        cardIndex -= 1;
        cardFlipped = false;
        renderFlashcards();
      }
    });

    // Notes Form (Create + Edit)
    const noteForm = document.getElementById('note-form');
    document.getElementById('toggle-note-form-btn').addEventListener('click', () => {
      document.getElementById('note-edit-id').value = '';
      document.getElementById('note-form-heading').textContent = 'Нова нотатка';
      noteForm.reset();
      noteForm.hidden = !noteForm.hidden;
      if (!noteForm.hidden) document.getElementById('note-title-input').focus();
    });
    document.getElementById('cancel-note-form-btn').addEventListener('click', () => {
      noteForm.hidden = true;
    });
    noteForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = document.getElementById('note-title-input').value.trim();
      const body = document.getElementById('note-body-input').value.trim();
      const subject = document.getElementById('note-subject-input').value;
      if (!title || !body) return;
      const editId = document.getElementById('note-edit-id').value;

      if (editId) {
        const existing = state.notes.find((n) => n.id === editId);
        if (existing) {
          existing.title = title;
          existing.subject = subject;
          existing.body = body;
          existing.updatedAt = new Date().toLocaleDateString('uk-UA');
        }
        showToast('Нотатку оновлено ✓');
      } else {
        state.notes.unshift({
          id: 'n-' + Date.now(),
          subject,
          title,
          body,
          pinned: false,
          updatedAt: new Date().toLocaleDateString('uk-UA')
        });
        showToast('Нотатку збережено!');
      }

      saveState();
      noteForm.reset();
      document.getElementById('note-edit-id').value = '';
      noteForm.hidden = true;
      renderNotes();
    });

    document.getElementById('note-search-input').addEventListener('input', (e) => {
      noteSearchQuery = e.target.value;
      renderNotes();
    });
    document.getElementById('note-subject-filter').addEventListener('change', (e) => {
      noteFilterSubject = e.target.value;
      renderNotes();
    });

    // Copy MVP
    document.getElementById('copy-mvp-btn').addEventListener('click', () => {
      copyToClipboard(buildMvpPlainText(), 'Весь текст MVP скопійовано у буфер обміну!');
    });
  }

  // Bootstrap
  initTheme();
  populateStaticControls();
  bindEvents();
  updateTimerUI();
  if (currentSession) {
    state = loadState();
    document.getElementById('auth-screen').hidden = true;
    document.getElementById('app-shell').hidden = false;
    renderAll();
  } else {
    document.getElementById('auth-screen').hidden = false;
    document.getElementById('app-shell').hidden = true;
  }
})();
