import { formatShortMonth } from '@/lib/format';

export function getProgressStyle(percentage) {
  if (percentage > 100) {
    return {
      label: 'Over budget',
      bar: 'bg-rose-600',
      text: 'text-rose-700',
      fillColor: '#dc2626',
    };
  }
  if (percentage >= 80) {
    return {
      label: 'Near limit',
      bar: 'bg-amber-500',
      text: 'text-amber-700',
      fillColor: '#f59e0b',
    };
  }
  return {
    label: 'On track',
    bar: 'bg-emerald-500',
    text: 'text-emerald-700',
    fillColor: '#10b981',
  };
}

export function formatBudgetMonth(month) {
  return formatShortMonth(month) || month || '—';
}

export function toMinorUnits(value) {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(String(value ?? '0').trim());
  if (!match) {
    throw new Error('Invalid monetary value returned for a budget');
  }

  const [, sign, whole, fraction = ''] = match;
  const minorUnits = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  return sign === '-' ? -minorUnits : minorUnits;
}

export function formatMinorUnitsCurrency(minorUnits, currencyCode = 'LKR') {
  const isNegative = minorUnits < 0n;
  const absoluteValue = isNegative ? -minorUnits : minorUnits;
  const whole = absoluteValue / 100n;
  const fraction = String(absoluteValue % 100n).padStart(2, '0');
  const exactDecimal = `${isNegative ? '-' : ''}${whole}.${fraction}`;

  return new Intl.NumberFormat('en-LK', {
    style: 'currency',
    currency: currencyCode || 'LKR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(exactDecimal);
}

export function calculateUsagePercentage(spentMinorUnits, budgetMinorUnits) {
  if (budgetMinorUnits <= 0n) return 0;

  const roundedHundredths =
    (spentMinorUnits * 10000n + budgetMinorUnits / 2n) / budgetMinorUnits;
  return Number(roundedHundredths) / 100;
}
