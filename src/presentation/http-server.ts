import { mkdirSync } from 'node:fs';
import { TelegramDelivery } from '../adapters/telegram-delivery.ts';
import { once } from 'node:events';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { generalRoutes } from './routes/general.ts';
import { createTelegramRoutes } from './routes/telegram.ts';

export async function startHttpServer(port: number, webhookSecret: string) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('PORT must be an integer from 0 to 65535.');
  }

  const app = new Hono();
  app.route('/', generalRoutes);
  mkdirSync('.bot-data', { recursive: true, mode: 0o700 });
  const delivery = new TelegramDelivery('.bot-data/delivery.sqlite');
  app.route('/', createTelegramRoutes(webhookSecret, delivery));
  app.notFound((context) => context.json({ error: 'Not Found' }, 404));

  const server = serve({ fetch: app.fetch, port, hostname: '127.0.0.1' });
  await once(server, 'listening');
  let flushing: Promise<void> | undefined;
  const timer = setInterval(() => {
    flushing ??= delivery.flush().catch(() => console.error('Telegram retry store unavailable'))
      .finally(() => { flushing = undefined; });
  }, 1000);
  server.once('close', async () => {
    clearInterval(timer);
    await flushing;
    await Promise.allSettled(delivery.running.values());
    delivery.db.close();
  });
  return server;
}
