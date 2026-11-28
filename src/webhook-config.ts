export const webhookPath = '/telegram/webhook';

export function getWebhookSecret(): string {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || !/^[A-Za-z0-9_-]{1,256}$/.test(secret)) {
    throw new Error('Set TELEGRAM_WEBHOOK_SECRET to 1–256 letters, digits, underscores or hyphens.');
  }
  return secret;
}
