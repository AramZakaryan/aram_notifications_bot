import { isCityName, type WeatherResult } from './get-weather.ts';

export async function compareWeather(names: string[], getCurrent: (city: string) => Promise<WeatherResult>) {
  const cities = names.map(name => name.trim().normalize('NFC'));
  if (cities.length !== 2 || !cities.every(isCityName)) return { kind: 'invalid' } as const;

  const [firstCity, secondCity] = cities;
  const firstLookup = getCurrent(firstCity);
  const secondLookup = firstCity.toLowerCase() === secondCity.toLowerCase() ? firstLookup : getCurrent(secondCity);
  const [first, second] = await Promise.all([firstLookup, secondLookup]);
  const readings = [{ city: firstCity, result: first }, { city: secondCity, result: second }];
  if (first.kind !== 'weather' || second.kind !== 'weather') return { kind: 'incomplete', readings } as const;

  return {
    kind: 'compared', readings,
    temperatureGap: Math.abs(first.temperature - second.temperature),
    warmerCity: first.temperature >= second.temperature ? first.city : second.city,
    windGap: Math.abs(first.wind - second.wind),
    windierCity: first.wind >= second.wind ? first.city : second.city,
  } as const;
}
