export type WeatherResult =
  | { kind: 'weather'; city: string; country: string; localTime: string; description: string;
      temperature: number; feelsLike: number; wind: number; humidity: number }
  | { kind: 'not-found'; city: string }
  | { kind: 'unavailable' };

export async function getWeather(city: string, getCurrent: (city: string) => Promise<WeatherResult>) {
  if (!city.trim()) return { kind: 'missing-city' } as const;
  return getCurrent(city.trim());
}
