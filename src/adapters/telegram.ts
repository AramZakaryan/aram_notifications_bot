export class TelegramError extends Error {
  readonly status: number;
  readonly retryAfter: number;

  constructor(status: number, retryAfter: unknown) {
    super(`Telegram returned status ${status}`);
    this.status = status;
    this.retryAfter = typeof retryAfter === 'number' && Number.isSafeInteger(retryAfter) && retryAfter > 0
      ? retryAfter : 0;
  }
}

async function telegramRequest(method: string, body: object, timeout: number) {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) throw new Error('Set TELEGRAM_BOT_TOKEN.');
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    redirect: 'error', signal: AbortSignal.timeout(timeout), body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.ok !== true) {
    const code = Number.isInteger(result?.error_code) ? result.error_code : 502;
    throw new TelegramError(response.ok ? code : response.status, result?.parameters?.retry_after);
  }
}

export function sendTyping(chatId: number, threadId?: number) {
  return telegramRequest('sendChatAction', { chat_id: chatId, message_thread_id: threadId, action: 'typing' }, 800);
}

export function sendMessage(chatId: number, text: string, threadId?: number) {
  return telegramRequest('sendMessage', { chat_id: chatId, message_thread_id: threadId, text }, 10000);
}
