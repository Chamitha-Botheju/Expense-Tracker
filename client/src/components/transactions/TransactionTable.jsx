import { Archive, ChevronLeft, ChevronRight, Pencil, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatCurrency, formatTransactionDate } from '@/lib/format';
import {
  TRANSACTION_TYPE_META,
  getTransactionSpaceLabel,
} from '@/lib/transactionMeta';
import { cn } from '@/lib/utils';

export default function TransactionTable({
  transactions = [],
  pagination = { page: 1, limit: 20, total: 0, totalPages: 0 },
  archivedSpaceIds,
  currencyCode = 'LKR',
  isLoading = false,
  onEdit,
  onDelete,
  onPageChange,
}) {
  function hasArchivedSpace(tx) {
    if (!archivedSpaceIds || archivedSpaceIds.size === 0) {
      return false;
    }
    return Boolean(
      (tx.from_space_id && archivedSpaceIds.has(tx.from_space_id)) ||
        (tx.to_space_id && archivedSpaceIds.has(tx.to_space_id))
    );
  }

  function hasDeletedSpace(tx) {
    return Boolean(
      tx.from_space_deleted_at || tx.to_space_deleted_at
    );
  }

  const startItem =
    pagination.total === 0
      ? 0
      : (pagination.page - 1) * pagination.limit + 1;
  const endItem = Math.min(
    pagination.page * pagination.limit,
    pagination.total
  );

  return (
    <Card className="border-slate-200 bg-white shadow-xs">
      <CardContent className="p-0">
        {isLoading ? (
          <div className="space-y-3 p-5">
            <div className="h-10 animate-pulse rounded bg-slate-100" />
            <div className="h-10 animate-pulse rounded bg-slate-100" />
            <div className="h-10 animate-pulse rounded bg-slate-100" />
            <div className="h-10 animate-pulse rounded bg-slate-100" />
          </div>
        ) : transactions.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-900">
              No transactions found
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Try adjusting your filters or add a new transaction to get started.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Description</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Financial Space</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {transactions.map((tx) => {
                    const meta =
                      TRANSACTION_TYPE_META[tx.type] ||
                      TRANSACTION_TYPE_META.expense;
                    const Icon = meta.icon;
                    const isArchived = hasArchivedSpace(tx);
                    const isDeleted = hasDeletedSpace(tx);
                    const isReadOnly = isArchived || isDeleted;

                    return (
                      <TableRow key={tx.id}>
                        <TableCell className="max-w-52">
                          <div className="truncate font-medium text-slate-900">
                            {tx.description?.trim() || meta.label}
                          </div>
                          {isArchived ? (
                            <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-amber-700">
                              <Archive className="h-3 w-3" />
                              Archived space (read-only)
                            </span>
                          ) : isDeleted ? (
                            <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-amber-700">
                              <Archive className="h-3 w-3" />
                              Deleted space (history retained)
                            </span>
                          ) : null}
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
                          {getTransactionSpaceLabel(tx)}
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
                        <TableCell className="text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => onEdit(tx)}
                              disabled={isReadOnly}
                              title={
                                isDeleted
                                  ? 'Deleted space transactions are read-only'
                                  : isArchived
                                    ? 'Restore the archived space before editing'
                                  : 'Edit transaction'
                              }
                              aria-label="Edit transaction"
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => onDelete(tx)}
                              disabled={isReadOnly}
                              title={
                                isDeleted
                                  ? 'Deleted space transactions are read-only'
                                  : isArchived
                                    ? 'Restore the archived space before deleting'
                                    : 'Delete transaction'
                              }
                              aria-label="Delete transaction"
                              className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 disabled:text-slate-400"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            <div className="flex flex-col items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-xs text-slate-600 sm:flex-row">
              <span>
                Showing <strong className="text-slate-900">{startItem}</strong>
                –<strong className="text-slate-900">{endItem}</strong> of{' '}
                <strong className="text-slate-900">{pagination.total}</strong>{' '}
                transactions
              </span>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onPageChange(pagination.page - 1)}
                  disabled={pagination.page <= 1}
                >
                  <ChevronLeft className="mr-1 h-3.5 w-3.5" />
                  Previous
                </Button>
                <span className="px-2 font-medium text-slate-700">
                  Page {pagination.page} of {Math.max(pagination.totalPages, 1)}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onPageChange(pagination.page + 1)}
                  disabled={
                    pagination.totalPages === 0 ||
                    pagination.page >= pagination.totalPages
                  }
                >
                  Next
                  <ChevronRight className="ml-1 h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
