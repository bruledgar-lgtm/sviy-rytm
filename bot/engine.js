'use strict';

const { SUBJECTS, MOODS, FLASHCARDS, MVP_SUMMARY } = require('./content');

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function getSubject(id) {
  return SUBJECTS.find((s) => s.id === id) || { id: 'other', name: 'Загальне', short: 'Загальне', icon: '📌' };
}

function mainReplyKeyboard(webAppUrl) {
  const rows = [
    [{ text: '📋 Завдання' }, { text: '⏱️ Фокус-таймер' }],
    [{ text: '🎯 Міні-тест' }, { text: '📊 Мій прогрес' }],
    [{ text: '⚡ Настрій дня' }, { text: '⭐ Паспорт MVP' }]
  ];
  if (webAppUrl && webAppUrl.startsWith('https://')) {
    rows.push([{ text: '🌐 Відкрити вебзастосунок', web_app: { url: webAppUrl } }]);
  }
  return {
    keyboard: rows,
    resize_keyboard: true,
    is_persistent: true
  };
}

function createBotEngine({ api, store, webAppUrl = '' }) {
  // Map<chatId, { timeoutId, endsAt, label, creditMins }>
  const activeTimers = new Map();

  async function safeCall(method, payload) {
    try {
      return await api(method, payload);
    } catch (err) {
      console.error(`[BotEngine] Помилка ${method}:`, err.message);
      return null;
    }
  }

  function sendText(chatId, text, extra = {}) {
    return safeCall('sendMessage', {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: extra.reply_markup || mainReplyKeyboard(webAppUrl)
    });
  }

  async function sendWelcome(chatId, firstName) {
    const user = store.getUser(chatId);
    user.pendingAction = null;
    store.save();

    const name = firstName ? `, ${escapeHtml(firstName)}` : '';
    const moodObj = MOODS[user.mood] || MOODS.calm;

    const inlineRows = [
      [
        { text: '⚡ Повний заряду', callback_data: 'mood:energetic' },
        { text: '🌿 Спокійний темп', callback_data: 'mood:calm' },
        { text: '☁️ Втомлений', callback_data: 'mood:tired' }
      ],
      [
        { text: '📋 Мої завдання', callback_data: 'nav:tasks' },
        { text: '⏱️ Запустити фокус', callback_data: 'nav:focus' }
      ],
      [{ text: '🎯 Пройти міні-тест', callback_data: 'nav:quiz' }]
    ];

    if (webAppUrl && webAppUrl.startsWith('https://')) {
      inlineRows.push([{ text: '🌐 Відкрити веб «СвійРитм»', web_app: { url: webAppUrl } }]);
    }

    await sendText(
      chatId,
      [
        `👋 Вітаю${name}! Я <b>СвійРитм</b> — твій навчальний помічник для 7–11 класів.`,
        '',
        `Твій поточний ритм: <b>${moodObj.emoji} ${moodObj.label}</b>`,
        `⏱️ Фокус сьогодні: <b>${user.focusMinutes} хв</b> • 🔥 Серія: <b>${user.streakDays} дн.</b>`,
        '',
        'Обери свій стан зараз або скористайся меню нижче:'
      ].join('\n'),
      { reply_markup: mainReplyKeyboard(webAppUrl) }
    );

    await safeCall('sendMessage', {
      chat_id: chatId,
      text: '✨ <b>Швидкі дії:</b>',
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: inlineRows }
    });
  }

  function buildTasksView(user) {
    const pending = user.tasks.filter((t) => !t.done);
    const lines = [
      `📋 <b>Домашні завдання</b> (активних: ${pending.length} із ${user.tasks.length})`,
      ''
    ];

    if (user.tasks.length === 0) {
      lines.push('Список порожній! Натисни «➕ Додати завдання».');
    } else {
      user.tasks.forEach((t, idx) => {
        const s = getSubject(t.subject);
        const mark = t.done ? '✅' : '⬜';
        const title = t.done ? `<s>${escapeHtml(t.title)}</s>` : escapeHtml(t.title);
        lines.push(`${idx + 1}. ${mark} ${s.icon} <b>${escapeHtml(s.short)}</b>: ${title}`);
      });
    }

    const inlineKeyboard = user.tasks.slice(0, 6).map((t, idx) => [
      {
        text: `${t.done ? '↩️ Повернути' : '✅ Виконано'} #${idx + 1}`,
        callback_data: `task:toggle:${t.id}`
      },
      {
        text: `🗑️ Видалити #${idx + 1}`,
        callback_data: `task:del:${t.id}`
      }
    ]);
    inlineKeyboard.push([{ text: '➕ Додати завдання', callback_data: 'task:add' }]);

    return {
      text: lines.join('\n'),
      reply_markup: { inline_keyboard: inlineKeyboard }
    };
  }

  async function sendTasks(chatId) {
    const user = store.getUser(chatId);
    const view = buildTasksView(user);
    return safeCall('sendMessage', {
      chat_id: chatId,
      text: view.text,
      parse_mode: 'HTML',
      reply_markup: view.reply_markup
    });
  }

  async function sendSubjectPickerForAdd(chatId) {
    const rows = [];
    for (let i = 0; i < SUBJECTS.length; i += 2) {
      const pair = SUBJECTS.slice(i, i + 2).map((s) => ({
        text: `${s.icon} ${s.short}`,
        callback_data: `task:subj:${s.id}`
      }));
      rows.push(pair);
    }
    rows.push([{ text: '❌ Скасувати', callback_data: 'task:cancel' }]);

    await safeCall('sendMessage', {
      chat_id: chatId,
      text: '📚 <b>Крок 1/2:</b> Обери предмет для нового завдання:',
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: rows }
    });
  }

  function buildFocusView(chatId) {
    const active = activeTimers.get(String(chatId));
    let statusLine = 'Зараз таймер не запущено. Обери тривалість сесії:';
    if (active) {
      const secsLeft = Math.max(0, Math.round((active.endsAt - Date.now()) / 1000));
      const m = Math.floor(secsLeft / 60);
      const s = secsLeft % 60;
      statusLine = `⏳ Зараз триває: <b>${escapeHtml(active.label)}</b> (залишилось ${m} хв ${s} с)`;
    }

    const keyboard = [
      [
        { text: '🌿 25 хв (Класика)', callback_data: 'focus:start:25' },
        { text: '🔥 50 хв (Глибокий)', callback_data: 'focus:start:50' }
      ],
      [
        { text: '☁️ 15 хв (Легкий)', callback_data: 'focus:start:15' },
        { text: '☕ 5 хв (Перерва)', callback_data: 'focus:start:break5' }
      ],
      [{ text: '⚡ 10 сек (Швидке демо)', callback_data: 'focus:start:demo' }]
    ];

    if (active) {
      keyboard.push([{ text: '⏹️ Зупинити таймер', callback_data: 'focus:stop' }]);
    }

    return {
      text: `⏱️ <b>Фокус-студія Помодоро</b>\n\n${statusLine}\n\nКоли час завершиться, я сам надішлю сповіщення і зарахую хвилини!`,
      reply_markup: { inline_keyboard: keyboard }
    };
  }

  async function sendFocusMenu(chatId) {
    const view = buildFocusView(chatId);
    return safeCall('sendMessage', {
      chat_id: chatId,
      text: view.text,
      parse_mode: 'HTML',
      reply_markup: view.reply_markup
    });
  }

  function startFocusTimer(chatId, preset) {
    const key = String(chatId);
    const prev = activeTimers.get(key);
    if (prev) {
      clearTimeout(prev.timeoutId);
      activeTimers.delete(key);
    }

    let durationMs = 25 * 60 * 1000;
    let creditMins = 25;
    let label = 'Класичний фокус (25 хв)';
    let isBreak = false;

    if (preset === '50') {
      durationMs = 50 * 60 * 1000;
      creditMins = 50;
      label = 'Глибокий фокус (50 хв)';
    } else if (preset === '15') {
      durationMs = 15 * 60 * 1000;
      creditMins = 15;
      label = 'Легкий старт (15 хв)';
    } else if (preset === 'break5') {
      durationMs = 5 * 60 * 1000;
      creditMins = 0;
      label = 'Перерва (5 хв)';
      isBreak = true;
    } else if (preset === 'demo') {
      durationMs = 10 * 1000;
      creditMins = 1;
      label = 'Демо-сесія (10 сек)';
    }

    const timeoutId = setTimeout(async () => {
      activeTimers.delete(key);
      try {
        const user = store.getUser(key);
        if (!isBreak && creditMins > 0) {
          user.focusMinutes += creditMins;
          user.completedSessions += 1;
          store.save();
        }
        const msg = isBreak
          ? '☕ <b>Перерва завершилась!</b> Повертаймось до навчання у своєму ритмі.'
          : `🎉 <b>Сесію «${escapeHtml(label)}» завершено!</b>\n+${creditMins} хв додано до прогресу. Всього сьогодні: <b>${user.focusMinutes} хв</b>.`;

        await sendText(key, msg);
      } catch (err) {
        console.error('[BotEngine] Помилка завершення таймера:', err.message);
      }
    }, durationMs);

    if (typeof timeoutId.unref === 'function') {
      timeoutId.unref();
    }

    activeTimers.set(key, {
      timeoutId,
      endsAt: Date.now() + durationMs,
      label,
      creditMins
    });

    return { label, durationMs };
  }

  async function sendQuizSubjectMenu(chatId) {
    const rows = [
      [{ text: '🎲 Усі предмети', callback_data: 'quiz:subj:all' }],
      [
        { text: '✍️ Укр. мова', callback_data: 'quiz:subj:ukr' },
        { text: '📐 Математика', callback_data: 'quiz:subj:math' }
      ],
      [
        { text: '🏛️ Історія', callback_data: 'quiz:subj:hist' },
        { text: '🌍 English', callback_data: 'quiz:subj:eng' }
      ]
    ];

    await safeCall('sendMessage', {
      chat_id: chatId,
      text: '🎯 <b>Міні-тест «СвійРитм»</b>\nОбери предмет для швидкої перевірки знань:',
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: rows }
    });
  }

  async function sendQuizQuestion(chatId, subjectFilter = 'all') {
    const user = store.getUser(chatId);
    const pool =
      subjectFilter === 'all'
        ? FLASHCARDS
        : FLASHCARDS.filter((c) => c.subject === subjectFilter);

    const sourcePool = pool.length > 0 ? pool : FLASHCARDS;
    const chosen = sourcePool[Math.floor(Math.random() * sourcePool.length)];
    const subj = getSubject(chosen.subject);

    const sameSubj = FLASHCARDS.filter((c) => c.id !== chosen.id && c.subject === chosen.subject);
    const otherSubj = FLASHCARDS.filter((c) => c.id !== chosen.id && c.subject !== chosen.subject);
    const distractors = [...sameSubj, ...otherSubj]
      .sort(() => Math.random() - 0.5)
      .slice(0, 3)
      .map((c) => ({ text: c.back, correct: false }));

    const options = [{ text: chosen.back, correct: true }, ...distractors].sort(() => Math.random() - 0.5);
    const correctIndex = options.findIndex((o) => o.correct);

    user.activeQuiz = {
      subjectFilter,
      correctIndex,
      correctText: chosen.back
    };
    store.save();

    const optLines = options.map((o, idx) => `<b>${idx + 1}.</b> ${escapeHtml(o.text)}`).join('\n');
    const inlineRows = [
      options.map((_, idx) => ({
        text: `${idx + 1}`,
        callback_data: `quiz:ans:${idx}`
      })),
      [{ text: '🔄 Змінити предмет', callback_data: 'nav:quiz' }]
    ];

    await safeCall('sendMessage', {
      chat_id: chatId,
      text: [
        `🎯 ${subj.icon} <b>${escapeHtml(subj.name)}</b>  •  Рахунок: ${user.quizCorrect}/${user.quizTotal}`,
        '',
        `❓ <b>${escapeHtml(chosen.front)}</b>`,
        '',
        optLines
      ].join('\n'),
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: inlineRows }
    });
  }

  async function sendMoodPicker(chatId) {
    await safeCall('sendMessage', {
      chat_id: chatId,
      text: '⚡ <b>Як ти почуваєшся зараз?</b>\nЯ підлаштую рекомендацію та тривалість фокусу під твій стан:',
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [{ text: '⚡ Повний заряду (50 хв)', callback_data: 'mood:energetic' }],
          [{ text: '🌿 Спокійний темп (25 хв)', callback_data: 'mood:calm' }],
          [{ text: '☁️ Трохи втомлений (15 хв)', callback_data: 'mood:tired' }]
        ]
      }
    });
  }

  async function sendStats(chatId) {
    const user = store.getUser(chatId);
    const totalTasks = user.tasks.length;
    const doneTasks = user.tasks.filter((t) => t.done).length;
    const quizPct = user.quizTotal > 0 ? Math.round((user.quizCorrect / user.quizTotal) * 100) : 0;
    const active = activeTimers.get(String(chatId));
    const moodObj = MOODS[user.mood] || MOODS.calm;

    await sendText(
      chatId,
      [
        '📊 <b>Твій прогрес у «СвійРитм»</b>',
        '',
        `✅ Виконано завдань: <b>${doneTasks} із ${totalTasks}</b>`,
        `⏱️ Фокус сьогодні: <b>${user.focusMinutes} хв</b> (сесій: ${user.completedSessions})`,
        `🎯 Міні-тест: <b>${user.quizCorrect}/${user.quizTotal}</b> (${quizPct}% точних відповідей)`,
        `🔥 Серія стабільності: <b>${user.streakDays} дн. поспіль</b>`,
        `🎭 Поточний ритм: ${moodObj.emoji} <b>${moodObj.label}</b>`,
        active ? `⏳ Активний таймер: <b>${escapeHtml(active.label)}</b>` : '💤 Активного таймера зараз немає'
      ].join('\n')
    );
  }

  async function handleTextMessage(msg) {
    const chatId = msg.chat.id;
    const text = (msg.text || '').trim();
    const user = store.getUser(chatId);

    // Handle guided task creation step
    if (user.pendingAction && user.pendingAction.type === 'await_task_title' && !text.startsWith('/')) {
      const subjectId = user.pendingAction.subject || 'ukr';
      const subj = getSubject(subjectId);
      user.tasks.unshift({
        id: 't-' + Date.now(),
        title: text.slice(0, 140),
        subject: subjectId,
        done: false
      });
      user.pendingAction = null;
      store.save();

      await sendText(chatId, `✅ Додано у ${subj.icon} <b>${escapeHtml(subj.name)}</b>:\n«${escapeHtml(text)}»`);
      await sendTasks(chatId);
      return;
    }

    if (text === '/start' || text === '/menu' || text === '/help') {
      await sendWelcome(chatId, msg.from && msg.from.first_name);
      return;
    }
    if (text === '/tasks' || text === '📋 Завдання') {
      await sendTasks(chatId);
      return;
    }
    if (text === '/add') {
      await sendSubjectPickerForAdd(chatId);
      return;
    }
    if (text === '/focus' || text === '⏱️ Фокус-таймер') {
      await sendFocusMenu(chatId);
      return;
    }
    if (text === '/quiz' || text === '🎯 Міні-тест') {
      await sendQuizSubjectMenu(chatId);
      return;
    }
    if (text === '/stats' || text === '📊 Мій прогрес') {
      await sendStats(chatId);
      return;
    }
    if (text === '⚡ Настрій дня') {
      await sendMoodPicker(chatId);
      return;
    }
    if (text === '/mvp' || text === '⭐ Паспорт MVP') {
      await sendText(chatId, MVP_SUMMARY);
      return;
    }

    await sendText(
      chatId,
      'Я розумію команди меню нижче 👇\nСпробуй натиснути <b>📋 Завдання</b>, <b>⏱️ Фокус-таймер</b> або <b>🎯 Міні-тест</b>.'
    );
  }

  async function handleCallbackQuery(cq) {
    const chatId = cq.message && cq.message.chat && cq.message.chat.id;
    const msgId = cq.message && cq.message.message_id;
    const data = cq.data || '';

    await safeCall('answerCallbackQuery', { callback_query_id: cq.id });
    if (!chatId) return;

    const user = store.getUser(chatId);

    if (data === 'nav:tasks') {
      await sendTasks(chatId);
      return;
    }
    if (data === 'nav:focus') {
      await sendFocusMenu(chatId);
      return;
    }
    if (data === 'nav:quiz') {
      await sendQuizSubjectMenu(chatId);
      return;
    }

    if (data.startsWith('mood:')) {
      const moodId = data.split(':')[1];
      const mood = MOODS[moodId] || MOODS.calm;
      user.mood = mood.id;
      store.save();
      await safeCall('sendMessage', {
        chat_id: chatId,
        text: `${mood.emoji} <b>${mood.label}</b>\n\n${mood.tip}`,
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [{ text: `▶ Запустити фокус на ${mood.recommendedMins} хв`, callback_data: `focus:start:${mood.recommendedMins}` }]
          ]
        }
      });
      return;
    }

    if (data === 'task:add') {
      await sendSubjectPickerForAdd(chatId);
      return;
    }
    if (data === 'task:cancel') {
      user.pendingAction = null;
      store.save();
      await sendText(chatId, 'Додавання завдання скасовано.');
      return;
    }
    if (data.startsWith('task:subj:')) {
      const subjId = data.split(':')[2];
      const subj = getSubject(subjId);
      user.pendingAction = { type: 'await_task_title', subject: subjId };
      store.save();
      await sendText(
        chatId,
        `✍️ <b>Крок 2/2 (${subj.icon} ${escapeHtml(subj.name)}):</b>\nНапиши текст завдання одним повідомленням:`
      );
      return;
    }
    if (data.startsWith('task:toggle:')) {
      const taskId = data.slice('task:toggle:'.length);
      const task = user.tasks.find((t) => t.id === taskId);
      if (task) {
        task.done = !task.done;
        store.save();
      }
      const view = buildTasksView(user);
      await safeCall('editMessageText', {
        chat_id: chatId,
        message_id: msgId,
        text: view.text,
        parse_mode: 'HTML',
        reply_markup: view.reply_markup
      });
      return;
    }
    if (data.startsWith('task:del:')) {
      const taskId = data.slice('task:del:'.length);
      user.tasks = user.tasks.filter((t) => t.id !== taskId);
      store.save();
      const view = buildTasksView(user);
      await safeCall('editMessageText', {
        chat_id: chatId,
        message_id: msgId,
        text: view.text,
        parse_mode: 'HTML',
        reply_markup: view.reply_markup
      });
      return;
    }

    if (data.startsWith('focus:start:')) {
      const preset = data.split(':')[2];
      const info = startFocusTimer(chatId, preset);
      await sendText(
        chatId,
        `⏱️ Запущено: <b>${escapeHtml(info.label)}</b>!\nСконцентруйся — я напишу тобі, щойно час вийде.`
      );
      return;
    }
    if (data === 'focus:stop') {
      const key = String(chatId);
      const active = activeTimers.get(key);
      if (active) {
        clearTimeout(active.timeoutId);
        activeTimers.delete(key);
      }
      await sendText(chatId, '⏹️ Таймер зупинено.');
      return;
    }

    if (data.startsWith('quiz:subj:')) {
      const subj = data.split(':')[2];
      await sendQuizQuestion(chatId, subj);
      return;
    }
    if (data.startsWith('quiz:ans:')) {
      const chosenIdx = Number(data.split(':')[2]);
      const quiz = user.activeQuiz;
      if (!quiz) {
        await sendQuizQuestion(chatId, 'all');
        return;
      }
      user.quizTotal += 1;
      const isCorrect = chosenIdx === quiz.correctIndex;
      if (isCorrect) user.quizCorrect += 1;
      const subjFilter = quiz.subjectFilter || 'all';
      user.activeQuiz = null;
      store.save();

      const replyText = isCorrect
        ? `🎉 <b>Правильно!</b>\nРахунок: <b>${user.quizCorrect}/${user.quizTotal}</b>`
        : `💡 <b>Майже!</b> Правильна відповідь:\n<i>${escapeHtml(quiz.correctText)}</i>\n\nРахунок: <b>${user.quizCorrect}/${user.quizTotal}</b>`;

      await safeCall('sendMessage', {
        chat_id: chatId,
        text: replyText,
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [[{ text: '➡️ Наступне запитання', callback_data: `quiz:subj:${subjFilter}` }]]
        }
      });
    }
  }

  async function processUpdate(update) {
    if (!update || typeof update !== 'object') return;
    if (update.message) {
      await handleTextMessage(update.message);
    } else if (update.callback_query) {
      await handleCallbackQuery(update.callback_query);
    }
  }

  function clearAllTimers() {
    for (const entry of activeTimers.values()) {
      clearTimeout(entry.timeoutId);
    }
    activeTimers.clear();
  }

  return {
    processUpdate,
    getActiveTimerCount: () => activeTimers.size,
    clearAllTimers
  };
}

module.exports = {
  createBotEngine,
  escapeHtml
};
