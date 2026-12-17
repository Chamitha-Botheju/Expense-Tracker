import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Target,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/lib/api';
import { formatCurrency, formatShortMonth } from '@/lib/format';
import { getTodayColomboDate } from '@/lib/transactionMeta';

const PAGE_LIMIT = 100;
const EMPTY_FILTERS = { space_id: 'all', month: '' };
const EMPTY_FORM = {
  space_id: '',
  category_id: '',
  month: getTodayColomboDate().slice(0, 7),
  amount: '',
};

function getProgressStyle(percentage) {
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

function formatMonth(month) {
  return formatShortMonth(month) || month || '—';
}

export default function Budgets() {
  const { refreshUser } = useAuth();
  const [budgets, setBudgets] = useState([]);
  const [spaces, setSpaces] = useState([]);
  const [expenseCategories, setExpenseCategories] = useState([]);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    totalPages: 0,
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const [successMessage, setSuccessMessage] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deletingBudget, setDeletingBudget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const activeSpaces = useMemo(
    () => spaces.filter((space) => space.status === 'active'),
    [spaces]
  );
  const spaceById = useMemo(
    () => new Map(spaces.map((space) => [space.id, space])),
    [spaces]
  );

  const loadData = useCallback(
    (signal) => {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_LIMIT),
      });
      if (filters.space_id !== 'all') params.set('space_id', filters.space_id);
      if (filters.month) params.set('month', filters.month);

      Promise.all([
        api.get(`/budgets?${params.toString()}`, { signal }),
        api.get('/spaces', { signal }),
        api.get('/categories?type=expense', { signal }),
      ])
        .then(([budgetData, spaceData, categoryData]) => {
          if (signal?.aborted) return;
          setBudgets(budgetData?.budgets || []);
          setPagination(
            budgetData?.pagination || {
              page: 1,
              limit: PAGE_LIMIT,
              total: 0,
              totalPages: 0,
            }
          );
          setSpaces(spaceData?.spaces || []);
          setExpenseCategories(categoryData?.categories || []);
          setLoadError('');
        })
        .catch((error) => {
          if (signal?.aborted || error?.name === 'AbortError') return;
          if (error?.status === 401) {
            refreshUser().catch(() => {});
            return;
          }
          setLoadError(error?.message || 'Failed to load budgets.');
        })
        .finally(() => {
          if (!signal?.aborted) setLoading(false);
        });
    },
    [filters.month, filters.space_id, page, refreshUser]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadData(controller.signal);
    return () => controller.abort();
  }, [loadData, retryKey]);

  function handleFilterChange(field, value) {
    setLoading(true);
    setPage(1);
    setFilters((current) => ({ ...current, [field]: value }));
  }

  function handleResetFilters() {
    setLoading(true);
    setPage(1);
    setFilters(EMPTY_FILTERS);
  }

  function openCreateDialog() {
    const defaultActiveSpace =
      activeSpaces.find((space) => space.is_default) || activeSpaces[0];
    setEditingBudget(null);
    setForm({
      ...EMPTY_FORM,
      space_id: defaultActiveSpace?.id || '',
      category_id: expenseCategories[0]?.id || '',
    });
    setFormError('');
    setSuccessMessage('');
    setFormOpen(true);
  }

  function openEditDialog(budget) {
    setEditingBudget(budget);
    setForm({ ...EMPTY_FORM, amount: String(budget.amount ?? '') });
    setFormError('');
    setSuccessMessage('');
    setFormOpen(true);
  }

  function handleFormOpenChange(open) {
    setFormOpen(open);
    if (!open) {
      setFormError('');
      setEditingBudget(null);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    setSuccessMessage('');

    const amount = form.amount.trim();
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
      setFormError(
        'Enter a positive budget amount with up to 10 digits and 2 decimal places.'
      );
      return;
    }

    setSaving(true);

    try {
      if (editingBudget) {
        await api.put(`/budgets/${editingBudget.id}`, {
          amount,
        });
        setSuccessMessage('Budget updated successfully.');
      } else {
        await api.post('/budgets', {
          space_id: form.space_id,
          category_id: form.category_id,
          month: form.month,
          amount,
        });
        setSuccessMessage('Budget created successfully.');
      }
      handleFormOpenChange(false);
      setLoading(true);
      if (page !== 1) {
        setPage(1);
      } else {
        setRetryKey((key) => key + 1);
      }
    } catch (error) {
      if (error?.status === 401) {
        refreshUser().catch(() => {});
        return;
      }
      if (error?.status === 409) {
        setFormError(
          'A budget already exists for this financial space, expense category, and month. Choose a different combination.'
        );
      } else {
        setFormError(error?.message || 'Failed to save budget.');
      }
    } finally {
      setSaving(false);
    }
  }

  function openDeleteDialog(budget) {
    setDeletingBudget(budget);
    setDeleteError('');
    setSuccessMessage('');
  }

  function handleDeleteOpenChange(open) {
    if (!open && !deleting) {
      setDeletingBudget(null);
      setDeleteError('');
    }
  }

  async function handleDelete() {
    if (!deletingBudget) return;

    setDeleting(true);
    setDeleteError('');
    setSuccessMessage('');
    try {
      await api.delete(`/budgets/${deletingBudget.id}`);
      setDeletingBudget(null);
      setSuccessMessage('Budget deleted successfully.');
      setLoading(true);
      if (pagination.total > 1 && budgets.length === 1 && page > 1) {
        setPage(page - 1);
      } else {
        setRetryKey((key) => key + 1);
      }
    } catch (error) {
      if (error?.status === 401) {
        refreshUser().catch(() => {});
        return;
      }
      setDeleteError(error?.message || 'Failed to delete budget.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
            Budgets
          </h2>
          <p className="text-sm text-slate-500">
            Set monthly spending limits by financial space and expense category.
          </p>
        </div>
        <Button type="button" onClick={openCreateDialog}>
          <Plus className="h-4 w-4" />
          New Budget
        </Button>
      </div>

      {loadError ? (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive sm:flex-row sm:items-center"
        >
          <span>{loadError}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setLoading(true);
              setRetryKey((key) => key + 1);
            }}
            className="border-destructive/30 bg-white text-destructive hover:bg-destructive/5"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        </div>
      ) : null}

      {successMessage ? (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          {successMessage}
        </div>
      ) : null}

      <Card className="border-slate-200 bg-white shadow-xs">
        <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="grid w-full gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="budget-space-filter">Financial space</Label>
              <Select
                value={filters.space_id}
                onValueChange={(value) =>
                  handleFilterChange('space_id', value)
                }
              >
                <SelectTrigger id="budget-space-filter" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All spaces</SelectItem>
                  {spaces.map((space) => (
                    <SelectItem key={space.id} value={space.id}>
                      {space.name}
                      {space.status === 'archived' ? ' (Archived)' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="budget-month-filter">Month</Label>
              <Input
                id="budget-month-filter"
                type="month"
                value={filters.month}
                onChange={(event) =>
                  handleFilterChange('month', event.target.value)
                }
              />
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={handleResetFilters}
            disabled={filters.space_id === 'all' && !filters.month}
            className="shrink-0"
          >
            Clear filters
          </Button>
        </CardContent>
      </Card>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((item) => (
            <div
              key={item}
              className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      ) : loadError ? null : budgets.length === 0 ? (
        <Card className="border-slate-200 bg-white shadow-xs">
          <CardContent className="p-10 text-center">
            <Target className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-900">
              No budgets found
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Try another filter or create a budget to track monthly spending.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {budgets.map((budget) => {
              const percentage = Number(budget.percentage_used) || 0;
              const safePercentage = Math.max(percentage, 0);
              const progress = getProgressStyle(safePercentage);
              const barWidth = Math.min(safePercentage, 100);
              const currencyCode =
                spaceById.get(budget.space_id)?.currency_code || 'LKR';
              const isArchived = budget.space_status === 'archived';
              const isDeleted = Boolean(budget.space_deleted_at);
              const isReadOnlySpace = isArchived || isDeleted;

              return (
                <Card
                  key={budget.id}
                  className="border-slate-200 bg-white shadow-xs"
                >
                  <CardHeader className="gap-3 pb-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-2">
                        <CardTitle className="truncate text-base text-slate-900">
                          {budget.category_name}
                        </CardTitle>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline">{budget.space_name}</Badge>
                          {isArchived && !isDeleted ? (
                            <Badge variant="secondary">Archived space</Badge>
                          ) : null}
                          {isDeleted ? (
                            <Badge variant="secondary">Deleted space</Badge>
                          ) : null}
                        </div>
                      </div>
                      <span className="shrink-0 rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">
                        {formatMonth(budget.month)}
                      </span>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-lg bg-slate-50 p-3">
                        <p className="text-xs text-slate-500">Budget limit</p>
                        <p className="mt-1 truncate text-sm font-semibold text-slate-900">
                          {formatCurrency(budget.amount, currencyCode)}
                        </p>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-3">
                        <p className="text-xs text-slate-500">Spent</p>
                        <p className="mt-1 truncate text-sm font-semibold text-slate-900">
                          {formatCurrency(budget.spent, currencyCode)}
                        </p>
                      </div>
                      <div className="col-span-2 flex items-center justify-between rounded-lg bg-slate-50 p-3">
                        <p className="text-xs text-slate-500">Remaining</p>
                        <p
                          className={`text-sm font-semibold ${
                            Number(budget.remaining) < 0
                              ? 'text-rose-700'
                              : 'text-slate-900'
                          }`}
                        >
                          {formatCurrency(budget.remaining, currencyCode)}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className={`font-medium ${progress.text}`}>
                          {progress.label}
                        </span>
                        <span className={`font-semibold ${progress.text}`}>
                          {percentage.toFixed(1)}% used
                        </span>
                      </div>
                      <div
                        role="progressbar"
                        aria-label={`${budget.category_name} budget spending`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={barWidth}
                        aria-valuetext={`${percentage.toFixed(1)}% used`}
                        className="relative h-2.5 overflow-hidden rounded-full bg-slate-100"
                      >
                        <div
                          className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-300"
                          style={{
                            width:
                              barWidth > 0 ? `max(${barWidth}%, 4px)` : '0%',
                            backgroundColor: progress.fillColor,
                          }}
                        />
                      </div>
                    </div>

                    {isReadOnlySpace ? (
                      <p className="flex items-start gap-1.5 text-xs text-amber-700">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        {isDeleted
                          ? 'This budget is retained for history. Its financial space has been deleted.'
                          : 'This budget is retained for history. Restore the space before editing its budget.'}
                      </p>
                    ) : null}

                    <div className="flex gap-2 border-t border-slate-100 pt-3">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openEditDialog(budget)}
                        disabled={isReadOnlySpace}
                        title={
                          isDeleted
                            ? 'Deleted financial spaces cannot have their budgets edited'
                            : isArchived
                            ? 'Restore the financial space before editing this budget'
                            : 'Edit budget amount'
                        }
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit amount
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openDeleteDialog(budget)}
                        className="text-rose-700 hover:text-rose-800"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {pagination.totalPages > 1 ? (
            <div className="flex flex-col items-center justify-between gap-3 text-xs text-slate-600 sm:flex-row">
              <span>
                Showing {(page - 1) * pagination.limit + 1}–
                {Math.min(page * pagination.limit, pagination.total)} of{' '}
                {pagination.total} budgets
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setLoading(true);
                    setPage((current) => current - 1);
                  }}
                  disabled={page <= 1}
                >
                  Previous
                </Button>
                <span className="px-2 font-medium text-slate-700">
                  Page {page} of {pagination.totalPages}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setLoading(true);
                    setPage((current) => current + 1);
                  }}
                  disabled={page >= pagination.totalPages}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}

      <Dialog open={formOpen} onOpenChange={handleFormOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingBudget ? 'Edit Budget' : 'Create Budget'}
            </DialogTitle>
            <DialogDescription>
              {editingBudget
                ? 'Update the spending limit for this monthly budget.'
                : 'Set a monthly limit for an expense category in a financial space.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4">
            {formError ? (
              <div
                role="alert"
                className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                {formError}
              </div>
            ) : null}

            {!editingBudget ? (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="budget-space">Financial space</Label>
                  <Select
                    value={form.space_id}
                    onValueChange={(value) =>
                      setForm((current) => ({ ...current, space_id: value }))
                    }
                    disabled={saving || activeSpaces.length === 0}
                  >
                    <SelectTrigger id="budget-space" className="w-full">
                      <SelectValue placeholder="Select an active space" />
                    </SelectTrigger>
                    <SelectContent>
                      {activeSpaces.map((space) => (
                        <SelectItem key={space.id} value={space.id}>
                          {space.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {activeSpaces.length === 0 ? (
                    <p className="text-xs text-amber-700">
                      Restore or create an active financial space before setting a budget.
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="budget-category">Expense category</Label>
                  <Select
                    value={form.category_id}
                    onValueChange={(value) =>
                      setForm((current) => ({ ...current, category_id: value }))
                    }
                    disabled={saving || expenseCategories.length === 0}
                  >
                    <SelectTrigger id="budget-category" className="w-full">
                      <SelectValue placeholder="Select an expense category" />
                    </SelectTrigger>
                    <SelectContent>
                      {expenseCategories.map((category) => (
                        <SelectItem key={category.id} value={category.id}>
                          {category.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {expenseCategories.length === 0 ? (
                    <p className="text-xs text-amber-700">
                      Create an expense category before setting a budget.
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="budget-month">Budget month</Label>
                  <Input
                    id="budget-month"
                    type="month"
                    value={form.month}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, month: event.target.value }))
                    }
                    required
                    disabled={saving}
                  />
                </div>
              </>
            ) : (
              <div className="rounded-lg bg-slate-50 px-3.5 py-3 text-sm">
                <p className="font-medium text-slate-900">
                  {editingBudget.category_name} · {editingBudget.space_name}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {formatMonth(editingBudget.month)} budget
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="budget-amount">Budget amount (LKR)</Label>
              <Input
                id="budget-amount"
                type="text"
                inputMode="decimal"
                value={form.amount}
                onChange={(event) =>
                  setForm((current) => ({ ...current, amount: event.target.value }))
                }
                placeholder="0.00"
                pattern="\d{1,10}(\.\d{1,2})?"
                title="Enter a positive amount with up to 10 digits and 2 decimal places"
                required
                disabled={saving}
              />
              <p className="text-xs text-slate-500">
                Enter a positive amount with up to two decimal places.
              </p>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => handleFormOpenChange(false)}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  saving ||
                  (!editingBudget &&
                    (activeSpaces.length === 0 || expenseCategories.length === 0))
                }
              >
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : editingBudget ? (
                  'Save Changes'
                ) : (
                  'Create Budget'
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(deletingBudget)}
        onOpenChange={handleDeleteOpenChange}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete budget?</DialogTitle>
            <DialogDescription>
              Delete the {formatMonth(deletingBudget?.month)} budget for{' '}
              {deletingBudget?.category_name} in {deletingBudget?.space_name}?
              This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          {deleteError ? (
            <div
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {deleteError}
            </div>
          ) : null}
          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleDeleteOpenChange(false)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleDelete}
              disabled={deleting}
            >
              {deleting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Deleting...
                </>
              ) : (
                'Delete Budget'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
