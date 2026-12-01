// Точка входа: Express-сервер, REST API и раздача фронтенда.
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Загружаем переменные из .env (встроено в Node.js 21.7+, без пакета dotenv)
try {
  process.loadEnvFile();
} catch {
  console.warn('[env] Файл .env не найден — работаю с настройками по умолчанию.');
}

const { listLeads, getLead, createLead, updateStatus, saveAiReply, deleteLead, STATUSES } =
  await import('./src/db.js');
const { notifyNewLead, isTelegramConfigured } = await import('./src/telegram.js');
const { generateReply, getAiMode } = await import('./src/ai.js');

const here = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json());
app.use(express.static(path.join(here, 'public')));

// Текущая конфигурация (для бейджей в интерфейсе)
app.get('/api/config', (req, res) => {
  res.json({ aiMode: getAiMode(), telegram: isTelegramConfigured(), statuses: STATUSES });
});

// Список заявок
app.get('/api/leads', (req, res) => {
  res.json(listLeads());
});

// Новая заявка
app.post('/api/leads', async (req, res) => {
  const client_name = String(req.body.client_name || '').trim();
  const phone = String(req.body.phone || '').trim();
  const request_text = String(req.body.request_text || '').trim();

  if (!client_name || !phone || !request_text) {
    return res.status(400).json({ error: 'Заполните имя, телефон и текст вопроса' });
  }

  const lead = createLead({ client_name, phone, request_text });
  const telegram = await notifyNewLead(lead);
  res.status(201).json({ lead, telegram });
});

// Смена статуса
app.patch('/api/leads/:id/status', (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body;
  if (!STATUSES.includes(status)) {
    return res.status(400).json({ error: `Допустимые статусы: ${STATUSES.join(', ')}` });
  }
  if (!getLead(id)) return res.status(404).json({ error: 'Заявка не найдена' });
  res.json(updateStatus(id, status));
});

// Генерация ответа ИИ
app.post('/api/leads/:id/ai-reply', async (req, res) => {
  const id = Number(req.params.id);
  const lead = getLead(id);
  if (!lead) return res.status(404).json({ error: 'Заявка не найдена' });

  const { mode, text } = await generateReply(lead);
  res.json({ lead: saveAiReply(id, text), mode });
});

// Удаление заявки
app.delete('/api/leads/:id', (req, res) => {
  if (!deleteLead(Number(req.params.id))) {
    return res.status(404).json({ error: 'Заявка не найдена' });
  }
  res.status(204).end();
});

app.listen(PORT, () => {
  console.log(`\n✅ AI Lead Manager запущен: http://localhost:${PORT}`);
  console.log(`   Режим ИИ: ${getAiMode()}`);
  console.log(`   Telegram: ${isTelegramConfigured() ? 'подключён' : 'не настроен'}\n`);
});
