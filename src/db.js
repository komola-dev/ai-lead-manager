// Слой работы с базой данных SQLite.
// Используется встроенный модуль node:sqlite (Node.js 22.5+) — без нативной компиляции.
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(here, '..', 'database.db');

export const STATUSES = ['Новая', 'В работе', 'Закрыта'];

const db = new DatabaseSync(DB_PATH);

db.exec(`
  CREATE TABLE IF NOT EXISTS leads (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    client_name  TEXT    NOT NULL,
    phone        TEXT    NOT NULL,
    request_text TEXT    NOT NULL,
    status       TEXT    NOT NULL DEFAULT 'Новая',
    ai_reply     TEXT,
    created_at   TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
`);

export function listLeads() {
  return db.prepare('SELECT * FROM leads ORDER BY id DESC').all();
}

export function getLead(id) {
  return db.prepare('SELECT * FROM leads WHERE id = ?').get(id);
}

export function createLead({ client_name, phone, request_text }) {
  const result = db
    .prepare('INSERT INTO leads (client_name, phone, request_text) VALUES (?, ?, ?)')
    .run(client_name, phone, request_text);
  return getLead(Number(result.lastInsertRowid));
}

export function updateStatus(id, status) {
  db.prepare('UPDATE leads SET status = ? WHERE id = ?').run(status, id);
  return getLead(id);
}

export function saveAiReply(id, aiReply) {
  db.prepare('UPDATE leads SET ai_reply = ? WHERE id = ?').run(aiReply, id);
  return getLead(id);
}

export function deleteLead(id) {
  return db.prepare('DELETE FROM leads WHERE id = ?').run(id).changes > 0;
}
