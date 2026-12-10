import { useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import DeleteTransactionDialog from '@/components/transactions/DeleteTransactionDialog';
import TransactionFilters from '@/components/transactions/TransactionFilters';
import TransactionFormDialog from '@/components/transactions/TransactionFormDialog';
import TransactionTable from '@/components/transactions/TransactionTable';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/lib/api';

const DEFAULT_FILTERS = {
  type: 'all',
  space_id: 'all',
  category_id: 'all',
  start_date: '',
  end_date: '',
  sort_by: 'transaction_date',
  sort_order: 'desc',
};

export default function Transactions() {
  const { defaultSpace, refreshUser } = useAuth();

  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [page, setPage] = useState(1);

  const [spaces, setSpaces] = useState([]);
  const [categories, setCategories] = useState([]);
  const [metaError, setMetaError] = useState('');
  const [metaRetryKey, setMetaRetryKey] = useState(0);

  const [transactions, setTransactions] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 0,
  });
  const [txLoading, setTxLoading] = useState(true);
  const [txError, setTxError] = useState('');
  const [txRetryKey, setTxRetryKey] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editingTx, setEditingTx] = useState(null);
  const [deletingTx, setDeletingTx] = useState(null);

  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      api.get('/spaces', { signal: controller.signal }),
      api.get('/categories', { signal: controller.signal }),
    ])
      .then(([spacesRes, categoriesRes]) => {
        if (controller.signal.aborted) {
          return;
        }
        setSpaces(spacesRes?.spaces || []);
        setCategories(categoriesRes?.categories || []);
        setMetaError('');
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') {
          return;
        }
        if (error?.status === 401) {
          refreshUser().catch(() => {});
          return;
        }
        setMetaError(
          error?.message || 'Failed to load spaces and categories.'
        );
      });

    return () => {
      controller.abort();
    };
  }, [metaRetryKey, refreshUser]);

  const hasInvalidDateRange =
    Boolean(filters.start_date) &&
    Boolean(filters.end_date) &&
    filters.start_date > filters.end_date;

  useEffect(() => {
    if (hasInvalidDateRange) {
      return;
    }

    const controller = new AbortController();
    const params = new URLSearchParams({
      page: String(page),
      limit: '20',
      sort_by: filters.sort_by,
      sort_order: filters.sort_order,
    });

    if (filters.type !== 'all') {
      params.set('type', filters.type);
    }
    if (filters.space_id !== 'all') {
      params.set('space_id', filters.space_id);
    }
    if (
      filters.category_id !== 'all' &&
      filters.type !== 'transfer' &&
      filters.type !== 'opening_balance'
    ) {
      params.set('category_id', filters.category_id);
    }
    if (filters.start_date) {
      params.set('start_date', filters.start_date);
    }
    if (filters.end_date) {
      params.set('end_date', filters.end_date);
    }

    api
      .get(`/transactions?${params.toString()}`, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) {
          return;
        }
        setTransactions(data?.transactions || []);
        setPagination(
          data?.pagination || { page: 1, limit: 20, total: 0, totalPages: 0 }
        );
        setTxError('');
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') {
          return;
        }
        if (error?.status === 401) {
          refreshUser().catch(() => {});
          return;
        }
        setTxError(error?.message || 'Failed to load transactions.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setTxLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [filters, page, txRetryKey, hasInvalidDateRange, refreshUser]);

  const activeSpaces = useMemo(
    () => spaces.filter((space) => space.status === 'active'),
    [spaces]
  );

  const archivedSpaceIds = useMemo(
    () =>
      new Set(
        spaces
          .filter((space) => space.status === 'archived')
          .map((space) => space.id)
      ),
    [spaces]
  );

  const currencyCode =
    defaultSpace?.currency_code || spaces[0]?.currency_code || 'LKR';

  function handleFilterChange(field, value) {
    setPage(1);
    setTxLoading(true);
    setTxError('');

    setFilters((prev) => {
      const next = { ...prev, [field]: value };

      if (field === 'type') {
        if (value === 'transfer' || value === 'opening_balance') {
          next.category_id = 'all';
        } else if (
          (value === 'income' || value === 'expense') &&
          prev.category_id !== 'all'
        ) {
          const matched = categories.find((c) => c.id === prev.category_id);
          if (matched && matched.type !== value) {
            next.category_id = 'all';
          }
        }
      }

      return next;
    });
  }

  function handleResetFilters() {
    setPage(1);
    setTxLoading(true);
    setTxError('');
    setFilters(DEFAULT_FILTERS);
  }

  function handlePageChange(nextPage) {
    setTxLoading(true);
    setTxError('');
    setPage(nextPage);
  }

  function handleRefreshTransactions() {
    setTxLoading(true);
    setTxError('');
    setTxRetryKey((prev) => prev + 1);
  }

  function handleRetryAll() {
    if (metaError) {
      setMetaError('');
      setMetaRetryKey((prev) => prev + 1);
    }
    if (txError) {
      handleRefreshTransactions();
    }
  }

  const errorMessage = txError || metaError;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
            Transactions
          </h2>
          <p className="text-sm text-slate-500">
            Record and filter income, expenses, space transfers, and opening
            balances.
          </p>
        </div>

        <Button
          type="button"
          onClick={() => {
            setEditingTx(null);
            setFormOpen(true);
          }}
        >
          <Plus className="mr-1.5 h-4 w-4" />
          New Transaction
        </Button>
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive sm:flex-row sm:items-center"
        >
          <span>{errorMessage}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRetryAll}
            className="border-destructive/30 bg-white text-destructive hover:bg-destructive/5"
          >
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            Retry
          </Button>
        </div>
      ) : null}

      <TransactionFilters
        filters={filters}
        spaces={spaces}
        categories={categories}
        onFilterChange={handleFilterChange}
        onReset={handleResetFilters}
      />

      <TransactionTable
        transactions={transactions}
        pagination={pagination}
        archivedSpaceIds={archivedSpaceIds}
        currencyCode={currencyCode}
        isLoading={txLoading && !hasInvalidDateRange}
        onEdit={(tx) => {
          setEditingTx(tx);
          setFormOpen(true);
        }}
        onDelete={(tx) => setDeletingTx(tx)}
        onPageChange={handlePageChange}
      />

      <TransactionFormDialog
        open={formOpen}
        onOpenChange={(isOpen) => {
          setFormOpen(isOpen);
          if (!isOpen) {
            setEditingTx(null);
          }
        }}
        transaction={editingTx}
        activeSpaces={activeSpaces}
        categories={categories}
        onSuccess={handleRefreshTransactions}
      />

      <DeleteTransactionDialog
        open={Boolean(deletingTx)}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            setDeletingTx(null);
          }
        }}
        transaction={deletingTx}
        currencyCode={currencyCode}
        onSuccess={handleRefreshTransactions}
      />
    </div>
  );
}
