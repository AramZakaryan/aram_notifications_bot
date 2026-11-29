import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTelegramRoutes } from '../src/presentation/routes/telegram.ts';

const greeting = 'I can convert currencies, show current weather and compare two cities.';
const help = 'Happy to help! Choose a command:\n/convert <amount> <source currency> <target currency> — convert currencies, e.g. /convert 100 USD EUR\n/weather <city> — current weather, e.g. /weather Paris\n/compare <first city> | <second city> — compare weather, e.g. /compare Paris | London';

function fixture(t, provider, telegram) {
  let nextId = 1;
  const routes = createTelegramRoutes('test-secret');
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
  return { update, message, requests, replies, calls, logs };
}

process.env.TELEGRAM_BOT_TOKEN = 'test';
process.env.TELEGRAM_BOT_USERNAME = 'MyBot';
process.env.WEATHER_API_KEY = 'test-key';

test('routes greetings, unknown commands and media, and ignores edits and foreign commands', async t => {
  const { message, update, calls, requests } = fixture(t);
  assert.equal(await message('  /START@mybot  ', { from: { first_name: 'Anya' } }),
    `👋 Hi, Anya! ${greeting}\nTry one of these commands:\n/convert 100 USD EUR\n/weather Paris\n/compare Paris | London`);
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
  assert.match(output, /Could not deliver reply/);
  for (const value of privateValues) assert.equal(output.includes(value), false);
});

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

function weather(city, temperature, wind) {
  return Response.json({
    location: { name: city, country: 'US', localtime: '2026-11-11 14:30' },
    current: { condition: { text: 'Clear' }, temp_c: temperature, feelslike_c: temperature, wind_kph: wind, humidity: 60 },
  });
}

test('compares two concurrent lookups in input order and replies in the original topic', async t => {
  const first = Promise.withResolvers();
  const second = Promise.withResolvers();
  const f = fixture(t, url => url.searchParams.get('q') === 'New York' ? first.promise : second.promise);
  const reply = f.message('/COMPARE@MyBot New York  |  Los Angeles');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(f.requests.map(url => url.searchParams.get('q')), ['New York', 'Los Angeles']);
  second.resolve(weather('Los Angeles', 18.1, 10));
  first.resolve(weather('New York', 12.7, 18));
  assert.equal(await reply, 'New York, US — Clear, 12.7°C, wind 18 km/h\nLos Angeles, US — Clear, 18.1°C, wind 10 km/h\nLos Angeles is 5.4°C warmer. Wind is 8 km/h stronger in New York.');
  assert.deepEqual(f.calls.map(c => [c.method, c.body.chat_id, c.body.message_thread_id]),
    [['sendChatAction', -42, 5], ['sendMessage', -42, 5]]);
});

test('validates both cities before looking up either one', async t => {
  const f = fixture(t);
  for (const input of ['', 'Paris London', '| London', 'Paris |', 'Paris || Rome', 'Paris | Rome | London', 'Paris | auto:ip', '8.8.8.8 | Paris']) {
    assert.equal(await f.message('/compare ' + input),
      'Please enter two city names separated by |.\nFormat: /compare <first city> | <second city>\nExample: /compare New York | Los Angeles');
  }
  assert.equal(f.requests.length, 0);
});

test('handles identical cities with one request and evaluates each tie independently', async t => {
  const f = fixture(t, url => {
    const city = url.searchParams.get('q');
    return weather(city, city === 'Rome' ? 21 : 18, city === 'London' ? 10 : 12);
  });
  assert.match(await f.message('/compare Paris|pARis'), /Both cities have the same temperature\. Wind speed is the same in both cities\.$/);
  assert.equal(f.requests.length, 1);
  assert.match(await f.message('/compare Paris|London'), /Both cities have the same temperature\. Wind is 2 km\/h stronger in Paris\.$/);
  assert.match(await f.message('/compare Paris|Rome'), /Rome is 3°C warmer\. Wind speed is the same in both cities\.$/);
});

test('reports lookup failures on either side without losing the available reading', async t => {
  const f = fixture(t, url => {
    switch (url.searchParams.get('q')) {
      case 'Paris': return weather('Paris', 18, 12);
      case 'Unknown': return Response.json({ error: { code: 1006 } }, { status: 400 });
      default: throw new Error('timeout');
    }
  });
  const paris = 'Paris, US — Clear, 18°C, wind 12 km/h';
  const unknown = "Couldn't find the city “Unknown”.";
  const timeout = 'Weather unavailable for Rome. Please try again later.';
  assert.equal(await f.message('/compare Unknown | Paris'), unknown + '\n' + paris);
  assert.equal(await f.message('/compare Paris | Rome'), paris + '\n' + timeout);
  assert.equal(await f.message('/compare Rome | Unknown'), timeout + '\n' + unknown);
});
