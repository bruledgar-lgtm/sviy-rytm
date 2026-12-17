// SviyRytm Telegram Bot — 24/7 Serverless Cloudflare Worker (Webhook + KV + Cron)
const SUBJECTS = [
  { id: 'ukr', name: 'Українська мова', short: 'Укр. мова', icon: '✍️' },
  { id: 'math', name: 'Математика', short: 'Математика', icon: '📐' },
  { id: 'hist', name: 'Історія України', short: 'Історія', icon: '🏛️' },
  { id: 'eng', name: 'Англійська мова', short: 'Англійська', icon: '🌍' },
  { id: 'phys', name: 'Фізика', short: 'Фізика', icon: '⚡' },
  { id: 'inf', name: 'Інформатика', short: 'ІТ / Код', icon: '💻' },
  { id: 'lit', name: 'Література', short: 'Література', icon: '📖' }
];

const MOODS = {
  energetic: {
    id: 'energetic',
    emoji: '⚡',
    label: 'Повний заряд',
    tip: 'Чудовий час для найскладнішого предмета! Спробуй глибоку сесію 50 хв або закрий пріоритетне завдання.',
    recommendedMins: 50
  },
  calm: {
    id: 'calm',
    emoji: '🌿',
    label: 'Спокійний темп',
    tip: 'Ідеальний баланс: працюй класичними блоками по 25 хв із перервами та закріпи знання в міні-тесті.',
    recommendedMins: 25
  },
  tired: {
    id: 'tired',
    emoji: '☁️',
    label: 'Трохи втомлений',
    tip: 'Почни без тиску! Увімкни легкий спринт на 15 хв — найважче лише почати.',
    recommendedMins: 15
  }
};

const FLASHCARDS = [
  { id: 'fc-1', subject: 'ukr', front: 'Коли пишемо префікс с-, а коли з-?', back: 'Префікс с- пишемо перед к, п, т, ф, х (кафе «Птах»). В інших випадках — з-.' },
  { id: 'fc-2', subject: 'ukr', front: 'Що таке фразеологізм?', back: 'Стійке неподільне словосполучення, яке має єдине переносне значення.' },
  { id: 'fc-3', subject: 'ukr', front: 'Правило «дев’ятки» для іншомовних слів', back: 'Після д, т, з, с, ц, ч, ш, ж, р перед приголосним пишемо И (система, цифра).' },
  { id: 'fc-4', subject: 'ukr', front: 'Скільки відмінків має іменник в українській мові?', back: 'Сім: називний, родовий, давальний, знахідний, орудний, місцевий, кличний.' },
  { id: 'fc-5', subject: 'math', front: 'Формула дискримінанта рівняння ax² + bx + c = 0', back: 'D = b² − 4ac.' },
  { id: 'fc-6', subject: 'math', front: 'Теорема Вієта для рівняння x² + px + q = 0', back: 'x₁ + x₂ = −p, а добуток x₁ · x₂ = q.' },
  { id: 'fc-7', subject: 'math', front: 'Формула різниці квадратів a² − b²', back: 'a² − b² = (a − b)(a + b).' },
  { id: 'fc-8', subject: 'math', front: 'Чому дорівнює сума внутрішніх кутів трикутника?', back: 'Завжди 180°.' },
  { id: 'fc-9', subject: 'hist', front: 'Яка ключова подія відбулася у 988 році?', back: 'Хрещення Русі князем Володимиром Великим.' },
  { id: 'fc-10', subject: 'hist', front: '1648 рік в історії України — початок якої події?', back: 'Національно-визвольної війни під проводом Богдана Хмельницького.' },
  { id: 'fc-11', subject: 'hist', front: 'Коли проголошено Акт незалежності України?', back: '24 серпня 1991 року.' },
  { id: 'fc-12', subject: 'hist', front: 'Хто уклав Конституцію 1710 року?', back: 'Гетьман Пилип Орлик.' },
  { id: 'fc-13', subject: 'eng', front: 'Коли вживається час Present Perfect?', back: 'Коли дія відбулася в минулому, але результат важливий зараз (have/has + V₃).' },
  { id: 'fc-14', subject: 'eng', front: 'Різниця між "make" та "do"', back: 'Make — створювати щось нове; Do — виконувати дію чи завдання.' },
  { id: 'fc-15', subject: 'eng', front: 'Що означає вислів "to keep track of"?', back: 'Відстежувати прогрес, вести облік, тримати під контролем.' },
  { id: 'fc-16', subject: 'eng', front: 'Формула умовного речення Second Conditional', back: 'If + Past Simple, would + інфінітив без to.' }
];

const MVP_SUMMARY = [
  '⭐ <b>MVP проєкту «СвійРитм»</b>',
  '',
  '<b>1. Назва:</b> СвійРитм — інтерактивний навчальний простір для школярів.',
  '<b>2. Ціль / проблема:</b> Школярі 7–11 класів гублять домашні завдання в чатах, відкладають підготовку до контрольних і НМТ та відволікаються на телефон. Застосунок і бот об’єднують усе в одному ритмі.',
  '<b>3. Цільова аудиторія:</b> Учні 7–11 класів (12–17 років) та студенти молодших курсів.',
  '<b>4. Дизайн:</b> Airy Bento UI + авторський логотип «Книга-Хвиля».',
  '<b>5. Кольори:</b> #FAFBFD (Порцеляна), #FFFFFF (Хмаринка), #4F6EF7 (Волошковий), #20A47B (М’ята), #F48C42 (Персик), #222B45 (Графіт).',
  '<b>6. П’ять функцій:</b>\n• Трекер завдань із шаблонами\n• Фокус-таймер Помодоро\n• Картки знань + Міні-тест\n• Розумні нотатки\n• Панель прогресу + Паспорт MVP'
].join('\n');

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function getSubject(id) {
  return SUBJECTS.find((s) => s.id === id) || { id: 'other', name: 'Загальне', short: 'Загальне', icon: '📌' };
}

function defaultUser(chatId) {
  return {
    chatId: String(chatId),
    mood: 'calm',
    focusMinutes: 35,
    streakDays: 6,
    completedSessions: 2,
    quizCorrect: 0,
    quizTotal: 0,
    pendingAction: null,
    activeQuiz: null,
    tasks: [
      { id: 't-1', title: 'Повторити правопис префіксів з-, с-, роз-, без-', subject: 'ukr', done: false },
      { id: 't-2', title: 'Розв’язати №245–249 (квадратні рівняння)', subject: 'math', done: false },
      { id: 't-3', title: 'Скласти хронологічну таблицю: Козацька доба', subject: 'hist', done: false },
      { id: 't-4', title: 'Підготувати демонстрацію проєкту «СвійРитм»', subject: 'inf', done: true }
    ]
  };
}

async function getUser(env, chatId) {
  const key = `user:${chatId}`;
  const raw = await env.BOT_KV.get(key);
  if (raw) {
    try {
      return JSON.parse(raw);
    } catch (_) {}
  }
  const fresh = defaultUser(chatId);
  await env.BOT_KV.put(key, JSON.stringify(fresh));
  return fresh;
}

async function saveUser(env, user) {
  await env.BOT_KV.put(`user:${user.chatId}`, JSON.stringify(user));
}

async function callTelegram(env, method, payload = {}) {
  const res = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const json = await res.json();
  if (!json.ok) {
    console.log(JSON.stringify({ level: 'error', method, error: json.description || res.status }));
  }
  return json.result;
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
  return { keyboard: rows, resize_keyboard: true, is_persistent: true };
}

function buildTasksView(user) {
  const pending = user.tasks.filter((t) => !t.done);
  const lines = [`📋 <b>Домашні завдання</b> (активних: ${pending.length} із ${user.tasks.length})`, ''];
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
    { text: `${t.done ? '↩️ Повернути' : '✅ Виконано'} #${idx + 1}`, callback_data: `task:toggle:${t.id}` },
    { text: `🗑️ Видалити #${idx + 1}`, callback_data: `task:del:${t.id}` }
  ]);
  inlineKeyboard.push([{ text: '➕ Додати завдання', callback_data: 'task:add' }]);
  return { text: lines.join('\n'), reply_markup: { inline_keyboard: inlineKeyboard } };
}

async function sendWelcome(env, chatId, firstName) {
  const user = await getUser(env, chatId);
  user.pendingAction = null;
  await saveUser(env, user);

  const name = firstName ? `, ${escapeHtml(firstName)}` : '';
  const moodObj = MOODS[user.mood] || MOODS.calm;
  const webAppUrl = env.WEBAPP_URL || '';

  await callTelegram(env, 'sendMessage', {
    chat_id: chatId,
    text: [
      `👋 Вітаю${name}! Я <b>СвійРитм</b> — твій навчальний помічник для 7–11 класів.`,
      '',
      `Твій поточний ритм: <b>${moodObj.emoji} ${moodObj.label}</b>`,
      `⏱️ Фокус сьогодні: <b>${user.focusMinutes} хв</b> • 🔥 Серія: <b>${user.streakDays} дн.</b>`,
      '',
      'Обери свій стан зараз або скористайся меню нижче:'
    ].join('\n'),
    parse_mode: 'HTML',
    reply_markup: mainReplyKeyboard(webAppUrl)
  });

  const inlineRows = [
    [
      { text: '⚡ Повний заряд', callback_data: 'mood:energetic' },
      { text: '🌿 Спокійний темп', callback_data: 'mood:calm' },
      { text: '☁️ Втомлений', callback_data: 'mood:tired' }
    ],
    [
      { text: '📋 Мої завдання', callback_data: 'nav:tasks' },
      { text: '⏱️ Запустити фокус', callback_data: 'nav:focus' }
    ],
    [{ text: '🎯 Пройти міні-тест', callback_data: 'nav:quiz' }]
  ];
  if (webAppUrl.startsWith('https://')) {
    inlineRows.push([{ text: '🌐 Відкрити веб «СвійРитм»', web_app: { url: webAppUrl } }]);
  }

  await callTelegram(env, 'sendMessage', {
    chat_id: chatId,
    text: '✨ <b>Швидкі дії:</b>',
    parse_mode: 'HTML',
    reply_markup: { inline_keyboard: inlineRows }
  });
}

async function sendFocusMenu(env, chatId) {
  const rawTimer = await env.BOT_KV.get(`timer:${chatId}`);
  let statusLine = 'Зараз таймер не запущено. Обери тривалість сесії:';
  let active = null;
  if (rawTimer) {
    try {
      active = JSON.parse(rawTimer);
      if (active.endsAt > Date.now()) {
        const secsLeft = Math.max(0, Math.round((active.endsAt - Date.now()) / 1000));
        const m = Math.floor(secsLeft / 60);
        const s = secsLeft % 60;
        statusLine = `⏳ Зараз триває: <b>${escapeHtml(active.label)}</b> (залишилось ${m} хв ${s} с)`;
      } else {
        active = null;
      }
    } catch (_) {}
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

  await callTelegram(env, 'sendMessage', {
    chat_id: chatId,
    text: `⏱️ <b>Фокус-студія Помодоро</b>\n\n${statusLine}\n\nКоли час завершиться, я сам надішлю сповіщення і зарахую хвилини!`,
    parse_mode: 'HTML',
    reply_markup: { inline_keyboard: keyboard }
  });
}

async function completeTimerForChat(env, timerObj) {
  const user = await getUser(env, timerObj.chatId);
  if (!timerObj.isBreak && timerObj.creditMins > 0) {
    user.focusMinutes += timerObj.creditMins;
    user.completedSessions += 1;
    await saveUser(env, user);
  }
  await env.BOT_KV.delete(`timer:${timerObj.chatId}`);

  const msg = timerObj.isBreak
    ? '☕ <b>Перерва завершилась!</b> Повертаймось до навчання у своєму ритмі.'
    : `🎉 <b>Сесію «${escapeHtml(timerObj.label)}» завершено!</b>\n+${timerObj.creditMins} хв додано до прогресу. Всього сьогодні: <b>${user.focusMinutes} хв</b>.`;

  await callTelegram(env, 'sendMessage', {
    chat_id: timerObj.chatId,
    text: msg,
    parse_mode: 'HTML',
    reply_markup: mainReplyKeyboard(env.WEBAPP_URL || '')
  });
}

async function sendQuizQuestion(env, chatId, subjectFilter = 'all') {
  const user = await getUser(env, chatId);
  const pool = subjectFilter === 'all' ? FLASHCARDS : FLASHCARDS.filter((c) => c.subject === subjectFilter);
  const sourcePool = pool.length > 0 ? pool : FLASHCARDS;
  const chosen = sourcePool[Math.floor(Math.random() * sourcePool.length)];
  const subj = getSubject(chosen.subject);

  const sameSubj = FLASHCARDS.filter((c) => c.id !== chosen.id && c.subject === chosen.subject).sort(() => Math.random() - 0.5);
  const otherSubj = FLASHCARDS.filter((c) => c.id !== chosen.id && c.subject !== chosen.subject).sort(() => Math.random() - 0.5);
  const distractors = [...sameSubj.slice(0, 3), ...otherSubj].slice(0, 3).map((c) => ({ text: c.back, correct: false }));

  const options = [{ text: chosen.back, correct: true }, ...distractors].sort(() => Math.random() - 0.5);
  const correctIndex = options.findIndex((o) => o.correct);

  user.activeQuiz = { subjectFilter, correctIndex, correctText: chosen.back };
  await saveUser(env, user);

  const optLines = options.map((o, idx) => `<b>${idx + 1}.</b> ${escapeHtml(o.text)}`).join('\n');
  const inlineRows = [
    options.map((_, idx) => ({ text: `${idx + 1}`, callback_data: `quiz:ans:${idx}` })),
    [{ text: '🔄 Змінити предмет', callback_data: 'nav:quiz' }]
  ];

  await callTelegram(env, 'sendMessage', {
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

async function handleUpdate(env, ctx, update) {
  const webAppUrl = env.WEBAPP_URL || '';

  if (update.message) {
    const msg = update.message;
    const chatId = msg.chat.id;
    const text = (msg.text || '').trim();
    const user = await getUser(env, chatId);

    if (user.pendingAction && user.pendingAction.type === 'await_task_title' && !text.startsWith('/')) {
      const subjectId = user.pendingAction.subject || 'ukr';
      const subj = getSubject(subjectId);
      user.tasks.unshift({ id: `t-${Date.now()}`, title: text.slice(0, 140), subject: subjectId, done: false });
      user.pendingAction = null;
      await saveUser(env, user);

      await callTelegram(env, 'sendMessage', {
        chat_id: chatId,
        text: `✅ Додано у ${subj.icon} <b>${escapeHtml(subj.name)}</b>:\n«${escapeHtml(text)}»`,
        parse_mode: 'HTML',
        reply_markup: mainReplyKeyboard(webAppUrl)
      });
      const view = buildTasksView(user);
      await callTelegram(env, 'sendMessage', { chat_id: chatId, text: view.text, parse_mode: 'HTML', reply_markup: view.reply_markup });
      return;
    }

    if (text === '/start' || text === '/menu' || text === '/help') {
      await sendWelcome(env, chatId, msg.from && msg.from.first_name);
      return;
    }
    if (text === '/tasks' || text === '📋 Завдання') {
      const view = buildTasksView(user);
      await callTelegram(env, 'sendMessage', { chat_id: chatId, text: view.text, parse_mode: 'HTML', reply_markup: view.reply_markup });
      return;
    }
    if (text === '/add') {
      const rows = [];
      for (let i = 0; i < SUBJECTS.length; i += 2) {
        rows.push(SUBJECTS.slice(i, i + 2).map((s) => ({ text: `${s.icon} ${s.short}`, callback_data: `task:subj:${s.id}` })));
      }
      rows.push([{ text: '❌ Скасувати', callback_data: 'task:cancel' }]);
      await callTelegram(env, 'sendMessage', {
        chat_id: chatId,
        text: '📚 <b>Крок 1/2:</b> Обери предмет для нового завдання:',
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: rows }
      });
      return;
    }
    if (text === '/focus' || text === '⏱️ Фокус-таймер') {
      await sendFocusMenu(env, chatId);
      return;
    }
    if (text === '/quiz' || text === '🎯 Міні-тест') {
      await callTelegram(env, 'sendMessage', {
        chat_id: chatId,
        text: '🎯 <b>Міні-тест «СвійРитм»</b>\nОбери предмет для швидкої перевірки знань:',
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [{ text: '🎲 Усі предмети', callback_data: 'quiz:subj:all' }],
            [{ text: '✍️ Укр. мова', callback_data: 'quiz:subj:ukr' }, { text: '📐 Математика', callback_data: 'quiz:subj:math' }],
            [{ text: '🏛️ Історія', callback_data: 'quiz:subj:hist' }, { text: '🌍 Англійська', callback_data: 'quiz:subj:eng' }]
          ]
        }
      });
      return;
    }
    if (text === '/stats' || text === '📊 Мій прогрес') {
      const doneTasks = user.tasks.filter((t) => t.done).length;
      const quizPct = user.quizTotal > 0 ? Math.round((user.quizCorrect / user.quizTotal) * 100) : 0;
      const moodObj = MOODS[user.mood] || MOODS.calm;
      const rawTimer = await env.BOT_KV.get(`timer:${chatId}`);
      let timerLine = '💤 Активного таймера зараз немає';
      if (rawTimer) {
        try {
          const t = JSON.parse(rawTimer);
          if (t.endsAt > Date.now()) timerLine = `⏳ Активний таймер: <b>${escapeHtml(t.label)}</b>`;
        } catch (_) {}
      }
      await callTelegram(env, 'sendMessage', {
        chat_id: chatId,
        text: [
          '📊 <b>Твій прогрес у «СвійРитм»</b>',
          '',
          `✅ Виконано завдань: <b>${doneTasks} із ${user.tasks.length}</b>`,
          `⏱️ Фокус сьогодні: <b>${user.focusMinutes} хв</b> (сесій: ${user.completedSessions})`,
          `🎯 Міні-тест: <b>${user.quizCorrect}/${user.quizTotal}</b> (${quizPct}% точних відповідей)`,
          `🔥 Серія стабільності: <b>${user.streakDays} дн. поспіль</b>`,
          `🎭 Поточний ритм: ${moodObj.emoji} <b>${moodObj.label}</b>`,
          timerLine
        ].join('\n'),
        parse_mode: 'HTML',
        reply_markup: mainReplyKeyboard(webAppUrl)
      });
      return;
    }
    if (text === '⚡ Настрій дня') {
      await callTelegram(env, 'sendMessage', {
        chat_id: chatId,
        text: '⚡ <b>Як ти почуваєшся зараз?</b>\nЯ підлаштую рекомендацію та тривалість фокусу під твій стан:',
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [{ text: '⚡ Повний заряд (50 хв)', callback_data: 'mood:energetic' }],
            [{ text: '🌿 Спокійний темп (25 хв)', callback_data: 'mood:calm' }],
            [{ text: '☁️ Трохи втомлений (15 хв)', callback_data: 'mood:tired' }]
          ]
        }
      });
      return;
    }
    if (text === '/mvp' || text === '⭐ Паспорт MVP') {
      await callTelegram(env, 'sendMessage', {
        chat_id: chatId,
        text: MVP_SUMMARY,
        parse_mode: 'HTML',
        reply_markup: mainReplyKeyboard(webAppUrl)
      });
      return;
    }

    await callTelegram(env, 'sendMessage', {
      chat_id: chatId,
      text: 'Я розумію команди меню нижче 👇\nСпробуй натиснути <b>📋 Завдання</b>, <b>⏱️ Фокус-таймер</b> або <b>🎯 Міні-тест</b>.',
      parse_mode: 'HTML',
      reply_markup: mainReplyKeyboard(webAppUrl)
    });
    return;
  }

  if (update.callback_query) {
    const cq = update.callback_query;
    const chatId = cq.message && cq.message.chat && cq.message.chat.id;
    const msgId = cq.message && cq.message.message_id;
    const data = cq.data || '';

    await callTelegram(env, 'answerCallbackQuery', { callback_query_id: cq.id });
    if (!chatId) return;

    const user = await getUser(env, chatId);

    if (data === 'nav:tasks') {
      const view = buildTasksView(user);
      await callTelegram(env, 'sendMessage', { chat_id: chatId, text: view.text, parse_mode: 'HTML', reply_markup: view.reply_markup });
      return;
    }
    if (data === 'nav:focus') {
      await sendFocusMenu(env, chatId);
      return;
    }
    if (data === 'nav:quiz') {
      await callTelegram(env, 'sendMessage', {
        chat_id: chatId,
        text: '🎯 <b>Міні-тест «СвійРитм»</b>\nОбери предмет:',
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [{ text: '🎲 Усі предмети', callback_data: 'quiz:subj:all' }],
            [{ text: '✍️ Укр. мова', callback_data: 'quiz:subj:ukr' }, { text: '📐 Математика', callback_data: 'quiz:subj:math' }],
            [{ text: '🏛️ Історія', callback_data: 'quiz:subj:hist' }, { text: '🌍 Англійська', callback_data: 'quiz:subj:eng' }]
          ]
        }
      });
      return;
    }

    if (data.startsWith('mood:')) {
      const mood = MOODS[data.split(':')[1]] || MOODS.calm;
      user.mood = mood.id;
      await saveUser(env, user);
      await callTelegram(env, 'sendMessage', {
        chat_id: chatId,
        text: `${mood.emoji} <b>${mood.label}</b>\n\n${mood.tip}`,
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [[{ text: `▶ Запустити фокус на ${mood.recommendedMins} хв`, callback_data: `focus:start:${mood.recommendedMins}` }]]
        }
      });
      return;
    }

    if (data === 'task:add') {
      const rows = [];
      for (let i = 0; i < SUBJECTS.length; i += 2) {
        rows.push(SUBJECTS.slice(i, i + 2).map((s) => ({ text: `${s.icon} ${s.short}`, callback_data: `task:subj:${s.id}` })));
      }
      rows.push([{ text: '❌ Скасувати', callback_data: 'task:cancel' }]);
      await callTelegram(env, 'sendMessage', {
        chat_id: chatId,
        text: '📚 <b>Крок 1/2:</b> Обери предмет для нового завдання:',
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: rows }
      });
      return;
    }
    if (data === 'task:cancel') {
      user.pendingAction = null;
      await saveUser(env, user);
      await callTelegram(env, 'sendMessage', { chat_id: chatId, text: 'Додавання завдання скасовано.', reply_markup: mainReplyKeyboard(webAppUrl) });
      return;
    }
    if (data.startsWith('task:subj:')) {
      const subjId = data.split(':')[2];
      const subj = getSubject(subjId);
      user.pendingAction = { type: 'await_task_title', subject: subjId };
      await saveUser(env, user);
      await callTelegram(env, 'sendMessage', {
        chat_id: chatId,
        text: `✍️ <b>Крок 2/2 (${subj.icon} ${escapeHtml(subj.name)}):</b>\nНапиши текст завдання одним повідомленням:`,
        parse_mode: 'HTML'
      });
      return;
    }
    if (data.startsWith('task:toggle:')) {
      const taskId = data.slice('task:toggle:'.length);
      const task = user.tasks.find((t) => t.id === taskId);
      if (task) {
        task.done = !task.done;
        await saveUser(env, user);
      }
      const view = buildTasksView(user);
      await callTelegram(env, 'editMessageText', { chat_id: chatId, message_id: msgId, text: view.text, parse_mode: 'HTML', reply_markup: view.reply_markup });
      return;
    }
    if (data.startsWith('task:del:')) {
      const taskId = data.slice('task:del:'.length);
      user.tasks = user.tasks.filter((t) => t.id !== taskId);
      await saveUser(env, user);
      const view = buildTasksView(user);
      await callTelegram(env, 'editMessageText', { chat_id: chatId, message_id: msgId, text: view.text, parse_mode: 'HTML', reply_markup: view.reply_markup });
      return;
    }

    if (data.startsWith('focus:start:')) {
      const preset = data.split(':')[2];
      let durationMs = 25 * 60 * 1000;
      let creditMins = 25;
      let label = 'Класичний фокус (25 хв)';
      let isBreak = false;

      if (preset === '50') { durationMs = 50 * 60 * 1000; creditMins = 50; label = 'Глибокий фокус (50 хв)'; }
      else if (preset === '15') { durationMs = 15 * 60 * 1000; creditMins = 15; label = 'Легкий старт (15 хв)'; }
      else if (preset === 'break5') { durationMs = 5 * 60 * 1000; creditMins = 0; label = 'Перерва (5 хв)'; isBreak = true; }
      else if (preset === 'demo') { durationMs = 10 * 1000; creditMins = 1; label = 'Демо-сесія (10 сек)'; }

      const timerObj = { chatId: String(chatId), endsAt: Date.now() + durationMs, label, creditMins, isBreak };
      await env.BOT_KV.put(`timer:${chatId}`, JSON.stringify(timerObj));

      await callTelegram(env, 'sendMessage', {
        chat_id: chatId,
        text: `⏱️ Запущено: <b>${escapeHtml(label)}</b>!\nСконцентруйся — я напишу тобі, щойно час вийде.`,
        parse_mode: 'HTML',
        reply_markup: mainReplyKeyboard(webAppUrl)
      });

      if (preset === 'demo' && ctx && typeof ctx.waitUntil === 'function') {
        ctx.waitUntil(
          new Promise((r) => setTimeout(r, 10000)).then(async () => {
            const curRaw = await env.BOT_KV.get(`timer:${chatId}`);
            if (!curRaw) return;
            const cur = JSON.parse(curRaw);
            if (cur.endsAt === timerObj.endsAt) {
              await completeTimerForChat(env, cur);
            }
          })
        );
      }
      return;
    }

    if (data === 'focus:stop') {
      await env.BOT_KV.delete(`timer:${chatId}`);
      await callTelegram(env, 'sendMessage', {
        chat_id: chatId,
        text: '⏹️ Таймер зупинено.',
        reply_markup: mainReplyKeyboard(webAppUrl)
      });
      return;
    }

    if (data.startsWith('quiz:subj:')) {
      await sendQuizQuestion(env, chatId, data.split(':')[2]);
      return;
    }

    if (data.startsWith('quiz:ans:')) {
      const chosenIdx = Number(data.split(':')[2]);
      const quiz = user.activeQuiz;
      if (!quiz) {
        await sendQuizQuestion(env, chatId, 'all');
        return;
      }
      user.quizTotal += 1;
      const isCorrect = chosenIdx === quiz.correctIndex;
      if (isCorrect) user.quizCorrect += 1;
      const subjFilter = quiz.subjectFilter || 'all';
      user.activeQuiz = null;
      await saveUser(env, user);

      const replyText = isCorrect
        ? `🎉 <b>Правильно!</b>\nРахунок: <b>${user.quizCorrect}/${user.quizTotal}</b>`
        : `💡 <b>Майже!</b> Правильна відповідь:\n<i>${escapeHtml(quiz.correctText)}</i>\n\nРахунок: <b>${user.quizCorrect}/${user.quizTotal}</b>`;

      await callTelegram(env, 'sendMessage', {
        chat_id: chatId,
        text: replyText,
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [[{ text: '➡️ Наступне запитання', callback_data: `quiz:subj:${subjFilter}` }]] }
      });
    }
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) {
      return new Response(
        JSON.stringify({
          status: 'ok',
          service: 'sviy-rytm-bot',
          mode: 'cloudflare-worker-webhook',
          alwaysAwake: true,
          webAppUrl: env.WEBAPP_URL || ''
        }),
        { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
      );
    }

    if (request.method === 'POST' && url.pathname === '/webhook') {
      const secret = request.headers.get('X-Telegram-Bot-Api-Secret-Token');
      if (!env.WEBHOOK_SECRET || secret !== env.WEBHOOK_SECRET) {
        return new Response('Unauthorized', { status: 401 });
      }
      try {
        const update = await request.json();
        console.log(JSON.stringify({ level: 'info', event: 'webhook_update', updateId: update.update_id }));
        ctx.waitUntil(
          handleUpdate(env, ctx, update).catch((err) => {
            console.log(JSON.stringify({ level: 'error', event: 'handle_update', error: err.message }));
          })
        );
        return new Response('OK', { status: 200 });
      } catch (err) {
        return new Response('Bad Request', { status: 400 });
      }
    }

    return new Response('Not Found', { status: 404 });
  },

  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(
      (async () => {
        const listed = await env.BOT_KV.list({ prefix: 'timer:' });
        const now = Date.now();
        for (const key of listed.keys) {
          const raw = await env.BOT_KV.get(key.name);
          if (!raw) continue;
          try {
            const timerObj = JSON.parse(raw);
            if (timerObj.endsAt <= now) {
              await completeTimerForChat(env, timerObj);
            }
          } catch (_) {}
        }
      })()
    );
  }
};
