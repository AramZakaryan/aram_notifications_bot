import type { WeatherResult } from '../application/get-weather.ts';

export async function getCurrent(city: string): Promise<WeatherResult> {
  const key = process.env.WEATHER_API_KEY?.trim();
  if (!key) return { kind: 'unavailable' };
  const url = new URL('https://api.weatherapi.com/v1/current.json');
  url.search = new URLSearchParams({ key, q: city, lang: 'en' }).toString();
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(3500), redirect: 'error' });
    const data = await response.json();
    if (response.status === 400 && data?.error?.code === 1006) return { kind: 'not-found', city };
    if (response.ok) {
      const { location, current } = data;
      const description = current?.condition?.text;
      if ([location?.name, location?.country, location?.localtime, description].every(v => typeof v === 'string' && v.length)
        && [current?.temp_c, current?.feelslike_c, current?.wind_kph, current?.humidity].every(Number.isFinite)) {
        return { kind: 'weather', city: location.name, country: location.country, localTime: location.localtime,
          description, temperature: current.temp_c, feelsLike: current.feelslike_c,
          wind: current.wind_kph, humidity: current.humidity };
      }
    }
  } catch {
    // Fetch errors may contain the URL, including the API key.
  }
  return { kind: 'unavailable' };
}
