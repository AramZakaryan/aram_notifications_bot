export async function sendReceipt(chatId: number, text: string, threadId?: number) {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) throw new Error('Set TELEGRAM_BOT_TOKEN.');

  const characters = Array.from(`Your message received: ${text}`);
  const limit = 4096;
  for (let offset = 0; offset < characters.length; offset += limit) {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        chat_id: chatId,
        message_thread_id: threadId,
        text: characters.slice(offset, offset + limit).join(''),
      }),
    });
    if (!response.ok || (await response.json()).ok !== true) {
      throw new Error('Telegram rejected the receipt.');
    }
  }
}
