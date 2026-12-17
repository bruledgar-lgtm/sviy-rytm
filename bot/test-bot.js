'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { BotStore } = require('./store');
const { createBotEngine } = require('./engine');
const { createAppServer } = require('./server');

async function runTests() {
  const tempStorePath = path.join(os.tmpdir(), `sviy-rytm-test-${Date.now()}.json`);
  const calls = [];
  const mockApi = async (method, payload) => {
    calls.push({ method, payload });
    return { message_id: calls.length };
  };

  const store = new BotStore(tempStorePath);
  const engine = createBotEngine({ api: mockApi, store, webAppUrl: 'https://example.com' });
  const chatId = 100500;

  try {
    // 1. /start
    await engine.processUpdate({
      update_id: 1,
      message: { chat: { id: chatId }, from: { first_name: 'Олексій' }, text: '/start' }
    });
    assert(calls.some((c) => c.method === 'sendMessage' && c.payload.text.includes('СвійРитм')), 'Welcome message expected');

    // 2. Mood callback
    await engine.processUpdate({
      update_id: 2,
      callback_query: { id: 'cq-1', message: { chat: { id: chatId }, message_id: 1 }, data: 'mood:energetic' }
    });
    assert.strictEqual(store.getUser(chatId).mood, 'energetic', 'Mood should update to energetic');
    assert(calls.some((c) => c.method === 'answerCallbackQuery' && c.payload.callback_query_id === 'cq-1'), 'Callback should be answered');

    // 3. Guided task add flow
    await engine.processUpdate({
      update_id: 3,
      callback_query: { id: 'cq-2', message: { chat: { id: chatId }, message_id: 2 }, data: 'task:subj:math' }
    });
    await engine.processUpdate({
      update_id: 4,
      message: { chat: { id: chatId }, text: 'Розв’язати рівняння <тест>' }
    });
    const addedTask = store.getUser(chatId).tasks[0];
    assert.strictEqual(addedTask.subject, 'math');
    assert(addedTask.title.includes('рівняння'), 'New task should be saved');

    // 4. Toggle task done
    await engine.processUpdate({
      update_id: 5,
      callback_query: { id: 'cq-3', message: { chat: { id: chatId }, message_id: 3 }, data: `task:toggle:${addedTask.id}` }
    });
    assert.strictEqual(store.getUser(chatId).tasks[0].done, true, 'Task should toggle done');

    // 5. Focus timer start & stop
    await engine.processUpdate({
      update_id: 6,
      callback_query: { id: 'cq-4', message: { chat: { id: chatId }, message_id: 4 }, data: 'focus:start:25' }
    });
    assert.strictEqual(engine.getActiveTimerCount(), 1, 'Timer should be active');
    await engine.processUpdate({
      update_id: 7,
      callback_query: { id: 'cq-5', message: { chat: { id: chatId }, message_id: 5 }, data: 'focus:stop' }
    });
    assert.strictEqual(engine.getActiveTimerCount(), 0, 'Timer should stop');

    // 6. Quiz flow
    await engine.processUpdate({
      update_id: 8,
      callback_query: { id: 'cq-6', message: { chat: { id: chatId }, message_id: 6 }, data: 'quiz:subj:all' }
    });
    const quizState = store.getUser(chatId).activeQuiz;
    assert(quizState && typeof quizState.correctIndex === 'number', 'Active quiz should be stored');
    await engine.processUpdate({
      update_id: 9,
      callback_query: { id: 'cq-7', message: { chat: { id: chatId }, message_id: 7 }, data: `quiz:ans:${quizState.correctIndex}` }
    });
    assert.strictEqual(store.getUser(chatId).quizCorrect, 1, 'Quiz score should increment on correct answer');

    // 7. Stats & MVP
    await engine.processUpdate({
      update_id: 10,
      message: { chat: { id: chatId }, text: '/stats' }
    });
    await engine.processUpdate({
      update_id: 11,
      message: { chat: { id: chatId }, text: '/mvp' }
    });
    assert(calls.some((c) => c.method === 'sendMessage' && c.payload.text.includes('MVP проєкту')), 'MVP summary should be sent');

    // 8. HTTP Server + Health + Security checks
    const app = createAppServer({ port: 0, host: '127.0.0.1', botToken: '', enablePolling: false, storePath: tempStorePath });
    const { port } = await app.start();
    try {
      const healthRes = await fetch(`http://127.0.0.1:${port}/health`);
      assert.strictEqual(healthRes.status, 200);
      const healthJson = await healthRes.json();
      assert.strictEqual(healthJson.status, 'ok');

      const pingRes = await fetch(`http://127.0.0.1:${port}/ping`);
      assert.strictEqual(pingRes.status, 200);
      assert.strictEqual(await pingRes.text(), 'pong');

      const homeRes = await fetch(`http://127.0.0.1:${port}/`);
      assert.strictEqual(homeRes.status, 200);
      const homeHtml = await homeRes.text();
      assert(homeHtml.includes('СвійРитм'), 'Web app should be served on /');

      // Ensure sensitive files cannot be fetched over HTTP
      const envRes = await fetch(`http://127.0.0.1:${port}/.env`);
      assert.strictEqual(envRes.status, 404);
      const botSrcRes = await fetch(`http://127.0.0.1:${port}/bot/server.js`);
      assert.strictEqual(botSrcRes.status, 404);
    } finally {
      await app.stop();
    }

    console.log('✅ Усі 8 тестів Telegram-бота «СвійРитм» та HTTP-сервера пройшли успішно!');
  } finally {
    engine.clearAllTimers();
    if (fs.existsSync(tempStorePath)) fs.unlinkSync(tempStorePath);
    if (fs.existsSync(`${tempStorePath}.tmp`)) fs.unlinkSync(`${tempStorePath}.tmp`);
  }
}

runTests().catch((err) => {
  console.error('❌ Тест провалився:', err);
  process.exit(1);
});
