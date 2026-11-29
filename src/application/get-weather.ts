export type WeatherResult =
  | { kind: 'weather'; city: string; country: string; localTime: string; description: string;
      temperature: number; feelsLike: number; wind: number; humidity: number }
  | { kind: 'not-found'; city: string }
  | { kind: 'unavailable' };

export async function getWeather(city: string, getCurrent: (city: string) => Promise<WeatherResult>) {
  const name = city.trim().normalize('NFC');
  if (!name) return { kind: 'missing-city' } as const;

  // WeatherAPI also accepts IPs, coordinates and reserved selectors in its location field.
  const cityName = /^[\p{L}\p{M} .'’,\p{Pd}]+$/u;
  if (!cityName.test(name) || !/\p{L}/u.test(name) || name.toLowerCase() === 'bulk') {
    return { kind: 'not-found', city: name } as const;
  }
  return getCurrent(name);
}
