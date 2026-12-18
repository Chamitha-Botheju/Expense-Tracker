import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const apiMock = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: apiMock }));

import Budgets from '@/pages/Budgets';
import { AuthContext } from '@/context/auth-context';

const spaces = [
  { id: 'space-main', name: 'General Finances', is_default: true, status: 'active', currency_code: 'LKR' },
  { id: 'space-trip', name: 'Trip Savings', is_default: false, status: 'active', currency_code: 'LKR' },
  { id: 'space-old', name: 'Old Space', is_default: false, status: 'archived', currency_code: 'LKR' },
];
const categories = [{ id: 'cat-food', name: 'Food', type: 'expense' }];
const originalBudget = {
  id: 'budget-food', space_id: 'space-main', space_name: 'General Finances', space_status: 'active',
  category_id: 'cat-food', category_name: 'Food', month: '2026-12-01', amount: '10000.00',
  spent: '12500.00', remaining: '-2500.00', percentage_used: '125.0',
};
let budgets;
let refreshUser;

function renderBudgets() {
  return render(
    <AuthContext.Provider value={{ refreshUser, isAuthenticated: true }}>
      <Budgets />
    </AuthContext.Provider>
  );
}

function budgetCard(name = 'Food') {
  const card = screen.getByText(name).closest('[data-slot="card"]');
  if (!card) throw new Error(`Budget card ${name} not found`);
  return within(card);
}

async function choose(user, label, option) {
  await user.click(screen.getByRole('combobox', { name: label }));
  await user.click(await screen.findByRole('option', { name: option }));
}

describe('Budgets page', () => {
  beforeEach(() => {
    budgets = [{ ...originalBudget }];
    refreshUser = vi.fn().mockResolvedValue(null);
    apiMock.get.mockReset().mockImplementation((path) => {
      if (path.startsWith('/budgets?')) return Promise.resolve({ budgets: [...budgets], pagination: { page: 1, limit: 100, total: budgets.length, totalPages: 1 } });
      if (path === '/spaces') return Promise.resolve({ spaces });
      if (path === '/categories?type=expense') return Promise.resolve({ categories });
      return Promise.resolve({});
    });
    apiMock.post.mockReset().mockImplementation(async (_path, payload) => {
      budgets = [{ ...originalBudget, ...payload, id: 'budget-new', category_name: 'Food', space_name: 'Trip Savings', spent: '0.00', remaining: payload.amount, percentage_used: '0' }, ...budgets];
      return { budget: budgets[0] };
    });
    apiMock.put.mockReset().mockResolvedValue({ budget: originalBudget });
    apiMock.delete.mockReset().mockResolvedValue({ status: 'ok' });
  });

  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('renders budgets, overspending values, progress and loading, empty, and error states', async () => {
    const { unmount } = renderBudgets();
    expect(document.querySelector('.animate-pulse')).toBeInTheDocument();
    expect(await screen.findByText('125.0% used')).toBeInTheDocument();
    expect(screen.getByText(/Over budget/)).toBeInTheDocument();
    expect(budgetCard().getByText(/12,500/)).toBeInTheDocument();
    expect(budgetCard().getByText(/-LKR\s*2,500/)).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Food budget spending' })).toHaveAttribute('aria-valuenow', '100');
    unmount();

    apiMock.get.mockReset().mockImplementation((path) => path.startsWith('/budgets?') ? Promise.resolve({ budgets: [], pagination: {} }) : Promise.resolve({ spaces, categories }));
    renderBudgets();
    expect(await screen.findByText('No budgets found')).toBeInTheDocument();
    cleanup();

    let retryBudgetRequest = true;
    apiMock.get.mockReset().mockImplementation((path) => {
      if (path.startsWith('/budgets?')) {
        if (retryBudgetRequest) {
          retryBudgetRequest = false;
          return Promise.reject(new Error('Budget data unavailable'));
        }
        return Promise.resolve({ budgets: [{ ...originalBudget }], pagination: { page: 1, limit: 100, total: 1, totalPages: 1 } });
      }
      return Promise.resolve(path === '/spaces' ? { spaces } : { categories });
    });
    const user = userEvent.setup();
    renderBudgets();
    expect(await screen.findByRole('alert')).toHaveTextContent('Budget data unavailable');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Food')).toBeInTheDocument();
  });

  it('creates a budget for an active space and expense category, validates amounts, and displays duplicate conflicts', async () => {
    const user = userEvent.setup();
    renderBudgets();
    await screen.findByText('Food');
    await user.click(screen.getByRole('button', { name: 'New Budget' }));
    const dialog = screen.getByRole('dialog');
    await user.clear(within(dialog).getByLabelText('Budget amount (LKR)'));
    await user.type(within(dialog).getByLabelText('Budget amount (LKR)'), '0');
    await user.click(within(dialog).getByRole('button', { name: 'Create Budget' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Enter a positive budget amount');
    expect(apiMock.post).not.toHaveBeenCalled();

    await user.clear(within(dialog).getByLabelText('Budget amount (LKR)'));
    await user.type(within(dialog).getByLabelText('Budget amount (LKR)'), '2500.75');
    apiMock.post.mockRejectedValueOnce(Object.assign(new Error('duplicate'), { status: 409 }));
    await user.click(within(dialog).getByRole('button', { name: 'Create Budget' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('A budget already exists');
    expect(apiMock.post).toHaveBeenCalledWith('/budgets', expect.objectContaining({ space_id: 'space-main', category_id: 'cat-food', amount: '2500.75' }));

    await user.clear(within(dialog).getByLabelText('Budget amount (LKR)'));
    await user.type(within(dialog).getByLabelText('Budget amount (LKR)'), '2500.75');
    await user.click(within(dialog).getByRole('button', { name: 'Create Budget' }));
    await waitFor(() => expect(apiMock.post).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Budget created successfully.')).toBeInTheDocument();
    expect(apiMock.get).toHaveBeenCalledWith('/budgets?page=1&limit=100', expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });

  it('edits amounts, deletes budgets, and supports cancelling deletion', async () => {
    const user = userEvent.setup();
    renderBudgets();
    await screen.findByText('Food');
    await user.click(budgetCard().getByRole('button', { name: 'Edit amount' }));
    const editDialog = screen.getByRole('dialog');
    await user.clear(within(editDialog).getByLabelText('Budget amount (LKR)'));
    await user.type(within(editDialog).getByLabelText('Budget amount (LKR)'), '15000');
    await user.click(within(editDialog).getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => expect(apiMock.put).toHaveBeenCalledWith('/budgets/budget-food', { amount: '15000' }));

    await user.click(budgetCard().getByRole('button', { name: 'Delete' }));
    const confirmDialog = screen.getByRole('dialog');
    await user.click(within(confirmDialog).getByRole('button', { name: 'Cancel' }));
    expect(apiMock.delete).not.toHaveBeenCalled();
    await user.click(budgetCard().getByRole('button', { name: 'Delete' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete Budget' }));
    await waitFor(() => expect(apiMock.delete).toHaveBeenCalledWith('/budgets/budget-food'));
  });

  it('filters by financial space and month and clears filters', async () => {
    const user = userEvent.setup();
    renderBudgets();
    await screen.findByText('Food');
    await choose(user, 'Financial space', 'Trip Savings');
    await waitFor(() => expect(apiMock.get).toHaveBeenCalledWith(expect.stringContaining('space_id=space-trip'), expect.anything()));
    await user.type(screen.getByLabelText('Month'), '2026-11');
    await waitFor(() => expect(apiMock.get).toHaveBeenCalledWith(expect.stringContaining('month=2026-11'), expect.anything()));
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(apiMock.get).toHaveBeenCalledWith('/budgets?page=1&limit=100', expect.anything()));
  });

  it('keeps archived-space budgets visible but read-only and excludes archived spaces from creation choices', async () => {
    budgets = [{ ...originalBudget, space_id: 'space-old', space_name: 'Old Space', space_status: 'archived' }];
    const user = userEvent.setup();
    renderBudgets();
    await screen.findByText('Archived space');
    expect(budgetCard().getByRole('button', { name: 'Edit amount' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'New Budget' }));
    const dialog = screen.getByRole('dialog');
    const spaceSelect = within(dialog).getByRole('combobox', { name: 'Financial space' });
    expect(spaceSelect).toBeEnabled();
    expect(within(dialog).getByRole('button', { name: 'Create Budget' })).toBeEnabled();
    await user.click(spaceSelect);
    await waitFor(() => expect(screen.queryByRole('option', { name: 'Old Space' })).not.toBeInTheDocument());
  });
});
