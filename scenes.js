const emoji = require('node-emoji');
const { Markup, Scenes } = require('telegraf');
const { databases, ID } = require('./appwrite');

const DATABASE_ID = process.env.APPWRITE_DATABASE_ID;
const APPOINTMENTS_COLLECTION_ID = process.env.APPWRITE_APPOINTMENTS_COLLECTION_ID;
const USERS_COLLECTION_ID = process.env.APPWRITE_USERS_COLLECTION_ID;
const MANAGER_ID = 7930688971; // Обновлён MANAGER_ID

// Проверка переменных окружения
if (!DATABASE_ID || !APPOINTMENTS_COLLECTION_ID || !USERS_COLLECTION_ID) {
  console.error('[signup] Ошибка: Переменные окружения APPWRITE_DATABASE_ID, APPWRITE_APPOINTMENTS_COLLECTION_ID или APPWRITE_USERS_COLLECTION_ID не найдены! 😢');
  console.error('[signup] APPWRITE_DATABASE_ID:', DATABASE_ID);
  console.error('[signup] APPWRITE_APPOINTMENTS_COLLECTION_ID:', APPOINTMENTS_COLLECTION_ID);
  console.error('[signup] APPWRITE_USERS_COLLECTION_ID:', USERS_COLLECTION_ID);
  process.exit(1);
}

// Функция для получения эмодзи с резервным значением
function getEmoji(key) {
  const result = emoji.get(key);
  return result !== 'undefined' ? result : '🤔';
}

// Функция для получения текущей даты в формате ДД.ММ.ГГГГ
function getCurrentDate() {
  const now = new Date();
  const day = String(now.getDate()).padStart(2, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const year = now.getFullYear();
  return `${day}.${month}.${year}`;
}

// Функция для валидации даты
function validateDate(dateStr) {
  const regex = /^\d{2}\.\d{2}\.\d{4}$/;
  if (!regex.test(dateStr)) {
    return { valid: false, message: 'Дата должна быть в формате ДД.ММ.ГГГГ, где ДД - день (01-31), ММ - месяц (01-12), ГГГГ - год (четыре цифры). Пример: 01.01.2025. 📅' };
  }

  const [day, month, year] = dateStr.split('.').map(Number);
  const date = new Date(year, month - 1, day);

  if (date.getDate() !== day || date.getMonth() !== month - 1 || date.getFullYear() !== year) {
    return { valid: false, message: 'Дата не является реальной. Например, 31.04.2025 недопустима, так как в апреле 30 дней. Введите реальную дату, например, 01.01.2025. 📅' };
  }

  if (year > 2080) {
    return { valid: false, message: 'Год не может превышать 2080. Введите дату с годом до 2080 включительно, например, 01.01.2025. 📅' };
  }

  return { valid: true };
}

// Функция для валидации времени
function validateTime(timeStr) {
  const regex = /^\d{2}:\d{2}$/;
  if (!regex.test(timeStr)) {
    return { valid: false, message: 'Время должно быть в формате ЧЧ:ММ, где ЧЧ - часы (00-23), ММ - минуты (00-59). Пример: 14:30. ⏰' };
  }

  const [hours, minutes] = timeStr.split(':').map(Number);
  if (hours > 23 || minutes > 59) {
    return { valid: false, message: 'Некорректное время. Часы должны быть от 00 до 23, минуты от 00 до 59. Пример: 14:30. ⏰' };
  }

  return { valid: true };
}

// Функция для сохранения данных записи и отправки уведомления менеджеру
async function saveAppointmentData(ctx, bot) {
  try {
    const telegramId = String(ctx.from.id);
    if (telegramId.length > 50) {
      throw new Error('Telegram ID слишком длинный (> 50 символов)');
    }

    const appointmentData = {
      surname: ctx.session.signup_surname || '',
      name: ctx.session.signup_name || '',
      appointmentDate: ctx.session.signup_appointmentDate || '',
      appointmentTime: ctx.session.signup_appointmentTime || '',
      formFilledDate: ctx.session.signup_formFilledDate || getCurrentDate(),
      status: 'pending',
      telegram_id: telegramId,
      userId: telegramId,
    };
    console.log(`[signup] Сохранение данных записи для telegram_id ${ctx.from.id}:`, appointmentData);

    const document = await databases.createDocument(
      DATABASE_ID,
      APPOINTMENTS_COLLECTION_ID,
      ID.unique(),
      appointmentData
    );
    ctx.session.signup_lastDocumentId = document.$id;

    await ctx.reply(`${getEmoji('white_check_mark')} Запись на собеседование успешно сохранена! ✅`, {
      reply_markup: {
        inline_keyboard: [
          [{ text: 'Вернуться в главное меню ⬅️', callback_data: 'back_to_main' }],
          [{ text: '🔍 Просмотреть свою анкету', callback_data: 'view_last_anketa' }],
          [{ text: '🗑️ Удалить анкету', callback_data: 'delete_anketa' }],
        ],
      },
    });
    console.log(`[signup] Данные сохранены, document_id: ${document.$id}`);

    const appointmentText = `
Новая запись на собеседование:
Фамилия: ${document.surname} 👤
Имя: ${document.name} 👤
Дата записи: ${document.appointmentDate} 📅
Время записи: ${document.appointmentTime} ⏰
Дата создания записи: ${document.formFilledDate} 📅
Статус: Клиент ожидает ⭐️
    `;
    console.log(`[signup] Попытка отправки уведомления менеджеру (ID: ${MANAGER_ID}) для записи ${document.$id}`);
    try {
      await bot.telegram.sendMessage(MANAGER_ID, appointmentText, {
        reply_markup: {
          inline_keyboard: [
            [
              { text: 'Клиент', callback_data: `accept_appointment_${document.$id}` },
              { text: 'Удалить запись', callback_data: `delete_appointment_${document.$id}` },
            ],
          ],
        },
      });
      console.log(`[signup] Уведомление успешно отправлено менеджеру (ID: ${MANAGER_ID}) для записи ${document.$id}`);
    } catch (notificationError) {
      console.error(`[signup] Ошибка при отправке уведомления менеджеру (ID: ${MANAGER_ID}):`, notificationError);
      console.warn(`[signup] Уведомление не отправлено менеджеру, но запись сохранена. Проверьте, существует ли чат с менеджером и не заблокировал ли он бота.`);
    }

    ctx.session = { signup_lastDocumentId: ctx.session.signup_lastDocumentId };
    ctx.scene.leave();
  } catch (error) {
    console.error(`[signup] Ошибка при сохранении данных для telegram_id ${ctx.from.id}:`, error);
    await ctx.reply(`${getEmoji('warning')} Произошла ошибка при сохранении данных. Попробуйте позже. 😔`, {
      reply_markup: {
        inline_keyboard: [
          [{ text: 'Вернуться в главное меню ⬅️', callback_data: 'back_to_main' }],
          [{ text: '🔍 Просмотреть свою анкету', callback_data: 'view_last_anketa' }],
          [{ text: '🗑️ Удалить анкету', callback_data: 'delete_anketa' }],
        ],
      },
    });
  }
}

function createSignupScenes(bot) {
  console.log('[signup] Начало создания сцен');

  const signupSurnameScene = new Scenes.BaseScene('signup_surname');
  signupSurnameScene.enter((ctx) => {
    ctx.session = ctx.session || {};
    console.log(`[signup] Вход в сцену signup_surname для telegram_id ${ctx.from.id}`);
    ctx.reply(`${getEmoji('bust_in_silhouette')} Введите вашу фамилию:`);
  });
  signupSurnameScene.on('text', (ctx) => {
    const surname = ctx.message.text.trim();
    if (!surname) {
      ctx.reply(`${getEmoji('warning')} Поле фамилии обязательно для заполнения. Пожалуйста, введите вашу фамилию: 😊`);
    } else {
      ctx.session.signup_surname = surname;
      ctx.scene.enter('signup_name');
    }
  });
  signupSurnameScene.on('message', (ctx) => {
    if (!ctx.message.text) {
      ctx.reply(`${getEmoji('warning')} Пожалуйста, отправьте текстовое сообщение с вашей фамилией. 😊`);
    }
  });

  const signupNameScene = new Scenes.BaseScene('signup_name');
  signupNameScene.enter((ctx) => {
    ctx.session = ctx.session || {};
    console.log(`[signup] Вход в сцену signup_name для telegram_id ${ctx.from.id}`);
    ctx.reply(`${getEmoji('bust_in_silhouette')} Введите ваше имя:`);
  });
  signupNameScene.on('text', (ctx) => {
    const name = ctx.message.text.trim();
    if (!name) {
      ctx.reply(`${getEmoji('warning')} Поле имени обязательно для заполнения. Пожалуйста, введите ваше имя: 😊`);
    } else {
      ctx.session.signup_name = name;
      ctx.scene.enter('signup_appointmentDate');
    }
  });
  signupNameScene.on('message', (ctx) => {
    if (!ctx.message.text) {
      ctx.reply(`${getEmoji('warning')} Пожалуйста, отправьте текстовое сообщение с вашим именем. 😊`);
    }
  });

  const signupAppointmentDateScene = new Scenes.BaseScene('signup_appointmentDate');
  signupAppointmentDateScene.enter((ctx) => {
    ctx.session = ctx.session || {};
    console.log(`[signup] Вход в сцену signup_appointmentDate для telegram_id ${ctx.from.id}`);
    ctx.reply(`${getEmoji('calendar')} Введите дату записи на собеседование в формате ДД.ММ.ГГГГ, например 01.01.2025:`);
  });
  signupAppointmentDateScene.on('text', (ctx) => {
    const appointmentDate = ctx.message.text.trim();
    if (!appointmentDate) {
      ctx.reply(`${getEmoji('warning')} Поле даты записи обязательно для заполнения. Пожалуйста, введите дату, например 01.01.2025 📅`);
    } else {
      const validation = validateDate(appointmentDate);
      if (!validation.valid) {
        ctx.reply(`${getEmoji('warning')} ${validation.message}`);
      } else {
        ctx.session.signup_appointmentDate = appointmentDate;
        ctx.scene.enter('signup_appointmentTime');
      }
    }
  });
  signupAppointmentDateScene.on('message', (ctx) => {
    if (!ctx.message.text) {
      ctx.reply(`${getEmoji('warning')} Пожалуйста, отправьте текстовое сообщение с датой записи в формате ДД.ММ.ГГГГ, например 01.01.2025 📅`);
    }
  });

  const signupAppointmentTimeScene = new Scenes.BaseScene('signup_appointmentTime');
  signupAppointmentTimeScene.enter((ctx) => {
    ctx.session = ctx.session || {};
    console.log(`[signup] Вход в сцену signup_appointmentTime для telegram_id ${ctx.from.id}`);
    ctx.reply(`${getEmoji('clock10')} Введите время записи на собеседование в формате ЧЧ:ММ, например 14:30:`);
  });
  signupAppointmentTimeScene.on('text', async (ctx) => {
    const appointmentTime = ctx.message.text.trim();
    if (!appointmentTime) {
      ctx.reply(`${getEmoji('warning')} Поле времени записи обязательно для заполнения. Пожалуйста, введите время, например 14:30 ⏰`);
    } else {
      const validation = validateTime(appointmentTime);
      if (!validation.valid) {
        ctx.reply(`${getEmoji('warning')} ${validation.message}`);
      } else {
        ctx.session.signup_appointmentTime = appointmentTime;
        ctx.session.signup_formFilledDate = getCurrentDate();
        await saveAppointmentData(ctx, bot);
      }
    }
  });
  signupAppointmentTimeScene.on('message', (ctx) => {
    if (!ctx.message.text) {
      ctx.reply(`${getEmoji('warning')} Пожалуйста, отправьте текстовое сообщение с временем записи в формате ЧЧ:ММ, например 14:30 ⏰`);
    }
  });

  const viewLastAppointmentScene = new Scenes.BaseScene('viewLastAppointment');
  viewLastAppointmentScene.enter(async (ctx) => {
    ctx.session = ctx.session || {};
    console.log(`[signup] Вход в сцену viewLastAppointment для telegram_id ${ctx.from.id}`);
    try {
      const documentId = ctx.session.signup_lastDocumentId;
      if (!documentId) {
        await ctx.reply(`${getEmoji('warning')} Нет сохранённых записей для просмотра. 😕`, {
          reply_markup: {
            inline_keyboard: [
              [{ text: 'Вернуться в главное меню ⬅️', callback_data: 'back_to_main' }],
              [{ text: '🔍 Просмотреть свою анкету', callback_data: 'view_last_anketa' }],
              [{ text: '🗑️ Удалить анкету', callback_data: 'delete_anketa' }],
            ],
          },
        });
        ctx.scene.leave();
        return;
      }
      const document = await databases.getDocument(
        DATABASE_ID,
        APPOINTMENTS_COLLECTION_ID,
        documentId
      );
      const appointmentText = `
Ваша запись на собеседование:
Фамилия: ${document.surname} 👤
Имя: ${document.name} 👤
Дата записи: ${document.appointmentDate} 📅
Время записи: ${document.appointmentTime} ⏰
Дата создания записи: ${document.formFilledDate} 📅
Статус: ${document.status} ⏳
      `;
      await ctx.reply(appointmentText, {
        reply_markup: {
          inline_keyboard: [
            [{ text: 'Вернуться в главное меню ⬅️', callback_data: 'back_to_main' }],
            [{ text: '🔍 Просмотреть свою анкету', callback_data: 'view_last_anketa' }],
            [{ text: '🗑️ Удалить анкету', callback_data: 'delete_anketa' }],
          ],
        },
      });
      ctx.scene.leave();
    } catch (error) {
      console.error(`[signup] Ошибка при просмотре последней записи для telegram_id ${ctx.from.id}:`, error);
      await ctx.reply(`${getEmoji('warning')} Произошла ошибка при просмотре записи. Попробуйте позже. 😔`, {
        reply_markup: {
          inline_keyboard: [
            [{ text: 'Вернуться в главное меню ⬅️', callback_data: 'back_to_main' }],
            [{ text: '🔍 Просмотреть свою анкету', callback_data: 'view_last_anketa' }],
            [{ text: '🗑️ Удалить анкету', callback_data: 'delete_anketa' }],
          ],
        },
      });
      ctx.scene.leave();
    }
  });

  const handleAppointmentAction = new Scenes.BaseScene('handle_appointment');
  handleAppointmentAction.action(/reject_appointment_(.+)/, async (ctx) => {
    if (ctx.from.id !== MANAGER_ID) {
      await ctx.reply('Доступ запрещён. 🚫', {
        reply_markup: {
          inline_keyboard: [
            [{ text: 'Вернуться в главное меню ⬅️', callback_data: 'back_to_main' }],
            [{ text: '🔍 Просмотреть свою анкету', callback_data: 'view_last_anketa' }],
            [{ text: '🗑️ Удалить анкету', callback_data: 'delete_anketa' }],
          ],
        },
      });
      return;
    }
    try {
      await ctx.answerCbQuery();
      const documentId = ctx.match[1];
      console.log(`[signup] Менеджер (ID: ${ctx.from.id}) отклоняет запись ${documentId}`);
      const document = await databases.getDocument(
        DATABASE_ID,
        APPOINTMENTS_COLLECTION_ID,
        documentId
      );
      await databases.updateDocument(
        DATABASE_ID,
        APPOINTMENTS_COLLECTION_ID,
        documentId,
        { status: 'rejected' }
      );
      await ctx.reply(`${getEmoji('x')} Запись отклонена. 🚫`, {
        reply_markup: {
          inline_keyboard: [
            [{ text: 'Вернуться в главное меню ⬅️', callback_data: 'back_to_main' }],
            [{ text: '🔍 Просмотреть свою анкету', callback_data: 'view_last_anketa' }],
            [{ text: '🗑️ Удалить анкету', callback_data: 'delete_anketa' }],
          ],
        },
      });
      await bot.telegram.sendMessage(document.telegram_id, `${getEmoji('x')} Ваша запись на собеседование (${document.appointmentDate} ${document.appointmentTime}) отклонена менеджером. 🚫`);
      console.log(`[signup] Пользователь (ID: ${document.telegram_id}) уведомлён об отклонении записи ${documentId}`);
      ctx.scene.leave();
    } catch (error) {
      console.error(`[signup] Ошибка при отклонении записи для telegram_id ${ctx.from.id}:`, error);
      await ctx.reply(`${getEmoji('warning')} Произошла ошибка, попробуйте позже. 😔`, {
        reply_markup: {
          inline_keyboard: [
            [{ text: 'Вернуться в главное меню ⬅️', callback_data: 'back_to_main' }],
            [{ text: '🔍 Просмотреть свою анкету', callback_data: 'view_last_anketa' }],
            [{ text: '🗑️ Удалить анкету', callback_data: 'delete_anketa' }],
          ],
        },
      });
    }
  });

  const scenes = [
    signupSurnameScene,
    signupNameScene,
    signupAppointmentDateScene,
    signupAppointmentTimeScene,
    viewLastAppointmentScene,
    handleAppointmentAction,
  ];

  console.log('[signup] Сцены успешно созданы 🎉');
  return scenes;
}

module.exports = { createSignupScenes };