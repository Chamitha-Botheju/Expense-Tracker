import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

const apiMock = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: apiMock }));

import Dashboard from '@/pages/Dashboard';
import { AuthContext } from '@/context/auth-context';

const summary = {
  scope: { mode: 'combined', currency_code: 'LKR', month_start: '2026-12-01', month_end: '2026-12-31' },
  totals: { total_balance: '125000.00', monthly_income: '50000.00', monthly_expenses: '20000.00', net_cash_flow: '30000.00' },
  spaces: [
    { id: 'space-general', name: 'General Finances', space_type: 'general', status: 'active', currency_code: 'LKR', balance: '100000.00' },
    { id: 'space-trip', name: 'Trip Savings', space_type: 'savings', status: 'active', currency_code: 'LKR', balance: '25000.00' },
  ],
  expense_by_category: [{ category_id: 'cat-food', category_name: 'Dining', total_amount: '12000.00' }],
  recent_transactions: [{
    id: 'tx-lunch', type: 'expense', from_space_name: 'General Finances', category_name: 'Dining',
    amount: '2500.00', description: 'Lunch with colleagues', transaction_date: '2026-12-17',
  }],
};
const trends = {
  scope: { mode: 'combined', currency_code: 'LKR' },
  trends: [{ month: '2026-12-01', income: '50000.00', expenses: '20000.00' }],
};
let refreshUser;

function renderDashboard() {
  return render(
    <MemoryRouter>
      <AuthContext.Provider value={{ user: { name: 'Test User' }, refreshUser, isAuthenticated: true }}>
        <Dashboard />
      </AuthContext.Provider>
    </MemoryRouter>
  );
}

describe('Dashboard page', () => {
  beforeEach(() => {
    refreshUser = vi.fn().mockResolvedValue(null);
    apiMock.get.mockReset().mockImplementation((path) => Promise.resolve(path.startsWith('/dashboard/trends') ? trends : summary));
  });

  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('renders summary values, spaces, charts, category breakdown, and recent transactions', async () => {
    renderDashboard();
    expect(await screen.findByText('Dashboard')).toBeInTheDocument();
    const summarySection = screen.getByRole('region', { name: 'Financial summary' });
    expect(summarySection).toHaveTextContent('125,000.00');
    expect(summarySection).toHaveTextContent('50,000.00');
    expect(summarySection).toHaveTextContent('20,000.00');
    expect(screen.getByText('Income vs Expenses')).toBeInTheDocument();
    expect(screen.getByText('Expense Breakdown')).toBeInTheDocument();
    expect(screen.getAllByText('Dining').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Financial Spaces')).toBeInTheDocument();
    expect(screen.getAllByText('General Finances').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Trip Savings')).toBeInTheDocument();
    expect(screen.getByText('Recent Transactions')).toBeInTheDocument();
    expect(screen.getAllByText('Lunch with colleagues').length).toBeGreaterThanOrEqual(1);
  });

  it('changes trend period and filters dashboard data by active financial space', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findAllByText('General Finances');
    await user.click(screen.getByRole('combobox', { name: 'Select period' }));
    await user.click(await screen.findByRole('option', { name: 'Last 3 months' }));
    await waitFor(() => expect(apiMock.get).toHaveBeenCalledWith('/dashboard/trends?period=3', expect.anything()));

    await user.click(screen.getByRole('combobox', { name: 'Filter by financial space' }));
    await user.click(await screen.findByRole('option', { name: 'Trip Savings' }));
    await waitFor(() => expect(apiMock.get).toHaveBeenCalledWith('/dashboard/summary?space_id=space-trip', expect.anything()));
    await waitFor(() => expect(apiMock.get).toHaveBeenCalledWith('/dashboard/trends?period=3&space_id=space-trip', expect.anything()));
  });

  it('shows empty states for trend, category, space, and transaction sections', async () => {
    apiMock.get.mockImplementation((path) => Promise.resolve(path.startsWith('/dashboard/trends') ? { trends: [] } : {
      ...summary,
      totals: { total_balance: '0.00', monthly_income: '0.00', monthly_expenses: '0.00', net_cash_flow: '0.00' },
      spaces: [], expense_by_category: [], recent_transactions: [],
    }));
    renderDashboard();
    expect(await screen.findByText('No income or expense transactions recorded for this period.')).toBeInTheDocument();
    expect(screen.getByText('No expenses recorded this month.')).toBeInTheDocument();
    expect(screen.getByText('No financial spaces found.')).toBeInTheDocument();
    expect(screen.getByText('No transactions recorded yet.')).toBeInTheDocument();
  });

  it('shows loading and retryable API errors', async () => {
    let summaryCalls = 0;
    apiMock.get.mockImplementation((path) => {
      if (path.startsWith('/dashboard/trends')) return Promise.resolve(trends);
      summaryCalls += 1;
      return summaryCalls === 1 ? Promise.reject(new Error('Dashboard summary unavailable')) : Promise.resolve(summary);
    });
    const user = userEvent.setup();
    const { container } = renderDashboard();
    expect(container.querySelector('.animate-pulse')).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent('Dashboard summary unavailable');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect((await screen.findAllByText('General Finances')).length).toBeGreaterThanOrEqual(2);
  });
});
