const { databases } = require('./appwrite');
const { Query } = require('appwrite');
const emoji = require('node-emoji');

// Функция для получения эмодзи с резервным значением
function getEmoji(key) {
  const result = emoji.get(key);
  return result !== 'undefined' ? result : '🤔';
}

async function showLatestAnketa(ctx) {
  try {
    console.log(`[show] Обработка showLatestAnketa для telegram_id ${ctx.from.id}`);
    ctx.session = ctx.session || {};

    const response = await databases.listDocuments(
      process.env.APPWRITE_DATABASE_ID,
      process.env.APPWRITE_APPOINTMENTS_COLLECTION_ID, // Изменено на APPOINTMENTS_COLLECTION_ID
      [Query.equal('telegram_id', String(ctx.from.id)), Query.orderDesc('$createdAt'), Query.limit(1)]
    );

    const appointment = response.documents[0];
    if (!appointment) {
      await ctx.reply(`${getEmoji('warning')} У вас нет записей на собеседование для просмотра. 😕`, {
        reply_markup: {
          inline_keyboard: [
            [{ text: 'Вернуться в главное меню ⬅️', callback_data: 'back_to_main' }],
            [{ text: '🔍 Просмотреть свою анкету', callback_data: 'view_last_anketa' }],
            [{ text: '🗑 Удалить анкету', callback_data: 'delete_anketa' }],
          ],
        },
      });
      console.log(`[show] Запись не найдена для telegram_id ${ctx.from.id}`);
      if (ctx.scene) ctx.scene.leave();
      return;
    }

    const appointmentText = `
Ваша запись на собеседование:
${getEmoji('bust_in_silhouette')} Фамилия: ${appointment.surname || 'Не указано'} 👤
${getEmoji('bust_in_silhouette')} Имя: ${appointment.name || 'Не указано'} 👤
${getEmoji('calendar')} Дата записи: ${appointment.appointmentDate || 'Не указано'} 📅
${getEmoji('clock10')} Время записи: ${appointment.appointmentTime || 'Не указано'} ⏰
${getEmoji('calendar')} Дата создания записи: ${appointment.formFilledDate || 'Не указано'} 📅
${getEmoji('hourglass_flowing_sand')} Статус: ${appointment.status || 'Не указано'} ⏳
    `;
    await ctx.reply(appointmentText, {
      reply_markup: {
        inline_keyboard: [
          [{ text: 'Вернуться в главное меню ⬅️', callback_data: 'back_to_main' }],
          [{ text: '🔍 Просмотреть свою анкету', callback_data: 'view_last_anketa' }],
          [{ text: '🗑 Удалить анкету', callback_data: 'delete_anketa' }],
        ],
      },
    });
    console.log(`[show] Запись успешно отображена для telegram_id ${ctx.from.id}, document_id: ${appointment.$id}, data:`, {
      surname: appointment.surname,
      name: appointment.name,
      appointmentDate: appointment.appointmentDate,
      appointmentTime: appointment.appointmentTime,
      formFilledDate: appointment.formFilledDate,
      status: appointment.status,
    });
    if (ctx.scene) ctx.scene.leave();
  } catch (error) {
    console.error(`[show] Ошибка при просмотре записи для telegram_id ${ctx.from.id}:`, error);
    await ctx.reply(`${getEmoji('warning')} Произошла ошибка при просмотре записи. Попробуйте позже. 😔`, {
      reply_markup: {
        inline_keyboard: [
          [{ text: 'Вернуться в главное меню ⬅️', callback_data: 'back_to_main' }],
          [{ text: '🔍 Просмотреть свою анкету', callback_data: 'view_last_anketa' }],
          [{ text: '🗑 Удалить анкету', callback_data: 'delete_anketa' }],
        ],
      },
    });
    if (ctx.scene) ctx.scene.leave();
  }
}

// Проверка структуры коллекции APPWRITE_APPOINTMENTS_COLLECTION_ID в Appwrite:
// - Обязательное поле: telegram_id (string)
// - Рекомендуемые поля: surname (string), name (string), appointmentDate (string), appointmentTime (string), formFilledDate (string), status (string)
// Убедитесь, что коллекция настроена с соответствующими атрибутами.

module.exports = { showLatestAnketa };