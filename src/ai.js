// Генерация ответа клиенту.
// Приоритет: Anthropic (Claude) -> OpenAI -> умный демо-режим (бесплатно, офлайн).
import Anthropic from '@anthropic-ai/sdk';

const SYSTEM_PROMPT = `Ты — вежливый и опытный менеджер по продажам интернет-магазина.
Пиши ответ клиенту на русском языке: обратись по имени, ответь по существу вопроса,
если точных данных (цены, сроки) нет — предложи уточнить детали и пообещай перезвонить.
Ответ: 3–6 предложений, без markdown, готов к отправке в мессенджер.`;

export function getAiMode() {
  if (process.env.ANTHROPIC_API_KEY) return 'anthropic';
  if (process.env.OPENAI_API_KEY) return 'openai';
  return 'demo';
}

export async function generateReply(lead) {
  const mode = getAiMode();
  const userPrompt = `Имя клиента: ${lead.client_name}\nВопрос клиента: ${lead.request_text}`;

  try {
    if (mode === 'anthropic') return { mode, text: await askClaude(userPrompt) };
    if (mode === 'openai') return { mode, text: await askOpenAI(userPrompt) };
  } catch (err) {
    console.error(`[AI] Ошибка провайдера ${mode}, переключаюсь на демо-режим:`, err.message);
    return { mode: 'demo (fallback)', text: demoReply(lead) };
  }
  return { mode: 'demo', text: demoReply(lead) };
}

// ---------- Anthropic Claude ----------
async function askClaude(userPrompt) {
  const client = new Anthropic(); // берёт ANTHROPIC_API_KEY из окружения
  const response = await client.beta.messages.create({
    model: process.env.ANTHROPIC_MODEL || 'claude-opus-5-5',
    max_tokens: 4000,
    output_config: { effort: 'low' }, // короткий ответ клиенту — глубокое рассуждение не нужно
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default', // если модель откажет — сервер сам повторит на подходящей модели
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: userPrompt }],
  });
  if (response.stop_reason === 'refusal') throw new Error('Модель отказалась отвечать');
  const text = response.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('')
    .trim();
  if (!text) throw new Error('Пустой ответ модели');
  return text;
}

// ---------- OpenAI ----------
async function askOpenAI(userPrompt) {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || `HTTP ${res.status}`);
  return data.choices[0].message.content.trim();
}

// ---------- Умный демо-режим (без ключей) ----------
// Анализирует текст по ключевым словам и собирает вежливый ответ из блоков.
const TOPICS = [
  {
    key: 'delivery',
    re: /доставк|привез|отправ|курьер|самовывоз/i,
    reply: (ctx) =>
      `Мы осуществляем доставку${ctx.city ? ` в ${ctx.city}` : ''}. ` +
      `Стоимость зависит от веса и габаритов заказа — в среднем от 25 000 до 50 000 сум, ` +
      `срок — 1–3 рабочих дня. При заказе от 500 000 сум доставка бесплатная.`,
  },
  {
    key: 'price',
    re: /цен|стоит|стоимост|прайс|сколько/i,
    reply: () =>
      `Актуальные цены зависят от выбранной модели и комплектации. ` +
      `Я подготовлю для вас персональное предложение с точной стоимостью.`,
  },
  {
    key: 'discount',
    re: /скидк|акци|промокод|дешевле/i,
    reply: () =>
      `Сейчас действует акция: скидка 10% на первый заказ, а постоянным клиентам мы даём дополнительные бонусы.`,
  },
  {
    key: 'payment',
    re: /оплат|карт|рассрочк|наличн|click|payme|перевод/i,
    reply: () =>
      `Оплатить можно наличными, банковской картой, через Click/Payme, а также доступна рассрочка до 12 месяцев.`,
  },
  {
    key: 'stock',
    re: /налич|есть ли|в наличии|склад/i,
    reply: () => `Я проверю наличие на складе и сразу сообщу вам результат.`,
  },
  {
    key: 'time',
    re: /срок|когда|как быстро|время/i,
    reply: () => `Обычно мы обрабатываем заказ в течение 1 рабочего дня после подтверждения.`,
  },
  {
    key: 'warranty',
    re: /гаранти|возврат|обмен|брак|сломал/i,
    reply: () =>
      `На всю продукцию действует официальная гарантия, а вернуть или обменять товар можно в течение 14 дней.`,
  },
  {
    key: 'complaint',
    re: /жалоб|недовол|ужасн|плох|не пришл|опоздал/i,
    reply: () =>
      `Приносим искренние извинения за доставленные неудобства! Я лично возьму ваш вопрос под контроль и решу его в кратчайшие сроки.`,
  },
];

function extractCity(text) {
  // «в Ташкент», «в Самарканд», «до Бухары» и т.п.
  // (\b в JS не работает с кириллицей, поэтому граница слова — начало строки или пробел)
  const m = text.match(/(?:^|\s)(?:в|во|до)\s+([А-ЯЁ][а-яё-]+)/);
  // Слово берём как есть: «доставку в Ташкент», «доставку в Бухару» — падеж уже верный.
  return m ? m[1] : null;
}

export function demoReply(lead) {
  const name = (lead.client_name || '').trim().split(/\s+/)[0] || 'клиент';
  const text = lead.request_text || '';
  const ctx = { city: extractCity(text) };

  const matched = TOPICS.filter((t) => t.re.test(text));
  // Если спросили про доставку, общий блок про цену не нужен — цена уже в блоке доставки.
  const blocks = matched
    .filter((t) => !(t.key === 'price' && matched.some((m) => m.key === 'delivery')))
    .map((t) => t.reply(ctx));

  const parts = [`Здравствуйте, ${name}! Спасибо за ваше обращение.`];
  if (blocks.length) {
    parts.push(...blocks);
  } else {
    parts.push(
      `Мы получили ваш вопрос и уже передали его профильному специалисту, чтобы дать вам максимально точный ответ.`
    );
  }
  parts.push(
    `Если удобно, я перезвоню вам в ближайшее время, чтобы уточнить детали. Хорошего дня!`
  );
  return parts.join(' ');
}
