import { setTimeout as delay } from 'node:timers/promises';
import { sendReceipt } from '../../adapters/telegram.ts';
import { Hono } from 'hono';
import { webhookPath } from '../../config/webhook.ts';

export function createTelegramRoutes(webhookSecret: string) {
  const routes = new Hono();
  routes.post(webhookPath, async (context) => {
    if (context.req.header('X-Telegram-Bot-Api-Secret-Token') !== webhookSecret) {
      return context.json({ error: 'Forbidden' }, 403);
    }

    let update;
    try {
      update = await context.req.json();
    } catch {
      return context.json({ error: 'Invalid JSON' }, 400);
    }
    if (!Number.isSafeInteger(update?.update_id)) {
      return context.json({ error: 'Invalid Telegram update' }, 400);
    }
    console.log(JSON.stringify(update, null, 2));
    const message = update.message;
    if (typeof message?.text === 'string' && message.text.length > 0) {
      if (!Number.isSafeInteger(message.chat?.id)) {
        return context.json({ error: 'Invalid Telegram chat' }, 400);
      }
      await delay(5000);
      try {
        await sendReceipt(message.chat.id, message.text, message.message_thread_id);
      } catch {
        console.error('Could not send Telegram receipt for update', update.update_id);
        return context.json({ error: 'Telegram delivery failed' }, 502);
      }
    }
    return context.json({ ok: true });
  });

  return routes;
}
