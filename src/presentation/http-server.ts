import { once } from 'node:events';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { webhookPath } from '../webhook-config.ts';

export async function startHttpServer(port: number, webhookSecret: string) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('PORT must be an integer from 0 to 65535.');
  }

  const app = new Hono();
  app.get('/health', (context) => context.json({ status: 'ok' }));

  app.get('/echo', (context) => {
    const text = context.req.query('text');
    if (text === undefined) {
      return context.json({ error: 'Missing query parameter: text' }, 400);
    }

    return context.json({ text });
  });

  app.post(webhookPath, async (context) => {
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

  app.notFound((context) => context.json({ error: 'Not Found' }, 404));

  const server = serve({ fetch: app.fetch, port, hostname: '127.0.0.1' });
  await once(server, 'listening');
  return server;
}
