import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, RefreshCw, Target } from 'lucide-react';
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
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/lib/api';
import { getTodayColomboDate } from '@/lib/transactionMeta';
import {
  calculateUsagePercentage,
  formatBudgetMonth,
  formatMinorUnitsCurrency,
  getProgressStyle,
  toMinorUnits,
} from '@/lib/budgetPresentation';

const PAGE_LIMIT = 100;

function createBudgetQuery(spaceId, month, page) {
  const params = new URLSearchParams({
    space_id: spaceId,
    month,
    page: String(page),
    limit: String(PAGE_LIMIT),
  });
  return `/budgets?${params.toString()}`;
}

function ProgressBar({ percentage, label }) {
  const safePercentage = Math.max(percentage, 0);
  const barWidth = Math.min(safePercentage, 100);
  const progress = getProgressStyle(safePercentage);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className={`font-medium ${progress.text}`}>{progress.label}</span>
        <span className={`font-semibold ${progress.text}`}>
          {percentage.toFixed(1)}% used
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={barWidth}
        aria-valuetext={`${percentage.toFixed(1)}% used`}
        className="relative h-2.5 overflow-hidden rounded-full bg-slate-100"
      >
        <div
          className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-300"
          style={{
            width: barWidth > 0 ? `max(${barWidth}%, 4px)` : '0%',
            backgroundColor: progress.fillColor,
          }}
        />
      </div>
    </div>
  );
}

export default function SpaceBudgetsDialog({ open, onOpenChange, space }) {
  const { refreshUser } = useAuth();
  const [month, setMonth] = useState(() => getTodayColomboDate().slice(0, 7));
  const [budgets, setBudgets] = useState([]);
  const [loadedQueryKey, setLoadedQueryKey] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [errorQueryKey, setErrorQueryKey] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const requestIdRef = useRef(0);

  const spaceId = space?.id || '';
  const queryKey = open && spaceId && month ? `${spaceId}:${month}` : '';

  useEffect(() => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    if (!open || !spaceId || !month) {
      return undefined;
    }

    const controller = new AbortController();

    async function loadBudgets() {
      try {
        const firstPage = await api.get(createBudgetQuery(spaceId, month, 1), {
          signal: controller.signal,
        });
        const allBudgets = [...(firstPage?.budgets || [])];
        const totalPages = Math.max(
          Number(firstPage?.pagination?.totalPages) || 1,
          1
        );

        for (let page = 2; page <= totalPages; page += 1) {
          const pageData = await api.get(
            createBudgetQuery(spaceId, month, page),
            { signal: controller.signal }
          );
          allBudgets.push(...(pageData?.budgets || []));
        }

        if (
          controller.signal.aborted ||
          requestIdRef.current !== requestId
        ) {
          return;
        }

        setBudgets(allBudgets);
        setLoadedQueryKey(`${spaceId}:${month}`);
        setError('');
        setErrorQueryKey('');
      } catch (requestError) {
        if (
          controller.signal.aborted ||
          requestError?.name === 'AbortError' ||
          requestIdRef.current !== requestId
        ) {
          return;
        }
        if (requestError?.status === 401) {
          refreshUser().catch(() => {});
          setError('Your session expired. Sign in again to view budgets.');
          setErrorQueryKey(`${spaceId}:${month}`);
          return;
        }
        setError(requestError?.message || 'Failed to load budgets for this space.');
        setErrorQueryKey(`${spaceId}:${month}`);
      } finally {
        if (requestIdRef.current === requestId) {
          setLoading(false);
        }
      }
    }

    loadBudgets();

    return () => {
      controller.abort();
      if (requestIdRef.current === requestId) {
        requestIdRef.current += 1;
      }
    };
  }, [month, open, refreshUser, retryKey, spaceId]);

  const isLoading =
    loading ||
    (Boolean(queryKey) &&
      loadedQueryKey !== queryKey &&
      errorQueryKey !== queryKey);
  const visibleError = errorQueryKey === queryKey ? error : '';
  const totals = budgets.reduce(
    (sum, budget) => ({
      budget: sum.budget + toMinorUnits(budget.amount),
      spent: sum.spent + toMinorUnits(budget.spent),
    }),
    { budget: 0n, spent: 0n }
  );
  const remaining = totals.budget - totals.spent;
  const overallPercentage = calculateUsagePercentage(totals.spent, totals.budget);
  const overallProgress = getProgressStyle(Math.max(overallPercentage, 0));
  const overallBarWidth = Math.min(Math.max(overallPercentage, 0), 100);
  const isArchived = space?.status === 'archived';

  function handleOpenChange(nextOpen) {
    if (!nextOpen) {
      requestIdRef.current += 1;
      setBudgets([]);
      setLoadedQueryKey('');
      setLoading(false);
      setError('');
      setErrorQueryKey('');
    }
    onOpenChange(nextOpen);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle>{space?.name || 'Financial Space Budgets'}</DialogTitle>
            {isArchived ? (
              <Badge variant="secondary">Archived · read only</Badge>
            ) : null}
          </div>
          <DialogDescription>
            Monthly budgets and spending by expense category.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {isArchived ? (
            <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              Historical budgets are available to view. Restore this space before
              creating or editing budgets.
            </p>
          ) : null}

          <div className="max-w-xs space-y-1.5">
            <Label htmlFor="space-budget-month">Budget month</Label>
            <Input
              id="space-budget-month"
              type="month"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
            />
          </div>

          {visibleError ? (
            <div
              role="alert"
              className="flex flex-col items-start justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive sm:flex-row sm:items-center"
            >
              <span>{visibleError}</span>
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

          {isLoading ? (
            <div className="space-y-3" aria-label="Loading budgets">
              <div className="h-32 animate-pulse rounded-xl border border-slate-200 bg-slate-100" />
              <div className="grid gap-3 md:grid-cols-2">
                <div className="h-48 animate-pulse rounded-xl border border-slate-200 bg-slate-100" />
                <div className="h-48 animate-pulse rounded-xl border border-slate-200 bg-slate-100" />
              </div>
            </div>
          ) : visibleError ? null : !month ? (
            <div className="rounded-lg border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
              Select a month to view budgets.
            </div>
          ) : budgets.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 p-8 text-center">
              <Target className="mx-auto h-7 w-7 text-slate-400" />
              <p className="mt-2 text-sm font-medium text-slate-900">
                No budgets for {formatBudgetMonth(month)}
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Budgets for this financial space and month will appear here.
              </p>
            </div>
          ) : (
            <>
              <section aria-label="Combined monthly budget summary">
                <h3 className="mb-3 text-sm font-semibold text-slate-900">
                  {formatBudgetMonth(month)} summary
                </h3>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {[
                    {
                      label: 'Total budget',
                      value: formatMinorUnitsCurrency(totals.budget, space?.currency_code),
                    },
                    {
                      label: 'Total spent',
                      value: formatMinorUnitsCurrency(totals.spent, space?.currency_code),
                    },
                    {
                      label: 'Remaining',
                      value: formatMinorUnitsCurrency(remaining, space?.currency_code),
                      valueClass: remaining < 0n ? 'text-rose-700' : '',
                    },
                    {
                      label: 'Overall usage',
                      value: `${overallPercentage.toFixed(1)}%`,
                      valueClass: overallProgress.text,
                    },
                  ].map((item) => (
                    <Card key={item.label} className="border-slate-200 shadow-xs">
                      <CardContent className="space-y-1 p-3.5">
                        <p className="text-xs text-slate-500">{item.label}</p>
                        <p
                          className={`break-words text-base font-semibold text-slate-900 ${item.valueClass || ''}`}
                        >
                          {item.value}
                        </p>
                      </CardContent>
                    </Card>
                  ))}
                </div>
                <div className="mt-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className={`font-medium ${overallProgress.text}`}>
                      {overallProgress.label}
                    </span>
                    <span className={`font-semibold ${overallProgress.text}`}>
                      {overallPercentage.toFixed(1)}% used
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label="Overall space budget spending"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={overallBarWidth}
                    aria-valuetext={`${overallPercentage.toFixed(1)}% used`}
                    className="relative h-2.5 overflow-hidden rounded-full bg-slate-100"
                  >
                    <div
                      className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-300"
                      style={{
                        width:
                          overallBarWidth > 0
                            ? `max(${overallBarWidth}%, 4px)`
                            : '0%',
                        backgroundColor: overallProgress.fillColor,
                      }}
                    />
                  </div>
                </div>
              </section>

              <section aria-label="Category budgets">
                <h3 className="mb-3 text-sm font-semibold text-slate-900">
                  Category budgets
                </h3>
                <div className="grid gap-3 md:grid-cols-2">
                  {budgets.map((budget) => {
                    const budgetMinor = toMinorUnits(budget.amount);
                    const spentMinor = toMinorUnits(budget.spent);
                    const categoryRemaining = budgetMinor - spentMinor;
                    const categoryPercentage = calculateUsagePercentage(
                      spentMinor,
                      budgetMinor
                    );

                    return (
                      <Card
                        key={budget.id}
                        className="border-slate-200 bg-white shadow-xs"
                      >
                        <CardHeader className="gap-3 pb-0">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <CardTitle className="break-words text-base text-slate-900">
                                {budget.category_name}
                              </CardTitle>
                              <Badge variant="outline" className="mt-2">
                                {formatBudgetMonth(budget.month)}
                              </Badge>
                            </div>
                            {categoryRemaining < 0n ? (
                              <Badge variant="destructive">Over budget</Badge>
                            ) : null}
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-4">
                          <dl className="grid grid-cols-2 gap-3 text-sm">
                            <div className="rounded-lg bg-slate-50 p-3">
                              <dt className="text-xs text-slate-500">Budget</dt>
                              <dd className="mt-1 break-words font-semibold text-slate-900">
                                {formatMinorUnitsCurrency(budgetMinor, space?.currency_code)}
                              </dd>
                            </div>
                            <div className="rounded-lg bg-slate-50 p-3">
                              <dt className="text-xs text-slate-500">Spent</dt>
                              <dd className="mt-1 break-words font-semibold text-slate-900">
                                {formatMinorUnitsCurrency(spentMinor, space?.currency_code)}
                              </dd>
                            </div>
                            <div className="col-span-2 flex items-center justify-between gap-2 rounded-lg bg-slate-50 p-3">
                              <dt className="text-xs text-slate-500">Remaining</dt>
                              <dd
                                className={`break-words text-right font-semibold ${categoryRemaining < 0n ? 'text-rose-700' : 'text-slate-900'}`}
                              >
                                {formatMinorUnitsCurrency(categoryRemaining, space?.currency_code)}
                              </dd>
                            </div>
                          </dl>
                          <ProgressBar
                            percentage={categoryPercentage}
                            label={`${budget.category_name} budget spending`}
                          />
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </section>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
