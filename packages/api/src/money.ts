export const G_DECIMALS = 18n;
export const USD_MICROS = 1_000_000n;

export function parseDecimalToUnits(input: string | number, decimals: bigint): bigint {
  const value = String(input).trim();
  const match = value.match(/^(\d+)(?:\.(\d+))?$/);
  if (!match) throw new Error(`Invalid decimal amount: ${value}`);

  const whole = match[1]!;
  const fraction = match[2] ?? '';
  const decimalPlaces = Number(decimals);
  const paddedFraction = fraction.padEnd(decimalPlaces, '0').slice(0, decimalPlaces);
  return BigInt(whole) * 10n ** decimals + BigInt(paddedFraction || '0');
}

export function parseUsdMicros(input: string | number | bigint): bigint {
  if (typeof input === 'bigint') return input;
  const value = String(input).trim();
  if (!/^\d+$/.test(value)) throw new Error('USD micros must be a non-negative integer string');
  return BigInt(value);
}

export function quoteGToUsdMicros(gAmount: string | number, rateGPerUsd: string | number): bigint {
  const gUnits = parseDecimalToUnits(gAmount, G_DECIMALS);
  const rateUnits = parseDecimalToUnits(rateGPerUsd, G_DECIMALS);
  if (rateUnits === 0n) throw new Error('RATE_G_PER_USD must be greater than zero');
  return (gUnits * USD_MICROS) / rateUnits;
}

export function formatUsd(micros: bigint): string {
  const whole = micros / USD_MICROS;
  const fractional = String(micros % USD_MICROS).padStart(6, '0').replace(/0+$/, '');
  return fractional.length > 0 ? `${whole}.${fractional}` : `${whole}`;
}
