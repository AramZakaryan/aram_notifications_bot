import type { TelegramDelivery } from '../../adapters/telegram-delivery.ts';
import { sendTyping } from '../../adapters/telegram.ts';
import { commandReply } from '../commands.ts';
import { Hono } from 'hono';
import { webhookPath } from '../../config/webhook.ts';

export function createTelegramRoutes(webhookSecret: string, delivery: TelegramDelivery) {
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
    const message = update.message;
    if (!message) return context.json({ ok: true });
    const chatId = message.chat?.id;
    if (!Number.isSafeInteger(chatId)) return context.json({ error: 'Invalid Telegram chat' }, 400);

    const threadId = message.message_thread_id;
    const text = typeof message.text === 'string' ? message.text : '';
    const firstName = typeof message.from?.first_name === 'string' ? message.from.first_name.trim() : '';
    const accepted = await delivery.handle(update.update_id, chatId, threadId, () =>
      commandReply(text, firstName, async () => {
        try {
          await sendTyping(chatId, threadId);
        } catch {
          console.warn('Could not show typing for update', update.update_id);
        }
      }));
    if (!accepted) return context.json({ error: 'Update still being prepared' }, 503);
    return context.json({ ok: true });
  });

  return routes;
}
