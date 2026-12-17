'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { BOT_COMMANDS } = require('./content');
const { BotStore } = require('./store');
const { createBotEngine } = require('./engine');

const ROOT_DIR = path.resolve(__dirname, '..');

function loadEnvFile(envPath) {
  try {
    if (!fs.existsSync(envPath)) return;
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (process.env[key] === undefined || process.env[key] === '') {
        process.env[key] = val;
      }
    }
  } catch (err) {
    console.warn('[Server] Помилка читання .env:', err.message);
  }
}

loadEnvFile(path.join(ROOT_DIR, '.env'));

const ALLOWED_STATIC_FILES = new Map([
  ['/', 'index.html'],
  ['/index.html', 'index.html'],
  ['/styles.css', 'styles.css'],
  ['/data.js', 'data.js'],
  ['/app.js', 'app.js'],
  ['/MVP_ПРОЄКТУ.md', 'MVP_ПРОЄКТУ.md'],
  ['/MVP_%D0%9F%D0%A0%D0%9E%D0%84%D0%9A%D0%A2%D0%A3.md', 'MVP_ПРОЄКТУ.md']
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

function createTelegramApi(token) {
  return async function callTelegram(method, payload = {}, timeoutMs = 45000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      const json = await res.json();
      if (!json.ok) {
        const err = new Error(json.description || `Telegram API error ${json.error_code}`);
        err.errorCode = json.error_code;
        throw err;
      }
      return json.result;
    } finally {
      clearTimeout(timer);
    }
  };
}

function createAppServer(options = {}) {
  const port = options.port !== undefined ? options.port : Number(process.env.PORT || 8765);
  const host = options.host || '0.0.0.0';
  const botToken = options.botToken !== undefined ? options.botToken : (process.env.BOT_TOKEN || '').trim();
  const webAppUrl = options.webAppUrl !== undefined ? options.webAppUrl : (process.env.WEBAPP_URL || '').trim();
  const keepAliveUrl =
    options.keepAliveUrl !== undefined
      ? options.keepAliveUrl
      : (process.env.KEEP_ALIVE_URL || process.env.RENDER_EXTERNAL_URL || '').trim();

  const store = new BotStore(options.storePath);
  const api = botToken ? createTelegramApi(botToken) : async () => null;
  const engine = createBotEngine({ api, store, webAppUrl });

  const runtimeState = {
    startedAt: Date.now(),
    botConnected: false,
    botUsername: null,
    lastPollError: null,
    stopping: false,
    keepAliveTimer: null
  };

  const server = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];

    if (urlPath === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(
        JSON.stringify({
          status: 'ok',
          service: 'sviy-rytm',
          botConnected: runtimeState.botConnected,
          botUsername: runtimeState.botUsername,
          uptimeSeconds: Math.round((Date.now() - runtimeState.startedAt) / 1000),
          usersCount: store.getUsersCount(),
          activeTimers: engine.getActiveTimerCount()
        })
      );
      return;
    }

    if (urlPath === '/ping') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('pong');
      return;
    }

    const mappedFile = ALLOWED_STATIC_FILES.get(urlPath);
    if (!mappedFile) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }

    const fullPath = path.join(ROOT_DIR, mappedFile);
    fs.readFile(fullPath, (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('File not found');
        return;
      }
      const ext = path.extname(mappedFile);
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-store'
      });
      res.end(data);
    });
  });

  async function startPollingLoop() {
    if (!botToken) {
      console.log('[Bot] BOT_TOKEN не задано — вебзастосунок працює, Telegram-бот очікує токен у файлі .env');
      return;
    }

    try {
      await api('deleteWebhook', { drop_pending_updates: false }, 15000);
      const me = await api('getMe', {}, 15000);
      runtimeState.botConnected = true;
      runtimeState.botUsername = me.username;
      await api('setMyCommands', { commands: BOT_COMMANDS }, 15000);
      console.log(`[Bot] Підключено до Telegram як @${me.username} (24/7 Long Polling)`);
    } catch (err) {
      runtimeState.botConnected = false;
      runtimeState.lastPollError = err.message;
      console.error('[Bot] Помилка ініціалізації токена:', err.message);
      setTimeout(() => {
        if (!runtimeState.stopping) startPollingLoop();
      }, 10000);
      return;
    }

    let offset = 0;
    let backoffMs = 2000;

    while (!runtimeState.stopping) {
      try {
        const updates = await api(
          'getUpdates',
          { offset, timeout: 30, allowed_updates: ['message', 'callback_query'] },
          45000
        );
        backoffMs = 2000;
        runtimeState.botConnected = true;
        runtimeState.lastPollError = null;

        if (Array.isArray(updates)) {
          for (const upd of updates) {
            offset = upd.update_id + 1;
            await engine.processUpdate(upd);
          }
        }
      } catch (err) {
        runtimeState.lastPollError = err.message;
        if (err.errorCode === 409) {
          console.error('[Bot] 409 Conflict: схоже, запущено ще одну копію бота з цим токеном! Пауза 15с...');
          backoffMs = 15000;
        } else {
          console.warn(`[Bot] Мережевий збій polling (${err.message}). Повтор через ${backoffMs / 1000}с...`);
        }
        await new Promise((r) => setTimeout(r, backoffMs));
        backoffMs = Math.min(backoffMs * 2, 30000);
      }
    }
  }

  function startKeepAlive() {
    if (!keepAliveUrl || !keepAliveUrl.startsWith('http')) return;
    const target = keepAliveUrl.endsWith('/ping') || keepAliveUrl.endsWith('/health')
      ? keepAliveUrl
      : `${keepAliveUrl.replace(/\/$/, '')}/ping`;

    runtimeState.keepAliveTimer = setInterval(async () => {
      try {
        await fetch(target);
      } catch (_) {}
    }, 9 * 60 * 1000);

    if (typeof runtimeState.keepAliveTimer.unref === 'function') {
      runtimeState.keepAliveTimer.unref();
    }
    console.log(`[Anti-Sleep] Самопінг увімкнено кожні 9 хв -> ${target}`);
  }

  function start() {
    return new Promise((resolve) => {
      server.listen(port, host, () => {
        const addr = server.address();
        const actualPort = typeof addr === 'object' && addr ? addr.port : port;
        console.log(`[Server] «СвійРитм» запущено на http://127.0.0.1:${actualPort} (health: /health)`);
        if (options.enablePolling !== false) {
          startPollingLoop();
        }
        startKeepAlive();
        resolve({ port: actualPort });
      });
    });
  }

  function stop() {
    runtimeState.stopping = true;
    if (runtimeState.keepAliveTimer) {
      clearInterval(runtimeState.keepAliveTimer);
      runtimeState.keepAliveTimer = null;
    }
    engine.clearAllTimers();
    return new Promise((resolve) => {
      server.close(() => resolve());
    });
  }

  return { server, engine, store, start, stop };
}

if (require.main === module) {
  process.on('uncaughtException', (err) => {
    console.error('[Anti-Crash] uncaughtException:', err);
  });
  process.on('unhandledRejection', (reason) => {
    console.error('[Anti-Crash] unhandledRejection:', reason);
  });

  const app = createAppServer();
  app.start();

  const shutdown = async () => {
    console.log('\n[Server] Завершення роботи...');
    await app.stop();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = {
  createAppServer
};
