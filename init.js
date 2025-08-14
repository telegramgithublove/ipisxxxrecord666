const { Telegraf, Markup, Scenes, session } = require('telegraf');
const { databases, Query, ID } = require('./appwrite');
const { createSignupScenes } = require('./scenes');
const { showLatestAnketa } = require('./show');
require('dotenv').config({ path: process.env.ENV_FILE || '.env1' });

if (!process.env.BOT_TOKEN) {
  console.error('[init] Ошибка: BOT_TOKEN не найден! 😢');
  process.exit(1);
}
if (!process.env.APPWRITE_DATABASE_ID || !process.env.APPWRITE_APPOINTMENTS_COLLECTION_ID || !process.env.APPWRITE_USERS_COLLECTION_ID) {
  console.error('[init] Ошибка: Переменные Appwrite не найдены! 😢');
  process.exit(1);
}

const bot = new Telegraf(process.env.BOT_TOKEN);
console.log('[init] Бот инициализирован с токеном:', process.env.BOT_TOKEN.substring(0, 10) + '...');

// Проверка версии библиотеки appwrite
const appwrite = require('appwrite');
console.log('[init] Версия библиотеки appwrite:', appwrite.SDK_VERSION || 'Не определена');

// Проверка наличия Query
if (!Query) {
  console.error('[init] Ошибка: Query не определён в модуле ./appwrite');
  process.exit(1);
}

// Проверка подключения к Appwrite
databases.listDocuments(process.env.APPWRITE_DATABASE_ID, process.env.APPWRITE_APPOINTMENTS_COLLECTION_ID)
  .then(response => console.log('[init] Appwrite: APPOINTMENTS_COLLECTION, документов:', response.documents.length))
  .catch(error => {
    console.error('[init] Ошибка подключения к APPOINTMENTS_COLLECTION:', error);
    process.exit(1);
  });

databases.listDocuments(process.env.APPWRITE_DATABASE_ID, process.env.APPWRITE_USERS_COLLECTION_ID)
  .then(response => console.log('[init] Appwrite: USERS_COLLECTION, документов:', response.documents.length))
  .catch(error => {
    console.error('[init] Ошибка подключения к USERS_COLLECTION:', error);
    process.exit(1);
  });

// Глобальная функция для отображения главного меню
async function showMainMenu(ctx) {
  try {
    console.log(`[main_menu] Показ главного меню для telegram_id ${ctx.from.id}`);
    ctx.session = ctx.session || {};
    await ctx.reply('Главное меню 🏠', {
      reply_markup: {
        inline_keyboard: [
          [{ text: '📝 Записаться на собеседование', callback_data: 'sign_up' }],
          [{ text: '🔍 Просмотреть свою анкету', callback_data: 'view_last_anketa' }],
          [{ text: '🗑 Удалить анкету', callback_data: 'delete_anketa' }],
        ],
      },
    });
    if (ctx.scene) {
      ctx.scene.leave();
    }
  } catch (error) {
    console.error(`[main_menu] Ошибка для telegram_id ${ctx.from.id}:`, error);
    await ctx.reply('Ошибка, попробуйте позже. 😔', {
      reply_markup: {
        inline_keyboard: [
          [{ text: '📝 Записаться на собеседование', callback_data: 'sign_up' }],
          [{ text: '🔍 Просмотреть свою анкету', callback_data: 'view_last_anketa' }],
          [{ text: '🗑 Удалить анкету', callback_data: 'delete_anketa' }],
        ],
      },
    });
  }
}

// Глобальный обработчик кнопки "Вернуться в главное меню"
bot.action('back_to_main', async (ctx) => {
  try {
    console.log(`[back_to_main] Обработка для telegram_id ${ctx.from.id}`);
    await ctx.answerCbQuery();
    await showMainMenu(ctx);
  } catch (error) {
    console.error(`[back_to_main] Ошибка для telegram_id ${ctx.from.id}:`, error);
    await showMainMenu(ctx);
  }
});

// Обработчик кнопки "Просмотреть запись"
bot.action('view_last_appointment', async (ctx) => {
  try {
    console.log(`[view_last_appointment] Обработка для telegram_id ${ctx.from.id}`);
    await ctx.answerCbQuery();
    if (!ctx.scene) {
      console.error(`[view_last_appointment] Ошибка: ctx.scene не определён для telegram_id ${ctx.from.id}`);
      await showMainMenu(ctx);
      return;
    }
    await ctx.scene.enter('viewLastAppointment');
  } catch (error) {
    console.error(`[view_last_appointment] Ошибка для telegram_id ${ctx.from.id}:`, error);
    await showMainMenu(ctx);
  }
});

// Обработчик кнопки "Клиент"
bot.action(/accept_appointment_(.+)/, async (ctx) => {
  const documentId = ctx.match[1];
  try {
    await ctx.answerCbQuery();
    console.log(`[client] Обработка accept_appointment_${documentId} для telegram_id ${ctx.from.id}`);
    const MANAGER_ID = parseInt(process.env.MANAGER_ID, 10);
    if (ctx.from.id !== MANAGER_ID) {
      await ctx.reply('Доступ запрещён. 🚫', {
        reply_markup: {
          inline_keyboard: [
            [{ text: '📝 Записаться на собеседование', callback_data: 'sign_up' }],
            [{ text: '🔍 Просмотреть свою анкету', callback_data: 'view_last_anketa' }],
            [{ text: '🗑 Удалить анкету', callback_data: 'delete_anketa' }],
          ],
        },
      });
      return;
    }
    const document = await databases.getDocument(
      process.env.APPWRITE_DATABASE_ID,
      process.env.APPWRITE_APPOINTMENTS_COLLECTION_ID,
      documentId
    );
    if (!document) {
      console.error(`[client] Запись не найдена для documentId ${documentId}`);
      await ctx.reply('Запись не найдена.', {
        reply_markup: {
          inline_keyboard: [
            [{ text: '📝 Записаться на собеседование', callback_data: 'sign_up' }],
            [{ text: '🔍 Просмотреть свою анкету', callback_data: 'view_last_anketa' }],
            [{ text: '🗑 Удалить анкету', callback_data: 'delete_anketa' }],
          ],
        },
      });
      return;
    }
    const telegramId = document.telegram_id;
    const firstName = `${document.name || 'Не указано'} ${document.surname || ''}`.trim();
    if (telegramId) {
      await ctx.reply(`Приятного общения 😼 с ${firstName}`, {
        reply_markup: {
          inline_keyboard: [
            [{ text: 'Открыть чат с клиентом', url: `tg://user?id=${telegramId}` }],
            [{ text: 'Удалить запись', callback_data: `delete_appointment_${documentId}` }],
            [{ text: 'Вернуться в главное меню ⬅️', callback_data: 'back_to_main' }],
          ],
        },
      });
    } else {
      console.warn(`[client] telegram_id отсутствует для documentId ${documentId}`);
      await ctx.reply('Контакт пользователя отсутствует.', {
        reply_markup: {
          inline_keyboard: [
            [{ text: 'Удалить запись', callback_data: `delete_appointment_${documentId}` }],
            [{ text: 'Вернуться в главное меню ⬅️', callback_data: 'back_to_main' }],
          ],
        },
      });
    }
  } catch (error) {
    console.error(`[client] Ошибка для telegram_id ${ctx.from.id}:`, error);
    await showMainMenu(ctx);
  }
});

// Обработчик кнопки "Удалить запись"
bot.action(/delete_appointment_(.+)/, async (ctx) => {
  const documentId = ctx.match[1];
  try {
    await ctx.answerCbQuery();
    console.log(`[delete_appointment] Обработка delete_appointment_${documentId} для telegram_id ${ctx.from.id}`);
    const MANAGER_ID = parseInt(process.env.MANAGER_ID, 10);
    if (ctx.from.id !== MANAGER_ID) {
      await ctx.reply('Доступ запрещён. 🚫', {
        reply_markup: {
          inline_keyboard: [
            [{ text: '📝 Записаться на собеседование', callback_data: 'sign_up' }],
            [{ text: '🔍 Просмотреть свою анкету', callback_data: 'view_last_anketa' }],
            [{ text: '🗑 Удалить анкету', callback_data: 'delete_anketa' }],
          ],
        },
      });
      return;
    }
    const document = await databases.getDocument(
      process.env.APPWRITE_DATABASE_ID,
      process.env.APPWRITE_APPOINTMENTS_COLLECTION_ID,
      documentId
    );
    await databases.deleteDocument(
      process.env.APPWRITE_DATABASE_ID,
      process.env.APPWRITE_APPOINTMENTS_COLLECTION_ID,
      documentId
    );
    await ctx.reply('Запись удалена! 🗑️'); // Удалён reply_markup
    if (document.telegram_id) {
      await bot.telegram.sendMessage(
        document.telegram_id,
        `Запись (${document.appointmentDate} ${document.appointmentTime}) удалена менеджером. 🗑️`
      );
      console.log(`[delete_appointment] Уведомлен пользователь ID: ${document.telegram_id}`);
    }
  } catch (error) {
    console.error(`[delete_appointment] Ошибка для telegram_id ${ctx.from.id}:`, error);
    await showMainMenu(ctx);
  }
});

// Создание сцен
const signupScenes = createSignupScenes(bot);
console.log('[init] signupScenes:', signupScenes.map(scene => scene.id));
const allScenes = [...signupScenes];
allScenes.forEach((scene, index) => {
  if (!(scene instanceof Scenes.BaseScene)) {
    console.error(`[init] Ошибка: Сцена ${index} не BaseScene`, scene);
  } else {
    console.log(`[init] Сцена зарегистрирована: ${scene.id}`);
  }
});

// Инициализация Stage
const stage = new Scenes.Stage(allScenes);
if (!stage || typeof stage.middleware !== 'function') {
  console.error('[init] Ошибка: Сцены не инициализированы! 😢');
  process.exit(1);
}
bot.use(session());
bot.use(stage.middleware());
console.log('[init] Middleware подключён');

// Команда /start
bot.start(async (ctx) => {
  try {
    console.log(`[start] Команда /start от telegram_id ${ctx.from.id}`);
    const imageUrl = 'https://i.ibb.co/rRYgjNGh/logo.png';
    await ctx.replyWithPhoto({ url: imageUrl });
    await showMainMenu(ctx);
  } catch (error) {
    console.error(`[start] Ошибка для telegram_id ${ctx.from.id}:`, error);
    await showMainMenu(ctx);
  }
});

// Обработка действий
bot.action('sign_up', async (ctx) => {
  try {
    console.log(`[sign_up] Обработка для telegram_id ${ctx.from.id}`);
    await ctx.answerCbQuery();
    ctx.session = ctx.session || {};
    if (!ctx.scene) {
      console.error(`[sign_up] Ошибка: ctx.scene не определён для telegram_id ${ctx.from.id}`);
      await showMainMenu(ctx);
      return;
    }
    await ctx.scene.enter('signup_surname');
  } catch (error) {
    console.error(`[sign_up] Ошибка для telegram_id ${ctx.from.id}:`, error);
    await showMainMenu(ctx);
  }
});

bot.action('view_last_anketa', async (ctx) => {
  try {
    console.log(`[view_last_anketa] Обработка для telegram_id ${ctx.from.id}`);
    await ctx.answerCbQuery();
    await showLatestAnketa(ctx);
  } catch (error) {
    console.error(`[view_last_anketa] Ошибка для telegram_id ${ctx.from.id}:`, error);
    await showMainMenu(ctx);
  }
});

// Обработчик кнопки "Удалить анкету"
bot.action('delete_anketa', async (ctx) => {
  try {
    await ctx.answerCbQuery();
    console.log(`[delete_anketa] Обработка для telegram_id ${ctx.from.id}`);
    if (!Query) {
      throw new Error('Query не определён в модуле ./appwrite');
    }
    const response = await databases.listDocuments(
      process.env.APPWRITE_DATABASE_ID,
      process.env.APPWRITE_APPOINTMENTS_COLLECTION_ID,
      [Query.equal('telegram_id', String(ctx.from.id)), Query.orderDesc('$createdAt'), Query.limit(1)]
    );
    const appointment = response.documents[0];
    if (!appointment) {
      await ctx.reply('У вас нет записей для удаления. 😕', {
        reply_markup: {
          inline_keyboard: [
            [{ text: '📝 Записаться на собеседование', callback_data: 'sign_up' }],
            [{ text: '🔍 Просмотреть свою анкету', callback_data: 'view_last_anketa' }],
            [{ text: '🗑 Удалить анкету', callback_data: 'delete_anketa' }],
          ],
        },
      });
      console.log(`[delete_anketa] Запись не найдена для telegram_id ${ctx.from.id}`);
      if (ctx.scene) ctx.scene.leave();
      return;
    }
    await databases.deleteDocument(
      process.env.APPWRITE_DATABASE_ID,
      process.env.APPWRITE_APPOINTMENTS_COLLECTION_ID,
      appointment.$id
    );
    await ctx.reply('Запись удалена! 🗑️', {
      reply_markup: {
        inline_keyboard: [
          [{ text: '📝 Записаться на собеседование', callback_data: 'sign_up' }],
          [{ text: '🔍 Просмотреть свою анкету', callback_data: 'view_last_anketa' }],
          [{ text: '🗑 Удалить анкету', callback_data: 'delete_anketa' }],
        ],
      },
    });
    console.log(`[delete_anketa] Запись удалена для telegram_id ${ctx.from.id}, document_id: ${appointment.$id}`);
    if (ctx.scene) ctx.scene.leave();
  } catch (error) {
    console.error(`[delete_anketa] Ошибка для telegram_id ${ctx.from.id}:`, error);
    await showMainMenu(ctx);
  }
});

// Запуск бота
bot.launch().then(() => {
  console.log('[init] Бот запущен 🚀');
}).catch(error => {
  console.error('[init] Ошибка запуска бота:', error);
  process.exit(1);
});

// Обработка остановки
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));