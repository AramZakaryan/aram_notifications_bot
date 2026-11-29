async function telegramRequest(method: string, body: object, timeout: number) {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) throw new Error('Set TELEGRAM_BOT_TOKEN.');
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    redirect: 'error', signal: AbortSignal.timeout(timeout), body: JSON.stringify(body),
  });
  if (!response.ok || (await response.json()).ok !== true) throw new Error(`Telegram rejected ${method}.`);
}

export function sendTyping(chatId: number, threadId?: number) {
  return telegramRequest('sendChatAction', { chat_id: chatId, message_thread_id: threadId, action: 'typing' }, 800);
}

export async function sendMessage(chatId: number, text: string, threadId?: number) {
  const characters = Array.from(text);
  for (let offset = 0; offset < characters.length; offset += 4096) {
    await telegramRequest('sendMessage', {
      chat_id: chatId, message_thread_id: threadId, text: characters.slice(offset, offset + 4096).join(''),
    }, 10000);
  }
}
