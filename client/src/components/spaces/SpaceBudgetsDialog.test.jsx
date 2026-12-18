import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const apiMock = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: apiMock }));

import SpaceBudgetsDialog from '@/components/spaces/SpaceBudgetsDialog';
import { AuthContext } from '@/context/auth-context';
import { getTodayColomboDate } from '@/lib/transactionMeta';

const activeSpace = { id: 'space-trip', name: 'Trip Savings', status: 'active', currency_code: 'LKR' };
const archivedSpace = { ...activeSpace, status: 'archived' };
const fixtureBudgets = [
  { id: 'budget-food', category_name: 'Food', month: '2026-12-01', amount: '10000.00', spent: '12500.00' },
  { id: 'budget-travel', category_name: 'Travel', month: '2026-12-01', amount: '5000.00', spent: '2500.00' },
];
let refreshUser;

function renderDialog({ open = true, space = activeSpace, onOpenChange = vi.fn() } = {}) {
  return {
    onOpenChange,
    ...render(
      <AuthContext.Provider value={{ refreshUser, isAuthenticated: true }}>
        <SpaceBudgetsDialog open={open} onOpenChange={onOpenChange} space={space} />
      </AuthContext.Provider>
    ),
  };
}

function deferred() {
  let resolve;
  const promise = new Promise((resolvePromise) => { resolve = resolvePromise; });
  return { promise, resolve };
}

describe('SpaceBudgetsDialog', () => {
  beforeEach(() => {
    refreshUser = vi.fn().mockResolvedValue(null);
    apiMock.get.mockReset().mockImplementation(() => Promise.resolve({
      budgets: fixtureBudgets,
      pagination: { totalPages: 1 },
    }));
  });

  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('opens for the selected space, defaults to the Colombo month, closes, and fetches a new month', async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderDialog();
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Trip Savings')).toBeInTheDocument();
    const monthInput = within(dialog).getByLabelText('Budget month');
    expect(monthInput).toHaveValue(getTodayColomboDate().slice(0, 7));
    await user.clear(monthInput);
    await user.type(monthInput, '2026-11');
    await waitFor(() => expect(apiMock.get).toHaveBeenCalledWith(
      '/budgets?space_id=space-trip&month=2026-11&page=1&limit=100',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    ));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it('shows combined and category totals using exact decimal sums, including overspending', async () => {
    renderDialog();
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('Total budget')).toBeInTheDocument();
    const summary = within(dialog).getByRole('region', { name: 'Combined monthly budget summary' });
    const totalBudget = within(summary).getByText('Total budget').closest('[data-slot="card"]');
    const totalSpent = within(summary).getByText('Total spent').closest('[data-slot="card"]');
    expect(within(totalBudget).getByText(/15,000\.00/)).toBeInTheDocument();
    expect(within(totalSpent).getByText(/15,000\.00/)).toBeInTheDocument();
    expect(within(summary).getAllByText(/100\.0%/).length).toBeGreaterThanOrEqual(1);
    const foodCard = within(dialog).getByText('Food').closest('[data-slot="card"]');
    expect(within(foodCard).getByText(/-LKR\s*2,500\.00/)).toBeInTheDocument();
    expect(within(foodCard).getByText('125.0% used')).toBeInTheDocument();
    expect(within(foodCard).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
  });

  it('marks archived-space budgets read-only and presents empty, loading, error, and retry states', async () => {
    const pending = deferred();
    apiMock.get.mockImplementationOnce(() => pending.promise);
    const { unmount } = renderDialog({ space: archivedSpace });
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Archived · read only')).toBeInTheDocument();
    expect(within(dialog).getByText(/Historical budgets are available to view/)).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Loading budgets')).toBeInTheDocument();
    await act(async () => pending.resolve({ budgets: [], pagination: { totalPages: 1 } }));
    expect(await within(dialog).findByText(/No budgets for/)).toBeInTheDocument();
    unmount();

    const user = userEvent.setup();
    apiMock.get.mockReset()
      .mockRejectedValueOnce(new Error('Space budgets unavailable'))
      .mockResolvedValue({ budgets: fixtureBudgets, pagination: { totalPages: 1 } });
    renderDialog({ space: archivedSpace });
    expect(await screen.findByRole('alert')).toHaveTextContent('Space budgets unavailable');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Food')).toBeInTheDocument();
  });
});
