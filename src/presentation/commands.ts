import { getRate } from '../adapters/frankfurter.ts';
import { getCurrent } from '../adapters/weather-api.ts';
import { convertCurrency } from '../application/convert-currency.ts';
import { getWeather } from '../application/get-weather.ts';

const convertFormat = '/convert <amount> <source currency> <target currency>';
const weatherFormat = '/weather <city>';
const convertHint = `Format: ${convertFormat}\nExample: /convert 100 USD EUR`;
const weatherHint = `Format: ${weatherFormat}\nExample: /weather Paris`;
const help = `Happy to help! Choose a command:
${convertFormat} — convert currencies, e.g. /convert 100 USD EUR
${weatherFormat} — current weather, e.g. /weather Paris`;
const totalFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 });

function formatCurrencyReply(result: Awaited<ReturnType<typeof convertCurrency>>) {
  switch (result.kind) {
    case 'invalid': return `🤔 I couldn't understand the request.\n${convertHint}`;
    case 'unknown': return `❌ Unknown currency (${result.code}).\n${convertHint}`;
    case 'unavailable': return '⚠️ The exchange rate service is unavailable. Please try again later.';
    case 'converted': {
      const { amount, from, to, total, rate, date } = result;
      const rateLabel = date ? `Exchange rate on ${date}` : 'Exchange rate';
      return `💱 ${amount} ${from} = ${totalFormat.format(total)} ${to}\n${rateLabel}: 1 ${from} = ${rate} ${to}`;
    }
  }
}

function formatWeatherReply(result: Awaited<ReturnType<typeof getWeather>>) {
  switch (result.kind) {
    case 'missing-city': return `🤔 Please enter a city name.\n${weatherHint}`;
    case 'not-found': return `❌ Couldn't find the city “${result.city}”.\n${weatherHint}`;
    case 'unavailable': return '⚠️ The weather service is unavailable. Please try again later.';
    case 'weather': return `🌤 ${result.city}, ${result.country} (${result.localTime})
${result.description}, ${result.temperature}°C (feels like ${result.feelsLike}°C)
Wind ${result.wind} km/h, humidity ${result.humidity}%`;
  }
}

export async function commandReply(text: string, firstName: string, showTyping: () => Promise<void>) {
  const [word, ...args] = text.trim().split(/\s+/);
  const match = /^(\/\w+)(?:@(\w+))?$/i.exec(word);
  const username = process.env.TELEGRAM_BOT_USERNAME?.trim().toLowerCase();
  if (match?.[2] && username && match[2].toLowerCase() !== username) return;
  switch (match?.[1].toLowerCase()) {
    case '/start':
      return `👋 Hi${firstName ? ', ' + firstName : ''}! I can convert currencies and show you the current weather.
Try one of these commands:
/convert 100 USD EUR
/weather Paris`;
    case '/convert':
      await showTyping();
      return formatCurrencyReply(await convertCurrency(args, getRate));
    case '/weather':
      await showTyping();
      return formatWeatherReply(await getWeather(args.join(' '), getCurrent));
    default: return help;
  }
}
