/**
 * Formats a numeric value using Indian numbering system grouping (e.g. 1,42,850.50).
 */
export function formatIndianNumber(value: number, fractionDigits = 2): string {
  const abs = Math.abs(value);
  const fixed = abs.toFixed(fractionDigits);
  const [intPart, decPart] = fixed.split('.');

  let formattedInt = intPart;
  if (intPart.length > 3) {
    const lastThree = intPart.slice(-3);
    const rest = intPart.slice(0, -3);
    const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    formattedInt = `${groupedRest},${lastThree}`;
  }

  const trimmedDec =
    decPart && Number(decPart) !== 0 ? `.${decPart.replace(/0+$/, '')}` : '';
  const sign = value < 0 ? '-' : '';
  return `${sign}${formattedInt}${trimmedDec}`;
}

export interface FormatCurrencyOptions {
  currency?: string;
  compact?: boolean;
  showSign?: boolean;
  type?: 'debit' | 'credit';
  decimals?: number;
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: '₹',
  USD: '$',
  EUR: '€',
  GBP: '£',
};

export function formatCurrency(amount: number, options: FormatCurrencyOptions = {}): string {
  const { currency = 'INR', compact = false, showSign = false, type, decimals = 2 } = options;
  const symbol = CURRENCY_SYMBOLS[currency] ?? `${currency} `;
  const abs = Math.abs(amount);

  let prefix = '';
  if (showSign && type) {
    prefix = type === 'credit' ? '+' : '-';
  } else if (amount < 0) {
    prefix = '-';
  }

  if (compact) {
    if (currency === 'INR') {
      if (abs >= 10_000_000) {
        return `${prefix}${symbol}${(abs / 10_000_000).toFixed(2).replace(/\.?0+$/, '')}Cr`;
      }
      if (abs >= 100_000) {
        return `${prefix}${symbol}${(abs / 100_000).toFixed(2).replace(/\.?0+$/, '')}L`;
      }
      if (abs >= 1_000) {
        return `${prefix}${symbol}${(abs / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
      }
    } else if (abs >= 1_000) {
      return `${prefix}${symbol}${(abs / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
    }
  }

  return `${prefix}${symbol}${formatIndianNumber(abs, decimals)}`;
}
