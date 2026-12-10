import { useEffect, useState } from 'react';
import {
  ArrowUpDown,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import ExpenseBreakdownChart from '@/components/dashboard/ExpenseBreakdownChart';
import FinancialSpacesOverview from '@/components/dashboard/FinancialSpacesOverview';
import IncomeExpenseChart from '@/components/dashboard/IncomeExpenseChart';
import RecentTransactions from '@/components/dashboard/RecentTransactions';
import SummaryCard from '@/components/dashboard/SummaryCard';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/lib/api';
import { formatCurrency } from '@/lib/format';

export default function Dashboard() {
  const { user, refreshUser } = useAuth();

  const [selectedSpaceId, setSelectedSpaceId] = useState('all');
  const [period, setPeriod] = useState('6');
  const [activeSpaceOptions, setActiveSpaceOptions] = useState([]);

  const [summaryData, setSummaryData] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState('');
  const [summaryRetryKey, setSummaryRetryKey] = useState(0);

  const [trendsData, setTrendsData] = useState(null);
  const [trendsLoading, setTrendsLoading] = useState(true);
  const [trendsError, setTrendsError] = useState('');
  const [trendsRetryKey, setTrendsRetryKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const query =
      selectedSpaceId !== 'all'
        ? `?space_id=${encodeURIComponent(selectedSpaceId)}`
        : '';

    api
      .get(`/dashboard/summary${query}`, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) {
          return;
        }
        setSummaryData(data);
        setSummaryError('');
        if (selectedSpaceId === 'all' && Array.isArray(data?.spaces)) {
          setActiveSpaceOptions(
            data.spaces.filter((space) => space.status === 'active')
          );
        }
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') {
          return;
        }
        if (error?.status === 401) {
          refreshUser().catch(() => {});
          return;
        }
        setSummaryError(
          error?.message || 'Failed to load dashboard summary.'
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setSummaryLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [selectedSpaceId, summaryRetryKey, refreshUser]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ period });
    if (selectedSpaceId !== 'all') {
      params.set('space_id', selectedSpaceId);
    }

    api
      .get(`/dashboard/trends?${params.toString()}`, {
        signal: controller.signal,
      })
      .then((data) => {
        if (controller.signal.aborted) {
          return;
        }
        setTrendsData(data);
        setTrendsError('');
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') {
          return;
        }
        if (error?.status === 401) {
          refreshUser().catch(() => {});
          return;
        }
        setTrendsError(
          error?.message || 'Failed to load monthly cashflow trends.'
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setTrendsLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [selectedSpaceId, period, trendsRetryKey, refreshUser]);

  function handleSpaceChange(nextSpaceId) {
    if (nextSpaceId === selectedSpaceId) {
      return;
    }
    setSummaryLoading(true);
    setTrendsLoading(true);
    setSummaryError('');
    setTrendsError('');
    setSelectedSpaceId(nextSpaceId);
  }

  function handlePeriodChange(nextPeriod) {
    if (nextPeriod === period) {
      return;
    }
    setTrendsLoading(true);
    setTrendsError('');
    setPeriod(nextPeriod);
  }

  function handleRetry() {
    if (summaryError) {
      setSummaryLoading(true);
      setSummaryError('');
      setSummaryRetryKey((prev) => prev + 1);
    }
    if (trendsError) {
      setTrendsLoading(true);
      setTrendsError('');
      setTrendsRetryKey((prev) => prev + 1);
    }
  }

  const currencyCode =
    summaryData?.scope?.currency_code ||
    trendsData?.scope?.currency_code ||
    'LKR';
  const totals = summaryData?.totals;
  const scopeLabel =
    summaryData?.scope?.mode === 'space' && summaryData?.scope?.space
      ? summaryData.scope.space.name
      : 'All Spaces';

  const netCashFlowPositive = Number(totals?.net_cash_flow ?? 0) >= 0;
  const errorMessage = summaryError || trendsError;

  return (
    <div className="space-y-6">
      {/* Heading & Space Selector */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
            Dashboard
          </h2>
          <p className="text-sm text-slate-500">
            Welcome back, {user?.name || 'User'}. Viewing{' '}
            <span className="font-medium text-slate-700">{scopeLabel}</span>
            {summaryData?.scope?.month_start
              ? ` (${summaryData.scope.month_start} to ${summaryData.scope.month_end})`
              : ''}
            .
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Select value={selectedSpaceId} onValueChange={handleSpaceChange}>
            <SelectTrigger
              className="w-full bg-white sm:w-60"
              aria-label="Filter by financial space"
            >
              <SelectValue placeholder="All Spaces" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Spaces (Combined)</SelectItem>
              {activeSpaceOptions.map((space) => (
                <SelectItem key={space.id} value={space.id}>
                  {space.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* API Error Banner */}
      {errorMessage ? (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive sm:flex-row sm:items-center"
        >
          <span>{errorMessage}</span>
          <Button
            variant="outline"
            size="sm"
            onClick={handleRetry}
            className="border-destructive/30 bg-white text-destructive hover:bg-destructive/5"
          >
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            Retry
          </Button>
        </div>
      ) : null}

      {/* Summary Cards */}
      <section
        aria-label="Financial summary"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <SummaryCard
          title="Total Balance"
          value={formatCurrency(totals?.total_balance, currencyCode)}
          subtitle={
            summaryData?.scope?.mode === 'space'
              ? 'Current space ledger balance'
              : 'Combined across all spaces'
          }
          icon={Wallet}
          tone="neutral"
          isLoading={summaryLoading}
        />
        <SummaryCard
          title="Monthly Income"
          value={formatCurrency(totals?.monthly_income, currencyCode)}
          subtitle="Current month (Asia/Colombo)"
          icon={TrendingUp}
          tone="income"
          valueClassName="text-emerald-700"
          isLoading={summaryLoading}
        />
        <SummaryCard
          title="Monthly Expenses"
          value={formatCurrency(totals?.monthly_expenses, currencyCode)}
          subtitle="Current month (Asia/Colombo)"
          icon={TrendingDown}
          tone="expense"
          valueClassName="text-rose-700"
          isLoading={summaryLoading}
        />
        <SummaryCard
          title="Net Cash Flow"
          value={formatCurrency(totals?.net_cash_flow, currencyCode)}
          subtitle="Monthly income minus expenses"
          icon={ArrowUpDown}
          tone={netCashFlowPositive ? 'positive' : 'negative'}
          valueClassName={
            netCashFlowPositive ? 'text-sky-700' : 'text-amber-700'
          }
          isLoading={summaryLoading}
        />
      </section>

      {/* Charts Row */}
      <section className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <IncomeExpenseChart
            trends={trendsData?.trends || []}
            currencyCode={currencyCode}
            period={period}
            onPeriodChange={handlePeriodChange}
            isLoading={trendsLoading}
          />
        </div>
        <div>
          <ExpenseBreakdownChart
            categories={summaryData?.expense_by_category || []}
            currencyCode={currencyCode}
            isLoading={summaryLoading}
          />
        </div>
      </section>

      {/* Spaces & Recent Transactions */}
      <section className="grid gap-6 lg:grid-cols-3">
        <div>
          <FinancialSpacesOverview
            spaces={summaryData?.spaces || []}
            isLoading={summaryLoading}
          />
        </div>
        <div className="lg:col-span-2">
          <RecentTransactions
            transactions={summaryData?.recent_transactions || []}
            currencyCode={currencyCode}
            isLoading={summaryLoading}
          />
        </div>
      </section>
    </div>
  );
}
