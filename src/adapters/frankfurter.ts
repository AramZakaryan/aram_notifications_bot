import type { RateResult } from '../application/convert-currency.ts';

export async function getRate(from: string, to: string): Promise<RateResult> {
  try {
    const url = `https://api.frankfurter.dev/v2/rate/${from.toLowerCase()}/${to.toLowerCase()}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(3500), redirect: 'error' });
    const quote = await response.json();
    if (response.status === 422 && typeof quote?.message === 'string') {
      const code = /invalid currency:\s*([a-z]{3})\b/i.exec(quote.message)?.[1].toUpperCase();
      if (code === from || code === to) return { kind: 'unknown', code };
    }
    if (response.ok && quote?.base === from && quote.quote === to && Number.isFinite(quote.rate)
      && quote.rate > 0 && typeof quote.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(quote.date)) {
      return { kind: 'rate', rate: quote.rate, date: quote.date };
    }
  } catch {
    // Timeouts and invalid responses use the same service-unavailable reply.
  }
  return { kind: 'unavailable' };
}
