import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  Landmark,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatCurrency, formatTransactionDate } from '@/lib/format';
import { cn } from '@/lib/utils';

const TYPE_META = {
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

function getSpaceLabel(tx) {
  if (tx.type === 'transfer') {
    return `${tx.from_space_name || '—'} → ${tx.to_space_name || '—'}`;
  }
  if (tx.type === 'expense') {
    return tx.from_space_name || '—';
  }
  return tx.to_space_name || '—';
}

export default function RecentTransactions({
  transactions = [],
  currencyCode = 'LKR',
  isLoading = false,
}) {
  return (
    <Card className="border-slate-200 bg-white shadow-xs">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <div>
          <CardTitle className="text-base font-semibold text-slate-900">
            Recent Transactions
          </CardTitle>
          <p className="text-xs text-slate-500">Latest 10 ledger entries</p>
        </div>

        <Link
          to="/transactions"
          className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 hover:underline"
        >
          <span>View all</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </CardHeader>

      <CardContent>
        {isLoading ? (
          <div className="space-y-3">
            <div className="h-10 animate-pulse rounded bg-slate-100" />
            <div className="h-10 animate-pulse rounded bg-slate-100" />
            <div className="h-10 animate-pulse rounded bg-slate-100" />
          </div>
        ) : transactions.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
            No transactions recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Description</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Space</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {transactions.map((tx) => {
                  const meta = TYPE_META[tx.type] || TYPE_META.expense;
                  const Icon = meta.icon;

                  return (
                    <TableRow key={tx.id}>
                      <TableCell className="max-w-48 truncate font-medium text-slate-900">
                        {tx.description?.trim() || meta.label}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={cn('gap-1', meta.badgeClass)}
                        >
                          <Icon className="h-3 w-3" />
                          <span>{meta.label}</span>
                        </Badge>
                      </TableCell>
                      <TableCell className="text-slate-600">
                        {tx.category_name || '—'}
                      </TableCell>
                      <TableCell className="text-slate-600">
                        <div>{getSpaceLabel(tx)}</div>
                        {tx.from_space_deleted_at || tx.to_space_deleted_at ? (
                          <span className="text-[11px] text-amber-700">
                            Deleted space · history retained
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-slate-600">
                        {formatTransactionDate(tx.transaction_date)}
                      </TableCell>
                      <TableCell
                        className={cn(
                          'whitespace-nowrap text-right font-semibold',
                          meta.amountClass
                        )}
                      >
                        {meta.prefix}
                        {formatCurrency(tx.amount, currencyCode)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
