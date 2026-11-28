import { getWebhookSecret, webhookPath } from '../config/webhook.ts';

async function registerWebhook() {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) throw new Error('Set TELEGRAM_BOT_TOKEN.');
  const base = URL.parse(process.env.PUBLIC_BASE_URL ?? '');
  if (base?.protocol !== 'https:' || base.username || base.password ||
      base.pathname !== '/' || base.search || base.hash) {
    throw new Error('Set PUBLIC_BASE_URL to the public HTTPS origin.');
  }

  const url = new URL(webhookPath, base).href;
  const secret = getWebhookSecret();
  const response = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
    body: JSON.stringify({ url, secret_token: secret, allowed_updates: ['message'] }),
  });
  if (!response.ok || (await response.json()).ok !== true) {
    throw new Error(`Telegram rejected webhook registration (HTTP ${response.status}).`);
  }
  console.log(`Registered webhook: ${url}`);
}

try {
  await registerWebhook();
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Webhook registration failed.');
  process.exitCode = 1;
}
