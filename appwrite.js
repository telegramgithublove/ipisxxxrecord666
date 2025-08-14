const { Client, Databases, ID, Query } = require('appwrite');
const path = require('path');
const fs = require('fs');

const envFile = process.env.ENV_FILE || '.env1';
const envPath = path.resolve(__dirname, envFile);

if (!fs.existsSync(envPath)) {
  console.error(`[appwrite] Ошибка: Файл окружения ${envPath} не найден!`);
  process.exit(1);
}

require('dotenv').config({ path: envPath });
console.log(`[appwrite] Загружен файл окружения: ${envPath}`);

if (!process.env.APPWRITE_ENDPOINT || !process.env.APPWRITE_PROJECT_ID || !process.env.APPWRITE_API_KEY) {
  console.error('[appwrite] Ошибка: Переменные окружения не найдены!');
  console.error('[appwrite] APPWRITE_ENDPOINT:', process.env.APPWRITE_ENDPOINT);
  console.error('[appwrite] APPWRITE_PROJECT_ID:', process.env.APPWRITE_PROJECT_ID);
  console.error('[appwrite] APPWRITE_API_KEY:', process.env.APPWRITE_API_KEY ? 'установлен' : 'не установлен');
  process.exit(1);
}

const client = new Client();
client
  .setEndpoint(process.env.APPWRITE_ENDPOINT)
  .setProject(process.env.APPWRITE_PROJECT_ID);
client.headers['X-Appwrite-Key'] = process.env.APPWRITE_API_KEY;

const databases = new Databases(client);

module.exports = { databases, ID, Query };