import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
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

import Categories from '@/pages/Categories';
import { AuthContext } from '@/context/auth-context';

const initialCategories = [
  { id: 'category-salary', name: 'Salary', type: 'income' },
  { id: 'category-interest', name: 'Interest', type: 'income' },
  { id: 'category-grocery', name: 'Groceries', type: 'expense' },
  { id: 'category-transport', name: 'Transport', type: 'expense' },
];

let categoriesState;
let refreshUser;
let createdCategoryId;

function renderCategories() {
  return render(
    <AuthContext.Provider value={{ refreshUser, defaultSpace: null, isAuthenticated: true }}>
      <Categories />
    </AuthContext.Provider>
  );
}

function getCategoryCard(name) {
  const title = screen.getByText(name);
  const card = title.closest('[data-slot="card"]');
  if (!card) throw new Error(`Card for ${name} was not found`);
  return within(card);
}

function deferred() {
  let resolve;
  const promise = new Promise((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

describe('Categories page', () => {
  beforeEach(() => {
    categoriesState = initialCategories.map((category) => ({ ...category }));
    refreshUser = vi.fn().mockResolvedValue(null);
    createdCategoryId = 0;

    apiMock.get.mockReset().mockImplementation((path) => {
      if (path === '/categories') {
        return Promise.resolve({ categories: categoriesState.map((category) => ({ ...category })) });
      }
      return Promise.resolve({});
    });
    apiMock.post.mockReset().mockImplementation(async (_path, payload) => {
      createdCategoryId += 1;
      const category = { ...payload, id: `category-created-${createdCategoryId}` };
      categoriesState = [...categoriesState, category];
      return { category };
    });
    apiMock.put.mockReset().mockImplementation(async (path, payload) => {
      const id = path.split('/').at(-1);
      categoriesState = categoriesState.map((category) => category.id === id ? { ...category, ...payload } : category);
      return { category: categoriesState.find((category) => category.id === id) };
    });
    apiMock.patch.mockReset().mockResolvedValue({});
    apiMock.delete.mockReset().mockImplementation(async (path) => {
      const id = path.split('/').at(-1);
      const deleted = categoriesState.find((category) => category.id === id);
      categoriesState = categoriesState.filter((category) => category.id !== id);
      return { category: deleted };
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('lists income and expense categories and switches between tabs', async () => {
    const user = userEvent.setup();
    renderCategories();

    expect(await screen.findByText('Salary')).toBeInTheDocument();
    expect(screen.getByText('Interest')).toBeInTheDocument();
    expect(screen.queryByText('Groceries')).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Income Categories/ })).toHaveAttribute('aria-selected', 'true');

    await user.click(screen.getByRole('tab', { name: /Expense Categories/ }));
    expect(screen.getByText('Groceries')).toBeInTheDocument();
    expect(screen.getByText('Transport')).toBeInTheDocument();
    expect(screen.queryByText('Salary')).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Expense Categories/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('creates income and expense categories with the selected type', async () => {
    const user = userEvent.setup();
    renderCategories();
    await screen.findByText('Salary');

    await user.click(screen.getByRole('button', { name: 'New Category' }));
    expect(await screen.findByRole('heading', { name: 'Create Category' })).toBeInTheDocument();
    expect(screen.getByLabelText('Category name')).toBeRequired();
    await user.type(screen.getByLabelText('Category name'), 'Consulting');
    await user.click(screen.getByRole('button', { name: 'Create Category' }));
    await waitFor(() => expect(apiMock.post).toHaveBeenCalledWith('/categories', {
      name: 'Consulting',
      type: 'income',
    }));
    expect(await screen.findByText('Income category created.')).toBeInTheDocument();
    expect(await screen.findByText('Consulting')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /Expense Categories/ }));
    await user.click(screen.getByRole('button', { name: 'New Category' }));
    await user.type(screen.getByLabelText('Category name'), 'Utilities');
    await user.click(screen.getByRole('button', { name: 'Create Category' }));
    await waitFor(() => expect(apiMock.post).toHaveBeenCalledWith('/categories', {
      name: 'Utilities',
      type: 'expense',
    }));
    expect(await screen.findByText('Expense category created.')).toBeInTheDocument();
    expect(await screen.findByText('Utilities')).toBeInTheDocument();
  });

  it('edits a category name and refreshes the list', async () => {
    const user = userEvent.setup();
    renderCategories();
    await screen.findByText('Salary');
    await user.click(getCategoryCard('Salary').getByRole('button', { name: 'Edit name' }));

    expect(await screen.findByRole('heading', { name: 'Edit Category' })).toBeInTheDocument();
    expect(screen.getByLabelText('Category name')).toHaveValue('Salary');
    await user.clear(screen.getByLabelText('Category name'));
    await user.type(screen.getByLabelText('Category name'), 'Employment Income');
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => expect(apiMock.put).toHaveBeenCalledWith('/categories/category-salary', {
      name: 'Employment Income',
    }));
    expect(await screen.findByText('Income category updated.')).toBeInTheDocument();
    expect(await screen.findByText('Employment Income')).toBeInTheDocument();
  });

  it('cancels category deletion and deletes an unused category after confirmation', async () => {
    const user = userEvent.setup();
    renderCategories();
    await screen.findByText('Salary');

    await user.click(getCategoryCard('Salary').getByRole('button', { name: 'Delete' }));
    let dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Delete “Salary”/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(apiMock.delete).not.toHaveBeenCalled();

    await user.click(getCategoryCard('Salary').getByRole('button', { name: 'Delete' }));
    dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete Category' }));

    await waitFor(() => expect(apiMock.delete).toHaveBeenCalledWith('/categories/category-salary'));
    expect(await screen.findByText('Income category deleted.')).toBeInTheDocument();
    expect(screen.queryByText('Salary')).not.toBeInTheDocument();
  });

  it('shows a duplicate-name error returned by the API without closing the form', async () => {
    const user = userEvent.setup();
    apiMock.post.mockRejectedValueOnce(Object.assign(new Error('duplicate'), { status: 409 }));
    renderCategories();
    await screen.findByText('Salary');
    await user.click(screen.getByRole('button', { name: 'New Category' }));
    await user.type(screen.getByLabelText('Category name'), 'Salary');
    await user.click(screen.getByRole('button', { name: 'Create Category' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('A category with this name already exists for this type');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(apiMock.get).toHaveBeenCalledTimes(1);
  });

  it('shows a referenced-category deletion conflict and keeps the category', async () => {
    const user = userEvent.setup();
    apiMock.delete.mockRejectedValueOnce(Object.assign(new Error('reference conflict'), { status: 409 }));
    renderCategories();
    await user.click(screen.getByRole('tab', { name: /Expense Categories/ }));
    await screen.findByText('Groceries');
    await user.click(getCategoryCard('Groceries').getByRole('button', { name: 'Delete' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete Category' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('This category is used by an existing transaction or budget, so it cannot be deleted');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Groceries')).toBeInTheDocument();
    expect(apiMock.get).toHaveBeenCalledTimes(1);
  });

  it('shows loading, empty, and retryable category API error states', async () => {
    const pending = deferred();
    apiMock.get.mockImplementationOnce(() => pending.promise);
    const { container, unmount } = renderCategories();
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0);
    await act(async () => pending.resolve({ categories: [] }));
    expect(await screen.findByText('No income categories yet')).toBeInTheDocument();
    unmount();

    apiMock.get.mockReset()
      .mockRejectedValueOnce(new Error('Categories failed to load'))
      .mockResolvedValue({ categories: categoriesState });
    const user = userEvent.setup();
    renderCategories();
    expect(await screen.findByRole('alert')).toHaveTextContent('Categories failed to load');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Salary')).toBeInTheDocument();
  });
});
