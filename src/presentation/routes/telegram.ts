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
    return context.json({ ok: true });
  });

  return routes;
}
