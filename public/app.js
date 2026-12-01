// Фронтенд на чистом JavaScript: работа с REST API и отрисовка списка заявок.

const STATUS_STYLES = {
  'Новая': 'bg-sky-100 text-sky-700 border-sky-200',
  'В работе': 'bg-amber-100 text-amber-700 border-amber-200',
  'Закрыта': 'bg-emerald-100 text-emerald-700 border-emerald-200',
};
const AI_LABELS = { anthropic: 'Claude (Anthropic)', openai: 'OpenAI', demo: 'Демо-режим' };

let statuses = ['Новая', 'В работе', 'Закрыта'];
let leads = [];
let filter = 'Все';

const $ = (sel) => document.querySelector(sel);

function escapeHtml(s = '') {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
}

function toast(message, ok = true) {
  const el = $('#toast');
  el.textContent = message;
  el.className = el.className.replace(/bg-\S+/g, '') + (ok ? ' bg-slate-900' : ' bg-red-600');
  el.style.opacity = '1';
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (el.style.opacity = '0'), 3500);
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (res.status === 204) return null;
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Ошибка запроса');
  return data;
}

// ---------- Конфигурация и бейджи ----------
async function loadConfig() {
  const cfg = await api('/api/config');
  statuses = cfg.statuses;
  $('#badges').innerHTML = `
    <span class="px-2.5 py-1 rounded-full border ${cfg.aiMode === 'demo' ? 'bg-slate-100 border-slate-200' : 'bg-violet-100 text-violet-700 border-violet-200'}">
      ИИ: ${AI_LABELS[cfg.aiMode] || cfg.aiMode}
    </span>
    <span class="px-2.5 py-1 rounded-full border ${cfg.telegram ? 'bg-emerald-100 text-emerald-700 border-emerald-200' : 'bg-slate-100 border-slate-200'}">
      Telegram: ${cfg.telegram ? 'подключён' : 'выключен'}
    </span>`;
  renderFilters();
}

function renderFilters() {
  $('#filters').innerHTML = ['Все', ...statuses]
    .map(
      (s) => `<button data-filter="${s}" class="px-3 py-1 rounded-md ${
        s === filter ? 'bg-indigo-600 text-white' : 'hover:bg-slate-100'
      }">${s}</button>`
    )
    .join('');
}

// ---------- Список заявок ----------
async function loadLeads() {
  leads = await api('/api/leads');
  renderLeads();
}

function renderLeads() {
  const visible = filter === 'Все' ? leads : leads.filter((l) => l.status === filter);
  $('#count').textContent = `(${visible.length})`;

  if (!visible.length) {
    $('#leads').innerHTML = `
      <div class="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center text-slate-500">
        Заявок пока нет. Создайте первую в форме слева 👈
      </div>`;
    return;
  }

  $('#leads').innerHTML = visible.map(leadCard).join('');
}

function leadCard(l) {
  const options = statuses
    .map((s) => `<option ${s === l.status ? 'selected' : ''}>${s}</option>`)
    .join('');

  return `
  <article class="bg-white rounded-2xl shadow-sm border border-slate-200 p-5" data-id="${l.id}">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <div class="flex items-center gap-2">
          <span class="text-xs text-slate-400">#${l.id}</span>
          <h3 class="font-semibold">${escapeHtml(l.client_name)}</h3>
        </div>
        <a href="tel:${escapeHtml(l.phone)}" class="text-sm text-indigo-600 hover:underline">${escapeHtml(l.phone)}</a>
        <span class="text-xs text-slate-400 ml-2">${escapeHtml(l.created_at)}</span>
      </div>
      <div class="flex items-center gap-2">
        <select data-action="status"
          class="text-sm rounded-lg border px-2 py-1 font-medium ${STATUS_STYLES[l.status] || ''}">
          ${options}
        </select>
        <button data-action="delete" title="Удалить"
          class="text-slate-400 hover:text-red-600 px-2 py-1 rounded-lg hover:bg-red-50">✕</button>
      </div>
    </div>

    <p class="mt-3 text-slate-700 bg-slate-50 rounded-lg px-3 py-2 whitespace-pre-wrap">${escapeHtml(l.request_text)}</p>

    ${
      l.ai_reply
        ? `<div class="mt-3 rounded-lg border border-violet-200 bg-violet-50 p-3">
             <div class="flex items-center justify-between mb-1">
               <span class="text-xs font-semibold text-violet-700">🤖 Ответ ИИ</span>
               <button data-action="copy" class="text-xs text-violet-700 hover:underline">Копировать</button>
             </div>
             <p class="text-sm whitespace-pre-wrap">${escapeHtml(l.ai_reply)}</p>
           </div>`
        : ''
    }

    <div class="mt-4">
      <button data-action="ai"
        class="rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium px-4 py-2 transition disabled:opacity-60">
        ✨ ${l.ai_reply ? 'Сгенерировать заново' : 'Сгенерировать ответ ИИ'}
      </button>
    </div>
  </article>`;
}

// ---------- Обработчики ----------
$('#leadForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const btn = $('#submitBtn');
  btn.disabled = true;
  btn.textContent = 'Сохраняю...';
  try {
    const body = Object.fromEntries(new FormData(form));
    const { telegram } = await api('/api/leads', { method: 'POST', body: JSON.stringify(body) });
    form.reset();
    await loadLeads();
    toast(
      telegram.sent
        ? 'Заявка создана, уведомление отправлено в Telegram ✅'
        : `Заявка создана. Telegram: ${telegram.reason}`
    );
  } catch (err) {
    toast(err.message, false);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Создать заявку';
  }
});

$('#filters').addEventListener('click', (e) => {
  const f = e.target.dataset.filter;
  if (!f) return;
  filter = f;
  renderFilters();
  renderLeads();
});

$('#leads').addEventListener('change', async (e) => {
  if (e.target.dataset.action !== 'status') return;
  const id = e.target.closest('article').dataset.id;
  try {
    await api(`/api/leads/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: e.target.value }),
    });
    await loadLeads();
    toast(`Статус заявки #${id}: ${e.target.value}`);
  } catch (err) {
    toast(err.message, false);
  }
});

$('#leads').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn || btn.dataset.action === 'status') return;
  const card = btn.closest('article');
  const id = card.dataset.id;

  if (btn.dataset.action === 'ai') {
    btn.disabled = true;
    btn.textContent = '⏳ ИИ думает...';
    try {
      const { mode } = await api(`/api/leads/${id}/ai-reply`, { method: 'POST' });
      await loadLeads();
      toast(`Ответ сгенерирован (${AI_LABELS[mode] || mode})`);
    } catch (err) {
      toast(err.message, false);
      btn.disabled = false;
    }
  }

  if (btn.dataset.action === 'copy') {
    const lead = leads.find((l) => String(l.id) === id);
    await navigator.clipboard.writeText(lead.ai_reply);
    toast('Ответ скопирован в буфер обмена');
  }

  if (btn.dataset.action === 'delete') {
    if (!confirm(`Удалить заявку #${id}?`)) return;
    await api(`/api/leads/${id}`, { method: 'DELETE' });
    await loadLeads();
    toast(`Заявка #${id} удалена`);
  }
});

// ---------- Старт ----------
loadConfig().then(loadLeads).catch((err) => toast(err.message, false));
