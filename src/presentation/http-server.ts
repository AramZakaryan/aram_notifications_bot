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
  app.route('/', createTelegramRoutes(webhookSecret));
  app.notFound((context) => context.json({ error: 'Not Found' }, 404));

  const hostname = process.env.RENDER === 'true' ? '0.0.0.0' : '127.0.0.1';
  const server = serve({ fetch: app.fetch, port, hostname });
  await once(server, 'listening');
  return server;
}
