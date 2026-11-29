import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { sendMessage, sendTyping, TelegramError } from './telegram.ts';

const leaseMs = 60_000;
const retentionMs = 48 * 60 * 60 * 1000;

// Telegram omits the scope of a 429. Any active deadline pauses this bot.
const botAvailable = `NOT EXISTS (
  SELECT 1 FROM chat_cooldowns WHERE until_ms > ?
)`;

export class TelegramDelivery {
  readonly db: DatabaseSync;
  readonly running = new Map<number, Promise<boolean>>();
  readonly now: () => number;

  constructor(path: string, now = Date.now) {
    this.db = new DatabaseSync(path);
    this.now = now;
    this.db.exec(`
      PRAGMA busy_timeout = 5000;
      PRAGMA journal_mode = WAL;
      PRAGMA secure_delete = ON;
      CREATE TABLE IF NOT EXISTS deliveries (
        id INTEGER PRIMARY KEY, state TEXT NOT NULL, due INTEGER NOT NULL, owner TEXT,
        chat INTEGER, topic INTEGER, reply TEXT, attempts INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS chat_cooldowns (chat INTEGER PRIMARY KEY, until_ms INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS deliveries_due ON deliveries(state, due);
    `);
  }

  private pause(chat: number, until: number) {
    this.db.prepare(`INSERT INTO chat_cooldowns (chat, until_ms) VALUES (?, ?)
      ON CONFLICT(chat) DO UPDATE SET until_ms=MAX(until_ms, excluded.until_ms)`).run(chat, until);
  }

  async showTyping(chat: number, topic?: number) {
    if (!this.db.prepare(`SELECT 1 WHERE ${botAvailable}`).get(this.now())) return;
    try {
      await sendTyping(chat, topic);
    } catch (error) {
      if (error instanceof TelegramError && error.status === 429) {
        this.pause(chat, this.now() + Math.max(1, error.retryAfter) * 1000);
      }
      console.warn('Telegram typing action unavailable');
    }
  }

  handle(id: number, chat: number, topic: number | undefined, prepare: () => Promise<string | undefined>) {
    const existing = this.running.get(id);
    if (existing) return existing;
    const task = this.prepareAndDeliver(id, chat, topic, prepare).finally(() => this.running.delete(id));
    this.running.set(id, task);
    return task;
  }

  private async prepareAndDeliver(id: number, chat: number, topic: number | undefined, prepare: () => Promise<string | undefined>) {
    const owner = randomUUID();
    const now = this.now();
    const claim = this.db.prepare(`
      INSERT INTO deliveries (id,state,due,owner) VALUES (?, 'preparing', ?, ?)
      ON CONFLICT(id) DO UPDATE SET due=excluded.due, owner=excluded.owner
      WHERE state='preparing' AND due<=?
    `).run(id, now + leaseMs, owner, now);
    if (!claim.changes) {
      return this.db.prepare('SELECT state FROM deliveries WHERE id=?').get(id)?.state !== 'preparing';
    }
    try {
      const reply = await prepare();
      if (!reply) {
        return !!this.finish(id, owner);
      }
      const saved = this.db.prepare(`UPDATE deliveries SET state='pending', chat=?, topic=?, reply=?, due=?, owner=NULL
        WHERE id=? AND owner=?`).run(chat, topic ?? null, reply, this.now(), id, owner);
      if (!saved.changes) return false;
    } catch (error) {
      this.db.prepare("DELETE FROM deliveries WHERE id=? AND owner=? AND state='preparing'").run(id, owner);
      throw error;
    }
    await this.deliver(id);
    return true;
  }

  private finish(id: number, owner: string) {
    return this.db.prepare(`UPDATE deliveries SET state='done', due=?, owner=NULL, chat=NULL, topic=NULL, reply=NULL
      WHERE id=? AND owner=?`).run(this.now() + retentionMs, id, owner).changes;
  }

  private async deliver(id: number) {
    const owner = randomUUID();
    // A crashed sender becomes eligible again after the lease, including after restart.
    const now = this.now();
    const row = this.db.prepare(`UPDATE deliveries SET due=?, owner=? WHERE id=? AND state='pending' AND due<=? AND ${botAvailable}
      RETURNING chat, topic, reply, attempts`).get(now + leaseMs, owner, id, now, now);
    if (!row) return;
    const characters = Array.from(String(row.reply));
    const chunk = characters.slice(0, 4096).join('');
    try {
      await sendMessage(Number(row.chat), chunk, row.topic === null ? undefined : Number(row.topic));
    } catch (error) {
      const status = error instanceof TelegramError ? error.status : 0;
      if (status >= 400 && status < 500 && ![401, 408, 429].includes(status)) {
        this.finish(id, owner);
        console.warn('Telegram delivery rejected', id, status);
        return;
      }
      const backoff = Math.min(300, 2 ** Math.min(Number(row.attempts), 9));
      const delay = Math.max(backoff, error instanceof TelegramError ? error.retryAfter : 0);
      const due = this.now() + delay * 1000;
      if (status === 429) this.pause(Number(row.chat), due);
      this.db.prepare(`UPDATE deliveries SET attempts=attempts+1, due=?, owner=NULL WHERE id=? AND owner=?`)
        .run(due, id, owner);
      console.warn('Telegram delivery deferred', id, status, delay);
      return;
    }
    if (characters.length <= 4096) {
      this.finish(id, owner);
      console.info('Telegram reply delivered', id);
      return;
    }
    // Checkpoint each accepted chunk so a later rate limit only retries the remainder.
    this.db.prepare('UPDATE deliveries SET reply=?, due=?, attempts=0, owner=NULL WHERE id=? AND owner=?')
      .run(characters.slice(4096).join(''), this.now(), id, owner);
  }

  async flush() {
    const now = this.now();
    this.db.prepare("DELETE FROM deliveries WHERE state='done' AND due<=?").run(now);
    this.db.prepare("DELETE FROM deliveries WHERE state='preparing' AND due<?").run(now - retentionMs);
    this.db.prepare('DELETE FROM chat_cooldowns WHERE until_ms<=?').run(now);
    const rows = this.db.prepare(`SELECT id FROM deliveries WHERE state='pending' AND due<=? AND ${botAvailable}
      ORDER BY due LIMIT 32`).all(now, now);
    for (const row of rows) await this.deliver(Number(row.id));
  }
}
