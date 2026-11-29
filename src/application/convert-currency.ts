export type RateResult =
  | { kind: 'rate'; rate: number; date: string }
  | { kind: 'unknown'; code: string }
  | { kind: 'unavailable' };

type ConversionResult =
  | { kind: 'converted'; amount: number; from: string; to: string; total: number; rate: number; date?: string }
  | { kind: 'invalid' }
  | Exclude<RateResult, { kind: 'rate' }>;

export async function convertCurrency(
  args: string[],
  getRate: (from: string, to: string) => Promise<RateResult>,
): Promise<ConversionResult> {
  const [input, source, target] = args;
  if (args.length !== 3 || !/^\d+(?:[.,]\d+)?$/.test(input)
    || !/^[a-z]{3}$/i.test(source) || !/^[a-z]{3}$/i.test(target)) {
    return { kind: 'invalid' };
  }
  const amount = Number(input.replace(',', '.'));
  if (!Number.isFinite(amount) || amount <= 0) return { kind: 'invalid' };

  const from = source.toUpperCase();
  const to = target.toUpperCase();
  if (from === to) return { kind: 'converted', amount, from, to, total: amount, rate: 1 };
  const quote = await getRate(from, to);
  if (quote.kind !== 'rate') return quote;
  const total = amount * quote.rate;
  if (!Number.isFinite(total)) return { kind: 'invalid' };
  return { kind: 'converted', amount, from, to, total, rate: quote.rate, date: quote.date };
}
