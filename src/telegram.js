// Отправка уведомлений о новых заявках в Telegram через Bot API.

function escapeHtml(text = '') {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function isTelegramConfigured() {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
}

export async function notifyNewLead(lead) {
  if (!isTelegramConfigured()) {
    return { sent: false, reason: 'Telegram не настроен в .env' };
  }

  const text = [
    '🔔 <b>Новая заявка #' + lead.id + '</b>',
    '',
    '👤 <b>Клиент:</b> ' + escapeHtml(lead.client_name),
    '📞 <b>Телефон:</b> ' + escapeHtml(lead.phone),
    '💬 <b>Вопрос:</b> ' + escapeHtml(lead.request_text),
    '',
    '🕒 ' + escapeHtml(lead.created_at),
  ].join('\n');

  try {
    const res = await fetch(
      `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: process.env.TELEGRAM_CHAT_ID,
          text,
          parse_mode: 'HTML',
        }),
      }
    );
    const data = await res.json();
    if (!data.ok) {
      console.error('[Telegram] Ошибка:', data.description);
      return { sent: false, reason: data.description };
    }
    return { sent: true };
  } catch (err) {
    console.error('[Telegram] Сетевая ошибка:', err.message);
    return { sent: false, reason: err.message };
  }
}
