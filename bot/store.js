'use strict';

const fs = require('fs');
const path = require('path');

function createDefaultUser(chatId) {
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

class BotStore {
  constructor(filePath) {
    this.filePath = filePath || path.join(__dirname, 'bot-data.json');
    this.data = { users: {} };
    this.load();
  }

  load() {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && parsed.users) {
          this.data = parsed;
        }
      }
    } catch (err) {
      console.warn('[BotStore] Не вдалося прочитати файл стану, створюю новий:', err.message);
      this.data = { users: {} };
    }
  }

  save() {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.filePath);
    } catch (err) {
      console.error('[BotStore] Помилка збереження:', err.message);
    }
  }

  getUser(chatId) {
    const key = String(chatId);
    if (!this.data.users[key]) {
      this.data.users[key] = createDefaultUser(key);
      this.save();
    }
    return this.data.users[key];
  }

  getUsersCount() {
    return Object.keys(this.data.users).length;
  }
}

module.exports = {
  BotStore,
  createDefaultUser
};
