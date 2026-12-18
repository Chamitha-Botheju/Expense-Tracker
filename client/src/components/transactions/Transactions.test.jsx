import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const apiMock = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
}));

vi.mock('@/lib/api', () => ({ api: apiMock }));

import Transactions from '@/pages/Transactions';
import { AuthContext } from '@/context/auth-context';

const spaces = [
  {
    id: 'space-general',
    name: 'General Finances',
    status: 'active',
    is_default: true,
    currency_code: 'LKR',
  },
  {
    id: 'space-trip',
    name: 'Trip Savings',
    status: 'active',
    is_default: false,
    currency_code: 'LKR',
  },
  {
    id: 'space-archived',
    name: 'Archived Wallet',
    status: 'archived',
    is_default: false,
    currency_code: 'LKR',
  },
];

const categories = [
  { id: 'category-salary', name: 'Salary', type: 'income' },
  { id: 'category-groceries', name: 'Groceries', type: 'expense' },
];

const incomeTransaction = {
  id: 'tx-income',
  type: 'income',
  from_space_id: null,
  from_space_name: null,
  from_space_deleted_at: null,
  to_space_id: 'space-general',
  to_space_name: 'General Finances',
  to_space_deleted_at: null,
  category_id: 'category-salary',
  category_name: 'Salary',
  amount: '2500.00',
  description: 'Monthly salary',
  transaction_date: '2026-12-01',
};

const expenseTransaction = {
  id: 'tx-expense',
  type: 'expense',
  from_space_id: 'space-general',
  from_space_name: 'General Finances',
  from_space_deleted_at: null,
  to_space_id: null,
  to_space_name: null,
  to_space_deleted_at: null,
  category_id: 'category-groceries',
  category_name: 'Groceries',
  amount: '45.75',
  description: 'Weekly groceries',
  transaction_date: '2026-12-02',
};

const transferTransaction = {
  id: 'tx-transfer',
  type: 'transfer',
  from_space_id: 'space-general',
  from_space_name: 'General Finances',
  from_space_deleted_at: null,
  to_space_id: 'space-trip',
  to_space_name: 'Trip Savings',
  to_space_deleted_at: null,
  category_id: null,
  category_name: null,
  amount: '300.00',
  description: 'Trip fund transfer',
  transaction_date: '2026-12-03',
};

const archivedTransaction = {
  ...expenseTransaction,
  id: 'tx-archived',
  from_space_id: 'space-archived',
  from_space_name: 'Archived Wallet',
  description: 'Archived space purchase',
};

let transactions;
let detailRequests;
let refreshUser;

function listResponse(rows = transactions) {
  return {
    transactions: rows,
    pagination: {
      page: 1,
      limit: 20,
      total: rows.length,
      totalPages: rows.length ? 1 : 0,
    },
  };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function renderTransactions() {
  return render(
    <AuthContext.Provider
      value={{
        defaultSpace: spaces[0],
        refreshUser,
        user: { id: 'test-user', name: 'Test User' },
        isLoading: false,
        isAuthenticated: true,
      }}
    >
      <Transactions />
    </AuthContext.Provider>
  );
}

async function chooseOption(user, label, option) {
  await user.click(screen.getByRole('combobox', { name: label }));
  await user.click(await screen.findByRole('option', { name: option }));
}

async function openNewTransaction(user) {
  await user.click(screen.getByRole('button', { name: 'New Transaction' }));
  expect(await screen.findByRole('dialog')).toBeInTheDocument();
}

async function completeDefaultExpenseForm(user, amount = '25.00') {
  await chooseOption(user, 'Expense Category', 'Groceries');
  await user.type(screen.getByLabelText('Amount'), amount);
}

describe('Transactions page and dialogs', () => {
  beforeEach(() => {
    transactions = [];
    detailRequests = new Map();
    refreshUser = vi.fn().mockResolvedValue(null);

    apiMock.get.mockImplementation((path) => {
      if (path === '/spaces') return Promise.resolve({ spaces });
      if (path === '/categories') return Promise.resolve({ categories });
      if (path.startsWith('/transactions?')) return Promise.resolve(listResponse());
      if (path.startsWith('/transactions/')) {
        const transactionId = path.split('/').at(-1);
        return detailRequests.get(transactionId) || Promise.resolve({
          transaction: transactions.find(({ id }) => id === transactionId),
        });
      }
      return Promise.resolve({});
    });
    apiMock.post.mockResolvedValue({ status: 'ok' });
    apiMock.put.mockResolvedValue({ status: 'ok' });
    apiMock.patch.mockResolvedValue({ status: 'ok' });
    apiMock.delete.mockResolvedValue({ status: 'ok' });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders income, expense, and transfer records', async () => {
    transactions = [incomeTransaction, expenseTransaction, transferTransaction];
    renderTransactions();

    expect(await screen.findByText('Monthly salary')).toBeInTheDocument();
    expect(screen.getByText('Weekly groceries')).toBeInTheDocument();
    expect(screen.getByText('Trip fund transfer')).toBeInTheDocument();
    expect(screen.getByText('Income')).toBeInTheDocument();
    expect(screen.getByText('Expense')).toBeInTheDocument();
    expect(screen.getByText('Transfer')).toBeInTheDocument();
    expect(screen.getByText('Salary')).toBeInTheDocument();
    expect(screen.getByText('Groceries')).toBeInTheDocument();
  });

  it('shows the loading skeleton while transactions are pending', async () => {
    apiMock.get.mockImplementation((path) => {
      if (path === '/spaces') return Promise.resolve({ spaces });
      if (path === '/categories') return Promise.resolve({ categories });
      if (path.startsWith('/transactions?')) return new Promise(() => {});
      return Promise.resolve({});
    });
    const { container } = renderTransactions();

    await screen.findByRole('heading', { name: 'Transactions' });
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0);
  });

  it('shows an empty state when the API returns no transactions', async () => {
    renderTransactions();
    expect(await screen.findByText('No transactions found')).toBeInTheDocument();
  });

  it('shows a retryable error when loading transactions fails', async () => {
    apiMock.get.mockImplementation((path) => {
      if (path === '/spaces') return Promise.resolve({ spaces });
      if (path === '/categories') return Promise.resolve({ categories });
      if (path.startsWith('/transactions?')) return Promise.reject(new Error('Unable to load ledger'));
      return Promise.resolve({});
    });
    renderTransactions();

    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load ledger');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('applies transaction type, space, category, and date filters to API requests', async () => {
    const user = userEvent.setup();
    renderTransactions();
    await screen.findByText('No transactions found');

    await chooseOption(user, 'Filter by transaction type', 'Expense');
    await chooseOption(user, 'Filter by financial space', 'Trip Savings');
    await chooseOption(user, 'Filter by category', 'Groceries (expense)');
    fireEvent.change(screen.getByLabelText('Start Date'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('End Date'), { target: { value: '2026-12-20' } });

    await waitFor(() => {
      const listCalls = apiMock.get.mock.calls
        .filter(([path]) => path.startsWith('/transactions?'));
      const latestPath = listCalls.at(-1)[0];
      const params = new URLSearchParams(latestPath.split('?')[1]);
      expect(params.get('type')).toBe('expense');
      expect(params.get('space_id')).toBe('space-trip');
      expect(params.get('category_id')).toBe('category-groceries');
      expect(params.get('start_date')).toBe('2026-12-01');
      expect(params.get('end_date')).toBe('2026-12-20');
    });
  });

  it('creates an income transaction with the selected income category', async () => {
    const user = userEvent.setup();
    renderTransactions();
    await screen.findByText('No transactions found');
    await openNewTransaction(user);
    await chooseOption(user, 'Transaction Type', 'Income');
    await chooseOption(user, 'Income Category', 'Salary');
    await user.type(screen.getByLabelText('Amount'), '2200.00');
    await user.type(screen.getByLabelText('Description'), 'Salary payment');
    await user.click(screen.getByRole('button', { name: 'Create Transaction' }));

    await waitFor(() => expect(apiMock.post).toHaveBeenCalledWith('/transactions', expect.objectContaining({
      type: 'income',
      to_space_id: 'space-general',
      category_id: 'category-salary',
      amount: '2200.00',
      description: 'Salary payment',
    })));
  });

  it('creates an expense transaction with the selected expense category', async () => {
    const user = userEvent.setup();
    renderTransactions();
    await screen.findByText('No transactions found');
    await openNewTransaction(user);
    await completeDefaultExpenseForm(user, '67.25');
    await user.click(screen.getByRole('button', { name: 'Create Transaction' }));

    await waitFor(() => expect(apiMock.post).toHaveBeenCalledWith('/transactions', expect.objectContaining({
      type: 'expense',
      from_space_id: 'space-general',
      category_id: 'category-groceries',
      amount: '67.25',
    })));
  });

  it('creates a transfer between selected active source and destination spaces', async () => {
    const user = userEvent.setup();
    renderTransactions();
    await screen.findByText('No transactions found');
    await openNewTransaction(user);
    await chooseOption(user, 'Transaction Type', 'Transfer');

    expect(screen.queryByText(/at least two active financial spaces/i)).not.toBeInTheDocument();
    await chooseOption(user, 'Source Space', 'Trip Savings');
    await chooseOption(user, 'Destination Space', 'General Finances');
    await user.type(screen.getByLabelText('Amount'), '80.00');
    await user.click(screen.getByRole('button', { name: 'Create Transaction' }));

    await waitFor(() => expect(apiMock.post).toHaveBeenCalledWith('/transactions', expect.objectContaining({
      type: 'transfer',
      from_space_id: 'space-trip',
      to_space_id: 'space-general',
      amount: '80.00',
    })));
    expect(apiMock.post.mock.calls[0][1]).not.toHaveProperty('category_id');
  });

  it('validates required fields and rejects non-positive transaction amounts', async () => {
    const user = userEvent.setup();
    renderTransactions();
    await screen.findByText('No transactions found');
    await openNewTransaction(user);

    await user.click(screen.getByRole('button', { name: 'Create Transaction' }));
    expect(await screen.findByText('Amount is required')).toBeInTheDocument();
    expect(screen.getByText('Expense category is required')).toBeInTheDocument();
    expect(apiMock.post).not.toHaveBeenCalled();

    await completeDefaultExpenseForm(user, '0');
    await user.click(screen.getByRole('button', { name: 'Create Transaction' }));
    expect(await screen.findByText('Amount must be greater than zero')).toBeInTheDocument();
    expect(apiMock.post).not.toHaveBeenCalled();
  });

  it('loads existing details before enabling edit and submits the updated transaction', async () => {
    const user = userEvent.setup();
    transactions = [{ ...expenseTransaction }];
    const detail = deferred();
    detailRequests.set(expenseTransaction.id, detail.promise);
    renderTransactions();

    const row = await screen.findByRole('row', { name: /Weekly groceries/ });
    await user.click(within(row).getByRole('button', { name: 'Edit transaction' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByLabelText('Amount')).toHaveValue('45.75');
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeDisabled();
    expect(apiMock.get).toHaveBeenCalledWith(`/transactions/${expenseTransaction.id}`, expect.objectContaining({ signal: expect.any(AbortSignal) }));

    await act(async () => {
      detail.resolve({
        transaction: {
          ...expenseTransaction,
          amount: '50.25',
          description: 'Fresh detail response',
        },
      });
    });
    await waitFor(() => expect(screen.getByLabelText('Amount')).toHaveValue('50.25'));
    expect(screen.getByLabelText('Description')).toHaveValue('Fresh detail response');

    await user.clear(screen.getByLabelText('Amount'));
    await user.type(screen.getByLabelText('Amount'), '55.00');
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => expect(apiMock.put).toHaveBeenCalledWith(`/transactions/${expenseTransaction.id}`, expect.objectContaining({
      amount: '55.00',
      from_space_id: 'space-general',
      category_id: 'category-groceries',
    })));
  });

  it('ignores a stale detail response after cancelling edit and opening a new transaction', async () => {
    const user = userEvent.setup();
    transactions = [{ ...expenseTransaction }];
    const detail = deferred();
    detailRequests.set(expenseTransaction.id, detail.promise);
    renderTransactions();

    const row = await screen.findByRole('row', { name: /Weekly groceries/ });
    await user.click(within(row).getByRole('button', { name: 'Edit transaction' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    await user.click(screen.getByRole('button', { name: 'New Transaction' }));
    const submit = await screen.findByRole('button', { name: 'Create Transaction' });
    expect(submit).toBeEnabled();

    await act(async () => {
      detail.resolve({ transaction: { ...expenseTransaction, amount: '999.00' } });
    });
    expect(screen.getByLabelText('Amount')).toHaveValue('');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(submit).toBeEnabled();
  });

  it('displays API errors from a failed transaction save', async () => {
    const user = userEvent.setup();
    apiMock.post.mockRejectedValueOnce(new Error('Transaction could not be saved'));
    renderTransactions();
    await screen.findByText('No transactions found');
    await openNewTransaction(user);
    await completeDefaultExpenseForm(user);
    await user.click(screen.getByRole('button', { name: 'Create Transaction' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Transaction could not be saved');
  });

  it('confirms deletion, supports cancellation, and handles successful deletion', async () => {
    const user = userEvent.setup();
    transactions = [{ ...expenseTransaction }];
    renderTransactions();

    const row = await screen.findByRole('row', { name: /Weekly groceries/ });
    await user.click(within(row).getByRole('button', { name: 'Delete transaction' }));
    expect(await screen.findByText(/Are you sure you want to delete this transaction/)).toBeInTheDocument();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(apiMock.delete).not.toHaveBeenCalled();

    const currentRow = await screen.findByRole('row', { name: /Weekly groceries/ });
    await user.click(within(currentRow).getByRole('button', { name: 'Delete transaction' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(apiMock.delete).toHaveBeenCalledWith(`/transactions/${expenseTransaction.id}`));
    await waitFor(() => expect(apiMock.get).toHaveBeenCalledWith(expect.stringMatching(/^\/transactions\?/), expect.any(Object)));
  });

  it('keeps transactions from archived spaces read-only and excludes archived spaces from new transaction choices', async () => {
    const user = userEvent.setup();
    transactions = [archivedTransaction];
    renderTransactions();

    const row = await screen.findByRole('row', { name: /Archived space purchase/ });
    expect(within(row).getByText('Archived space (read-only)')).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Edit transaction' })).toBeDisabled();
    expect(within(row).getByRole('button', { name: 'Delete transaction' })).toBeDisabled();

    await openNewTransaction(user);
    await user.click(screen.getByRole('combobox', { name: 'Source Space' }));
    expect(screen.queryByRole('option', { name: 'Archived Wallet' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'General Finances' })).toBeInTheDocument();
  });

  it('displays failed delete requests without closing the confirmation dialog', async () => {
    const user = userEvent.setup();
    transactions = [{ ...expenseTransaction }];
    apiMock.delete.mockRejectedValueOnce(new Error('Deletion failed'));
    renderTransactions();

    const row = await screen.findByRole('row', { name: /Weekly groceries/ });
    await user.click(within(row).getByRole('button', { name: 'Delete transaction' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Deletion failed');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('prevents duplicate creates while the request is pending', async () => {
    const user = userEvent.setup();
    const pendingRequest = deferred();
    apiMock.post.mockReturnValue(pendingRequest.promise);
    renderTransactions();
    await screen.findByText('No transactions found');
    await openNewTransaction(user);
    await completeDefaultExpenseForm(user);
    await user.click(screen.getByRole('button', { name: 'Create Transaction' }));

    const saving = await screen.findByRole('button', { name: 'Saving...' });
    expect(saving).toBeDisabled();
    await user.click(saving);
    expect(apiMock.post).toHaveBeenCalledTimes(1);

    await act(async () => {
      pendingRequest.resolve({ status: 'ok' });
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
