(function () {
  'use strict';

  const SUBJECTS = [
    { id: 'ukr', name: 'Українська мова', short: 'Укр. мова', color: '#4F6EF7', bg: '#EEF2FF', icon: 'feather' },
    { id: 'math', name: 'Математика', short: 'Математика', color: '#F48C42', bg: '#FFF3E8', icon: 'calculator' },
    { id: 'hist', name: 'Історія України', short: 'Історія', color: '#20A47B', bg: '#E8FAF3', icon: 'landmark' },
    { id: 'eng', name: 'Англійська мова', short: 'Англійська', color: '#845EF7', bg: '#F3EEFF', icon: 'globe' },
    { id: 'phys', name: 'Фізика', short: 'Фізика', color: '#159EC9', bg: '#E7F7FC', icon: 'atom' },
    { id: 'inf', name: 'Інформатика', short: 'ІТ / Код', color: '#EC5990', bg: '#FDEEF4', icon: 'code' },
    { id: 'lit', name: 'Література', short: 'Література', color: '#69A825', bg: '#F1F9E8', icon: 'book' }
  ];

  const MOODS = [
    {
      id: 'energetic',
      icon: 'bolt',
      label: 'Повний заряд',
      tip: 'Чудовий час для найскладнішого предмета! Спробуй глибоку сесію 50 хв або закрий завдання з високим пріоритетом.',
      recommendedMins: 50,
      actionLabel: 'Фокус 50 хв'
    },
    {
      id: 'calm',
      icon: 'leaf',
      label: 'Спокійний темп',
      tip: 'Ідеальний баланс: працюй класичними блоками по 25 хв із короткими перервами та закріпи тему картками знань.',
      recommendedMins: 25,
      actionLabel: 'Фокус 25 хв'
    },
    {
      id: 'tired',
      icon: 'cloud',
      label: 'Трохи втомлений',
      tip: 'Почни без тиску! Увімкни легкий спринт на 15 хв під звук м’якого дощу — найважче лише почати.',
      recommendedMins: 15,
      actionLabel: 'Легкі 15 хв'
    }
  ];

  const TASK_TEMPLATES = [
    { label: 'Задачі з математики', title: 'Розв’язати домашні задачі за новою темою', subject: 'math', priority: 'high', pomodoros: 2 },
    { label: 'Вправа з укр. мови', title: 'Виконати письмову вправу та повторити правило', subject: 'ukr', priority: 'medium', pomodoros: 1 },
    { label: 'Слова з англійської', title: 'Вивчити 15 нових слів і скласти речення', subject: 'eng', priority: 'medium', pomodoros: 1 },
    { label: 'Підготовка до тесту', title: 'Повторити конспект і дати перед самостійною', subject: 'hist', priority: 'high', pomodoros: 2 }
  ];

  function isoOffset(daysOffset) {
    const d = new Date();
    d.setDate(d.getDate() + daysOffset);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function ukDateOffset(daysOffset) {
    const d = new Date();
    d.setDate(d.getDate() + daysOffset);
    return d.toLocaleDateString('uk-UA');
  }

  function createInitialState() {
    return {
      mood: 'calm',
      dailyGoalMinutes: 60,
      selectedDayIndex: 6,
      completedPomodorosToday: 2,
      tasks: [
        {
          id: 't-1',
          title: 'Повторити правопис префіксів з-, с-, роз-, без-',
          subject: 'ukr',
          dueDate: isoOffset(0),
          priority: 'high',
          pomodoros: 1,
          done: false
        },
        {
          id: 't-2',
          title: 'Розв’язати №245–249 (квадратні рівняння та дискримінант)',
          subject: 'math',
          dueDate: isoOffset(0),
          priority: 'high',
          pomodoros: 2,
          done: false
        },
        {
          id: 't-3',
          title: 'Скласти хронологічну таблицю: Козацька доба',
          subject: 'hist',
          dueDate: isoOffset(1),
          priority: 'medium',
          pomodoros: 2,
          done: false
        },
        {
          id: 't-4',
          title: 'Написати коротке есе про свій навчальний день (120 слів)',
          subject: 'eng',
          dueDate: isoOffset(2),
          priority: 'medium',
          pomodoros: 1,
          done: false
        },
        {
          id: 't-5',
          title: 'Оформити висновок до лабораторної роботи №4: Закон Ома',
          subject: 'phys',
          dueDate: isoOffset(3),
          priority: 'low',
          pomodoros: 1,
          done: false
        },
        {
          id: 't-6',
          title: 'Підготувати демонстрацію шкільного вебпроєкту «СвійРитм»',
          subject: 'inf',
          dueDate: isoOffset(0),
          priority: 'high',
          pomodoros: 2,
          done: true
        }
      ],
      flashcards: [
        {
          id: 'fc-1',
          subject: 'ukr',
          front: 'Коли пишемо префікс с-, а коли з-?',
          back: 'Префікс с- пишемо перед літерами к, п, т, ф, х (мнемоніка: кафе «Птах»). В інших випадках — з-.',
          known: true,
          custom: false
        },
        {
          id: 'fc-2',
          subject: 'ukr',
          front: 'Що таке фразеологізм?',
          back: 'Стійке неподільне словосполучення, яке має єдине переносне значення (наприклад: «пекти раків»).',
          known: false,
          custom: false
        },
        {
          id: 'fc-3',
          subject: 'ukr',
          front: 'Правило «дев’ятки» для іншомовних слів',
          back: 'Після д, т, з, с, ц, ч, ш, ж, р перед наступним приголосним пишемо літеру И (система, цифра, режим).',
          known: false,
          custom: false
        },
        {
          id: 'fc-4',
          subject: 'ukr',
          front: 'Скільки відмінків має іменник в українській мові?',
          back: 'Сім відмінків: називний, родовий, давальний, знахідний, орудний, місцевий та кличний.',
          known: true,
          custom: false
        },
        {
          id: 'fc-5',
          subject: 'math',
          front: 'Формула дискримінанта рівняння ax² + bx + c = 0',
          back: 'D = b² − 4ac. Якщо D > 0 — два корені; D = 0 — один корінь; D < 0 — дійсних коренів немає.',
          known: true,
          custom: false
        },
        {
          id: 'fc-6',
          subject: 'math',
          front: 'Теорема Вієта для зведеного рівняння x² + px + q = 0',
          back: 'Сума коренів x₁ + x₂ = −p, а їхній добуток x₁ · x₂ = q.',
          known: false,
          custom: false
        },
        {
          id: 'fc-7',
          subject: 'math',
          front: 'Формула різниці квадратів a² − b²',
          back: 'a² − b² = (a − b)(a + b).',
          known: true,
          custom: false
        },
        {
          id: 'fc-8',
          subject: 'math',
          front: 'Чому дорівнює сума внутрішніх кутів трикутника?',
          back: 'Завжди 180°.',
          known: true,
          custom: false
        },
        {
          id: 'fc-9',
          subject: 'hist',
          front: 'Яка ключова подія відбулася у 988 році?',
          back: 'Запровадження християнства як державної релігії Київської Русі князем Володимиром Великим.',
          known: true,
          custom: false
        },
        {
          id: 'fc-10',
          subject: 'hist',
          front: '1648 рік в історії України — початок якої події?',
          back: 'Національно-визвольної війни українського народу під проводом Богдана Хмельницького.',
          known: false,
          custom: false
        },
        {
          id: 'fc-11',
          subject: 'hist',
          front: 'Коли проголошено Акт незалежності України?',
          back: '24 серпня 1991 року.',
          known: true,
          custom: false
        },
        {
          id: 'fc-12',
          subject: 'hist',
          front: 'Хто уклав Конституцію прав і вольностей Війська Запорозького 1710 р.?',
          back: 'Гетьман Пилип Орлик.',
          known: false,
          custom: false
        },
        {
          id: 'fc-13',
          subject: 'eng',
          front: 'Коли вживається час Present Perfect?',
          back: 'Коли дія відбулася в минулому, але її результат важливий зараз (формула: have/has + V₃).',
          known: false,
          custom: false
        },
        {
          id: 'fc-14',
          subject: 'eng',
          front: 'Різниця між дієсловами "make" та "do"',
          back: 'Make — створювати результат (make a project); Do — виконувати дію чи завдання (do homework).',
          known: true,
          custom: false
        },
        {
          id: 'fc-15',
          subject: 'eng',
          front: 'Що означає вислів "to keep track of"?',
          back: 'Відстежувати прогрес, вести облік, тримати під контролем.',
          known: false,
          custom: false
        },
        {
          id: 'fc-16',
          subject: 'eng',
          front: 'Формула умовного речення Second Conditional',
          back: 'If + Past Simple, would + інфінітив без to (описує уявну ситуацію в теперішньому).',
          known: false,
          custom: false
        }
      ],
      notes: [
        {
          id: 'n-1',
          subject: 'math',
          title: 'Формули скороченого множення',
          body: '(a + b)² = a² + 2ab + b²\n(a − b)² = a² − 2ab + b²\na² − b² = (a − b)(a + b)\n(a + b)³ = a³ + 3a²b + 3ab² + b³',
          pinned: true,
          updatedAt: ukDateOffset(0)
        },
        {
          id: 'n-2',
          subject: 'ukr',
          title: 'Спрощення у групах приголосних',
          body: 'Пишемо без літери т/д: тижневий, чесний, радісний, проїзний.\nЗапам’ятай винятки: зап’ястний, кістлявий, пестливий, хвастливий, шістнадцять.',
          pinned: true,
          updatedAt: ukDateOffset(-1)
        },
        {
          id: 'n-3',
          subject: 'phys',
          title: 'Закон Ома та потужність струму',
          body: 'Сила струму: I = U / R (Ампери)\nЕлектрична потужність: P = U · I = I² · R (Вати)\nРобота струму: A = U · I · t (Джоулі)',
          pinned: false,
          updatedAt: ukDateOffset(-2)
        },
        {
          id: 'n-4',
          subject: 'hist',
          title: 'Ключові дати для підготовки',
          body: '1569 — Люблінська унія\n1648 — Жовті Води, Корсунь, Пилявці\n1918 — Бій під Крутами\n1991 — Проголошення незалежності України',
          pinned: false,
          updatedAt: ukDateOffset(-3)
        }
      ],
      weekMinutes: [30, 45, 25, 65, 50, 35, 35],
      todayFocusMinutes: 35,
      streakDays: 6
    };
  }

  const MVP_SPEC = {
    name: 'СвійРитм',
    tagline: 'Світлий інтерактивний навчальний простір для школярів 7–11 класів',
    logoStory:
      'Авторський знак «Книга-Хвиля» поєднує три символи: розгорнуті сторінки зошита (знання), пружну хвилю пульсу (власний комфортний темп без вигорання) та теплу персикову іскру над хвилею (момент осяяння й фокусу).',
    problem:
      'Школярі 7–11 класів часто гублять домашні завдання серед шкільних чатів і зошитів, відкладають підготовку до контрольних та НМТ на останній вечір і постійно відволікаються на телефон. Мета проєкту — об’єднати в одному легкому та приємному вебзастосунку планування завдань, адаптивний таймер фокусу, картки з міні-тестом, нотатки й живу статистику.',
    audience:
      'Учні 7–11 класів (12–17 років), які щодня працюють із домашніми завданнями, готуються до контрольних чи НМТ і хочуть навчатися спокійно й системно (а також студенти молодших курсів).',
    design:
      'Повітряний світлий Airy Bento UI: пастельне світле тло «Сонячна порцеляна», чисті білі картки з м’яким світінням, авторська ілюстративна айдентика, зрозумілі інтерактивні підказки, мікроанімації та адаптація під ноутбук, планшет і телефон.',
    colors: [
      { hex: '#FAFBFD', name: 'Сонячна порцеляна', role: 'Світлий повітряний фон' },
      { hex: '#FFFFFF', name: 'Чиста хмаринка', role: 'Поверхня карток (рамка #E6ECF5)' },
      { hex: '#4F6EF7', name: 'Ясний волошковий', role: 'Головний акцент і хвиля ритму' },
      { hex: '#20A47B', name: 'Свіжа м’ята', role: 'Успіх, прогрес і засвоєння' },
      { hex: '#F48C42', name: 'Персиковий промінь', role: 'Іскра фокусу, дедлайни, перерва' },
      { hex: '#222B45', name: 'Сапфіровий графіт', role: 'М’який контрастний текст' }
    ],
    features: [
      {
        title: '1. Трекер завдань зі швидкими шаблонами',
        desc: 'Додавання в 1 клік із шаблонів, редагування, оцінка часу в Помодоро, фільтри, шкала виконання та запуск фокусу прямо із завдання.'
      },
      {
        title: '2. Фокус-студія Помодоро з живим звуком',
        desc: 'Режими 25/50/15 хв і перерва, лічильник сесій, живий еквалайзер звуків («М’який дощ», «Лісовий вітер», «Теплий шум») і завершення завдання з таймера.'
      },
      {
        title: '3. Картки знань + Інтерактивний Міні-тест',
        desc: '3D-переворот карток зі шкільних предметів ТА режим вікторини з 4 варіантами відповіді й миттєвою перевіркою.'
      },
      {
        title: '4. Розумні шкільні нотатки',
        desc: 'Кольорові маркери предметів, редагування, копіювання конспекту, закріплення та перетворення нотатки на флеш-картку в 1 клік.'
      },
      {
        title: '5. Жива панель «Сьогодні» + Паспорт MVP',
        desc: 'Адаптація ритму під настрій учня, вибір денної цілі (30/60/90 хв), інтерактивний 7-денний графік і готовий паспорт бренду та MVP.'
      }
    ]
  };

  window.SVIY_RYTM_DATA = {
    SUBJECTS,
    MOODS,
    TASK_TEMPLATES,
    MVP_SPEC,
    createInitialState
  };
})();
