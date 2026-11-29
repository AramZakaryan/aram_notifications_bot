import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTelegramRoutes } from '../src/presentation/routes/telegram.ts';

const routes = createTelegramRoutes('test-secret');
const greeting = 'I can convert currencies and show you the current weather.';
const help = 'Happy to help! Choose a command:\n/convert <amount> <source currency> <target currency> — convert currencies, e.g. /convert 100 USD EUR\n/weather <city> — current weather, e.g. /weather Paris';

function fixture(t, provider) {
  t.mock.method(console, 'log', () => {});
  const calls = [];
  const replies = [];
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input);
    if (url.hostname === 'api.telegram.org') {
      const body = JSON.parse(init.body);
      calls.push({ method: url.pathname.split('/').pop(), body });
      if (body.text) replies.push(body.text);
      return Response.json({ ok: true });
    }
    requests.push(url);
    return provider?.(url) ?? Response.json({}, { status: 500 });
  });
  async function update(fields, secret = 'test-secret') {
    return routes.request('/telegram/webhook', {
      method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': secret },
      body: JSON.stringify({ update_id: 123, ...fields }),
    });
  }
  async function message(text, extra = {}) {
    const count = replies.length;
    const response = await update({ message: { chat: { id: -42 }, message_thread_id: 5, text, ...extra } });
    assert.equal(response.status, 200);
    return replies[count];
  }
  return { update, message, requests, replies, calls };
}

process.env.TELEGRAM_BOT_TOKEN = 'test';
process.env.TELEGRAM_BOT_USERNAME = 'MyBot';
process.env.WEATHER_API_KEY = 'test-key';

test('routes greetings, unknown commands and media, and ignores edits and foreign commands', async t => {
  const { message, update, calls, requests } = fixture(t);
  assert.equal(await message('  /START@mybot  ', { from: { first_name: 'Anya' } }),
    `👋 Hi, Anya! ${greeting}\nTry one of these commands:\n/convert 100 USD EUR\n/weather Paris`);
  assert.ok((await message('/start')).startsWith('👋 Hi!'));
  for (const input of ['hello', '/foo', undefined]) assert.equal(await message(input, { sticker: {} }), help);
  assert.equal(await message('/weather@OtherBot Paris'), undefined);
  assert.equal((await update({ edited_message: { text: '/start' } })).status, 200);
  assert.equal((await update({ message: { chat: { id: 1 }, text: '/start' } }, 'wrong')).status, 403);
  assert.equal(calls.length, 5);
  assert.equal(requests.length, 0);
  assert.ok(calls.every(({ body }) => body.chat_id === -42 && body.message_thread_id === 5));
});

test('converts at the provider rate and date, with grouped and rounded output', async t => {
  const { message, requests, calls } = fixture(t, () => Response.json({
    base: 'USD', quote: 'EUR', rate: 0.89318, date: '2026-11-10',
  }));
  assert.equal(await message('  /Convert@MyBot   1234,5  usd   eur  '),
    '💱 1234.5 USD = 1,102.6307 EUR\nExchange rate on 2026-11-10: 1 USD = 0.89318 EUR');
  assert.equal(requests[0].href, 'https://api.frankfurter.dev/v2/rate/usd/eur');
  assert.deepEqual(calls.map(c => c.method), ['sendChatAction', 'sendMessage']);
  assert.match(await message('/convert 12 eur EUR'), /12 EUR = 12 EUR\nExchange rate: 1 EUR = 1 EUR/);
  for (const input of ['', '0 USD EUR', '-1 USD EUR', 'abc USD EUR', '1 USD', '1 USD E1R', '1 USD EUR extra']) {
    assert.match(await message('/convert ' + input), /couldn't understand the request\.\nFormat:/);
  }
  assert.equal(requests.length, 1);
});

test('keeps unsupported currencies distinct from network failures', async t => {
  const { message } = fixture(t, url => {
    if (url.pathname.endsWith('/xxx')) return Response.json({ message: 'invalid currency: XXX' }, { status: 422 });
    throw new TypeError('network error');
  });
  assert.match(await message('/convert 100 USD XXX'), /Unknown currency \(XXX\)\.\nFormat:/);
  assert.match(await message('/convert 100 USD EUR'), /exchange rate service is unavailable/);
});

test('requests the full city name and formats current conditions', async t => {
  const { message, requests } = fixture(t, () => Response.json({
    location: { name: 'New York', country: 'United States', localtime: '2026-11-11 14:30' },
    current: { condition: { text: 'Overcast' }, temp_c: 3, feelslike_c: -0.4, wind_kph: 14.4, humidity: 81 },
  }));
  assert.equal(await message('/Weather@MyBot  New   York'),
    '🌤 New York, United States (2026-11-11 14:30)\nOvercast, 3°C (feels like -0.4°C)\nWind 14.4 km/h, humidity 81%');
  assert.equal(requests[0].pathname, '/v1/current.json');
  assert.deepEqual(Object.fromEntries(requests[0].searchParams), { key: 'test-key', q: 'New York', lang: 'en' });
});

test('weather input, location and service errors have distinct replies', async t => {
  const { message, requests } = fixture(t, url => url.searchParams.get('q') === 'Nowhereville'
    ? Response.json({ error: { code: 1006 } }, { status: 400 })
    : Response.json({ error: { code: 2006 } }, { status: 401 }));
  assert.match(await message('/weather'), /enter a city name\.\nFormat:/);
  assert.match(await message('/weather Nowhereville'), /find the city “Nowhereville”\.\nFormat:/);
  const unavailable = '⚠️ The weather service is unavailable. Please try again later.';
  assert.equal(await message('/weather Paris'), unavailable);
  delete process.env.WEATHER_API_KEY;
  try { assert.equal(await message('/weather Paris'), unavailable); }
  finally { process.env.WEATHER_API_KEY = 'test-key'; }
  assert.equal(requests.length, 2);
});
