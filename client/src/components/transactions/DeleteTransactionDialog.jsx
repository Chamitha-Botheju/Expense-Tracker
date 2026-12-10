import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/lib/api';
import { formatCurrency, formatTransactionDate } from '@/lib/format';
import { TRANSACTION_TYPE_META } from '@/lib/transactionMeta';

export default function DeleteTransactionDialog({
  open,
  onOpenChange,
  transaction,
  currencyCode = 'LKR',
  onSuccess,
}) {
  const { refreshUser } = useAuth();
  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  function handleOpenChange(nextOpen) {
    if (!nextOpen) {
      setErrorMessage('');
    }
    onOpenChange(nextOpen);
  }

  async function handleDelete() {
    if (!transaction || isDeleting) {
      return;
    }

    setErrorMessage('');
    setIsDeleting(true);

    try {
      await api.delete(`/transactions/${transaction.id}`);
      onOpenChange(false);
      onSuccess?.();
    } catch (error) {
      if (error?.status === 401) {
        refreshUser().catch(() => {});
        return;
      }
      setErrorMessage(
        error?.message || 'Failed to delete transaction. Please try again.'
      );
    } finally {
      setIsDeleting(false);
    }
  }

  const meta = transaction
    ? TRANSACTION_TYPE_META[transaction.type] || TRANSACTION_TYPE_META.expense
    : null;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete Transaction</DialogTitle>
          <DialogDescription>
            Are you sure you want to delete this transaction? This will
            automatically recalculate the affected space balance(s).
          </DialogDescription>
        </DialogHeader>

        {errorMessage ? (
          <div
            role="alert"
            className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {errorMessage}
          </div>
        ) : null}

        {transaction ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
            <p className="font-medium text-slate-900">
              {transaction.description?.trim() || meta?.label}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              {meta?.label} &middot;{' '}
              {formatCurrency(transaction.amount, currencyCode)} &middot;{' '}
              {formatTransactionDate(transaction.transaction_date)}
            </p>
          </div>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => handleOpenChange(false)}
            disabled={isDeleting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={handleDelete}
            disabled={isDeleting}
          >
            {isDeleting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Deleting...
              </>
            ) : (
              'Delete'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
