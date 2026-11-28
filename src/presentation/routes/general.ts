import { Hono } from 'hono';

export const generalRoutes = new Hono();

generalRoutes.get('/health', (context) => context.json({ status: 'ok' }));

generalRoutes.get('/echo', (context) => {
  const text = context.req.query('text');
  if (text === undefined) {
    return context.json({ error: 'Missing query parameter: text' }, 400);
  }

  return context.json({ text });
});
