import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Landmark,
} from 'lucide-react';

export const TRANSACTION_TYPE_META = {
  income: {
    label: 'Income',
    prefix: '+',
    icon: ArrowDownLeft,
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    amountClass: 'text-emerald-700',
  },
  expense: {
    label: 'Expense',
    prefix: '-',
    icon: ArrowUpRight,
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    amountClass: 'text-rose-700',
  },
  transfer: {
    label: 'Transfer',
    prefix: '',
    icon: ArrowLeftRight,
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    amountClass: 'text-slate-900',
  },
  opening_balance: {
    label: 'Opening Balance',
    prefix: '+',
    icon: Landmark,
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    amountClass: 'text-slate-900',
  },
};

export function getTransactionSpaceLabel(tx) {
  if (tx.type === 'transfer') {
    return `${tx.from_space_name || '—'} → ${tx.to_space_name || '—'}`;
  }
  if (tx.type === 'expense') {
    return tx.from_space_name || '—';
  }
  return tx.to_space_name || '—';
}

export function getTodayColomboDate() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
  }).format(new Date());
}

export function toDateInputValue(dateValue) {
  if (!dateValue) {
    return getTodayColomboDate();
  }
  if (typeof dateValue === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateValue)) {
    return dateValue;
  }
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) {
    return getTodayColomboDate();
  }
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
  }).format(parsed);
}
