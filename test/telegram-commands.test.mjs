import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTelegramRoutes } from '../src/presentation/routes/telegram.ts';

import { TelegramDelivery } from '../src/adapters/telegram-delivery.ts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const greeting = 'I can convert currencies and show you the current weather.';
const help = 'Happy to help! Choose a command:\n/convert <amount> <source currency> <target currency> — convert currencies, e.g. /convert 100 USD EUR\n/weather <city> — current weather, e.g. /weather Paris';

function fixture(t, provider, telegram, path = ':memory:') {
  let now = Date.now();
  let nextId = 1;
  const delivery = new TelegramDelivery(path, () => now);
  t.after(() => { if (delivery.db.isOpen) delivery.db.close(); });
  const routes = createTelegramRoutes('test-secret', delivery);
  const logs = [];
  for (const level of ['log', 'info', 'warn', 'error']) {
    t.mock.method(console, level, (...args) => logs.push(JSON.stringify(args)));
  }
  const calls = [];
  const replies = [];
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input);
    if (url.hostname === 'api.telegram.org') {
      const body = JSON.parse(init.body);
      calls.push({ method: url.pathname.split('/').pop(), body });
      const failure = telegram?.(calls.at(-1));
      if (failure) return failure;
      if (body.text) replies.push(body.text);
      return Response.json({ ok: true });
    }
    requests.push(url);
    return provider?.(url) ?? Response.json({}, { status: 500 });
  });
  async function update(fields, secret = 'test-secret') {
    return routes.request('/telegram/webhook', {
      method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': secret },
      body: JSON.stringify({ update_id: nextId++, ...fields }),
    });
  }
  async function message(text, extra = {}) {
    const count = replies.length;
    const response = await update({ message: { chat: { id: -42 }, message_thread_id: 5, text, ...extra } });
    assert.equal(response.status, 200);
    return replies[count];
  }
  return { update, message, requests, replies, calls, delivery, logs, advance: ms => { now += ms; }, now: () => now };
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

test('honors retry_after across restart and sends the saved reply once', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'telegram-retry-'));
  const path = join(dir, 'bot.sqlite');
  let limited = true;
  const f = fixture(t, undefined, ({ method }) => {
    if (method === 'sendMessage' && limited) {
      limited = false;
      return Response.json({ ok: false, error_code: 429, parameters: { retry_after: 7 } }, { status: 429 });
    }
  }, path);
  const fields = { update_id: 80, message: { chat: { id: -42 }, message_thread_id: 3, text: '/weather Paris' } };
  assert.equal((await f.update(fields)).status, 200);
  assert.equal(f.replies.length, 0);
  assert.equal((await f.update(fields)).status, 200);
  f.delivery.db.close();
  const resumed = new TelegramDelivery(path, f.now);
  try {
    f.advance(6999);
    await resumed.flush();
    assert.equal(f.calls.filter(c => c.method === 'sendMessage').length, 1);
    f.advance(1);
    await resumed.flush();
    await resumed.flush();
    assert.equal(await resumed.handle(80, -42, 3, async () => assert.fail('already processed')), true);
    const sends = f.calls.filter(c => c.method === 'sendMessage');
    assert.equal(sends.length, 2);
    assert.deepEqual(sends[1].body, sends[0].body);
    assert.equal(sends[1].body.message_thread_id, 3);
    assert.equal(f.requests.length, 1);
    assert.equal(f.replies.length, 1);
  } finally {
    resumed.db.close();
    t.after(() => rmSync(dir, { recursive: true, force: true }));
  }
});

test('coalesces overlapping and subsequent copies before weather lookup', async t => {
  const started = Promise.withResolvers();
  const result = Promise.withResolvers();
  const f = fixture(t, () => { started.resolve(); return result.promise; });
  const fields = { update_id: 90, message: { chat: { id: 1 }, text: '/weather Paris' } };
  const first = f.update(fields);
  await started.promise;
  const duplicate = f.update(fields);
  await new Promise(resolve => setImmediate(resolve));
  result.resolve(Response.json({}, { status: 503 }));
  for (const response of await Promise.all([first, duplicate, f.update(fields)])) assert.equal(response.status, 200);
  assert.equal((await f.update(fields)).status, 200);
  assert.equal(f.requests.length, 1);
  assert.equal(f.replies.length, 1);
  assert.equal(f.calls.filter(c => c.method === 'sendChatAction').length, 1);
});

test('logs outcomes without incoming content, profile, contacts or Telegram error descriptions', async t => {
  const privateValues = ['Unlisted Person', 'private-handle', '+15550101234', 'private free text', 'secret-chat-812', '8675309'];
  const f = fixture(t, undefined, ({ body }) => body.text?.startsWith('👋')
    ? Response.json({ ok: false, description: privateValues.join(' ') }, { status: 403 }) : undefined);
  const details = { chat: { id: 8675309, title: privateValues[4] }, from: { first_name: privateValues[0], username: privateValues[1] } };
  for (const fields of [{ contact: { phone_number: privateValues[2] } }, { text: privateValues[3] }, { text: '/start' }]) {
    assert.equal((await f.update({ message: { ...details, ...fields } })).status, 200);
  }
  const output = f.logs.join('\n');
  assert.match(output, /delivered/);
  assert.match(output, /rejected/);
  for (const value of privateValues) assert.equal(output.includes(value), false);
});

test('retries a transient failure on a later chunk without repeating accepted text', async t => {
  let sent = 0;
  const f = fixture(t, undefined, () => ++sent === 2 ? Response.json({}, { status: 503 }) : undefined);
  await f.delivery.handle(55, 1, undefined, async () => 'a'.repeat(4096) + 'tail');
  await f.delivery.flush();
  f.advance(1000);
  await f.delivery.flush();
  assert.deepEqual(f.replies, ['a'.repeat(4096), 'tail']);
});

test('a bot cooldown survives restart and applies across chats and topics', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'telegram-cooldown-'));
  const path = join(dir, 'bot.sqlite');
  const f = fixture(t, undefined, () => f.calls.length === 1
    ? Response.json({ parameters: { retry_after: 30 } }, { status: 429 }) : undefined, path);
  await f.delivery.handle(1, -42, 1, async () => 'first');
  f.delivery.db.close();
  const resumed = new TelegramDelivery(path, f.now);
  try {
    f.advance(100);
    await resumed.handle(2, -42, 2, async () => 'second');
    f.advance(100);
    await resumed.handle(3, -42, undefined, async () => 'third');
    await resumed.handle(4, -43, undefined, async () => 'other chat');
    f.advance(29799);
    await resumed.flush();
    assert.deepEqual(f.calls.map(c => c.body.text), ['first']);
    f.advance(1);
    await resumed.flush();
    assert.deepEqual(f.replies.sort(), ['first', 'other chat', 'second', 'third']);
  } finally {
    resumed.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a 429 inside a flush gates the batch and later flushes across chats', async t => {
  let phase = 'seed';
  const f = fixture(t, undefined, () => {
    if (phase === 'seed') return Response.json({}, { status: 503 });
    if (phase === 'limit') {
      phase = 'open';
      return Response.json({ parameters: { retry_after: 30 } }, { status: 429 });
    }
  });
  for (let id = 1; id <= 34; id++) {
    await f.delivery.handle(id, id === 34 ? 2 : 1, undefined, async () => String(id));
  }
  f.advance(1000);
  phase = 'limit';
  const before = f.calls.length;
  await f.delivery.flush();
  await f.delivery.flush();
  assert.deepEqual(f.calls.slice(before).map(call => call.body.chat_id), [1]);
});

for (const limitedMethod of ['sendChatAction', 'sendMessage']) {
  test(`a 429 from ${limitedMethod} suspends typing and replies across chats`, async t => {
    let limited = false;
    const f = fixture(t, undefined, ({ method }) => {
      if (!limited && method === limitedMethod) {
        limited = true;
        return Response.json({ parameters: { retry_after: 30 } }, { status: 429 });
      }
    });
    const command = '/convert 1 EUR EUR';
    await f.message(command);
    const before = f.calls.length;
    for (const id of [-43, -44]) {
      f.advance(100);
      await f.message(command, { chat: { id } });
    }
    f.advance(29799);
    await f.delivery.flush();
    assert.equal(f.calls.length, before);
    f.advance(1);
    await f.delivery.flush();
    assert.equal(f.replies.length, 3);
    assert.equal(f.calls.filter(c => c.method === 'sendChatAction').length, 1);
    await f.message(command);
    assert.deepEqual(f.calls.slice(-2).map(c => c.method), ['sendChatAction', 'sendMessage']);
  });
}

test('weather rejects provider selectors, IPs and coordinates before a lookup', async t => {
  const f = fixture(t);
  for (const location of ['auto:ip', 'AuTo:IP', '8.8.8.8', '2001:db8::1', '-12.5, 45.6',
    'iata:CDG', 'metar:EGLL', 'id:123', 'bulk', '...']) {
    assert.ok((await f.message('/weather ' + location)).startsWith(`❌ Couldn't find the city “${location}”.`));
  }
  assert.equal(f.requests.length, 0);
});

test('weather accepts international place names and punctuation', async t => {
  const f = fixture(t);
  for (const city of ['Երևան', 'São Paulo', 'St. John’s', 'Aix-en-Provence', 'Paris, France', 'नई दिल्ली']) {
    await f.message('/weather ' + city);
  }
  assert.deepEqual(f.requests.map(url => url.searchParams.get('q')),
    ['Երևան', 'São Paulo', 'St. John’s', 'Aix-en-Provence', 'Paris, France', 'नई दिल्ली']);
});
