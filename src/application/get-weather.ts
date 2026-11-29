export type WeatherResult =
  | { kind: 'weather'; city: string; country: string; localTime: string; description: string;
      temperature: number; feelsLike: number; wind: number; humidity: number }
  | { kind: 'not-found'; city: string }
  | { kind: 'unavailable' };

export function isCityName(name: string) {
  // WeatherAPI also accepts IPs, coordinates and reserved selectors in its location field.
  const cityName = /^[\p{L}\p{M} .'’,\p{Pd}]+$/u;
  return cityName.test(name) && /\p{L}/u.test(name) && name.toLowerCase() !== 'bulk';
}

export async function getWeather(city: string, getCurrent: (city: string) => Promise<WeatherResult>) {
  const name = city.trim().normalize('NFC');
  if (!name) return { kind: 'missing-city' } as const;

  if (!isCityName(name)) return { kind: 'not-found', city: name } as const;
  return getCurrent(name);
}
