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

import Spaces from '@/pages/Spaces';
import { AuthContext } from '@/context/auth-context';

const initialSpaces = [
  {
    id: 'space-general',
    name: 'General Finances',
    description: 'Default ledger',
    space_type: 'general',
    is_default: true,
    currency_code: 'LKR',
    status: 'active',
    balance: '125.00',
  },
  {
    id: 'space-trip',
    name: 'Trip Savings',
    description: 'Travel fund',
    space_type: 'savings',
    is_default: false,
    currency_code: 'LKR',
    status: 'active',
    balance: '500.00',
  },
  {
    id: 'space-archived',
    name: 'Old Project',
    description: 'Archived project space',
    space_type: 'project',
    is_default: false,
    currency_code: 'LKR',
    status: 'archived',
    balance: '0.00',
  },
];

let spacesState;
let refreshUser;

function deferred() {
  let resolve;
  const promise = new Promise((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function renderSpaces() {
  return render(
    <AuthContext.Provider
      value={{ refreshUser, defaultSpace: spacesState[0], isAuthenticated: true }}
    >
      <Spaces />
    </AuthContext.Provider>
  );
}

async function chooseOption(user, label, option) {
  await user.click(screen.getByRole('combobox', { name: label }));
  await user.click(await screen.findByRole('option', { name: option }));
}

function getSpaceCard(name) {
  const title = screen.getByText(name);
  const card = title.closest('[data-slot="card"]');
  if (!card) throw new Error(`Card for ${name} was not found`);
  return within(card);
}

describe('Financial Spaces page', () => {
  beforeEach(() => {
    spacesState = initialSpaces.map((space) => ({ ...space }));
    refreshUser = vi.fn().mockResolvedValue(null);

    apiMock.get.mockReset().mockImplementation((path) => {
      if (path === '/spaces') return Promise.resolve({ spaces: spacesState.map((space) => ({ ...space })) });
      if (path.startsWith('/budgets?')) {
        return Promise.resolve({ budgets: [], pagination: { page: 1, limit: 100, total: 0, totalPages: 0 } });
      }
      return Promise.resolve({});
    });
    apiMock.post.mockReset().mockImplementation(async (_path, payload) => {
      const space = {
        ...payload,
        id: 'space-created',
        is_default: false,
        currency_code: 'LKR',
        status: 'active',
        balance: '0.00',
      };
      spacesState = [...spacesState, space];
      return { space };
    });
    apiMock.put.mockReset().mockImplementation(async (path, payload) => {
      const id = path.split('/').at(-1);
      spacesState = spacesState.map((space) => space.id === id ? { ...space, ...payload } : space);
      return { space: spacesState.find((space) => space.id === id) };
    });
    apiMock.patch.mockReset().mockImplementation(async (path) => {
      const [, , id, action] = path.split('/');
      const status = action === 'archive' ? 'archived' : 'active';
      spacesState = spacesState.map((space) => space.id === id ? { ...space, status } : space);
      return { space: spacesState.find((space) => space.id === id) };
    });
    apiMock.delete.mockReset().mockResolvedValue({ status: 'ok' });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows active and archived spaces in separate tabs', async () => {
    const user = userEvent.setup();
    renderSpaces();

    expect(await screen.findByText('General Finances')).toBeInTheDocument();
    expect(screen.getByText('Trip Savings')).toBeInTheDocument();
    expect(screen.queryByText('Old Project')).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Active/ })).toHaveAttribute('aria-selected', 'true');

    await user.click(screen.getByRole('tab', { name: /Archived/ }));
    expect(screen.getByText('Old Project')).toBeInTheDocument();
    expect(screen.queryByText('Trip Savings')).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Archived/ })).toHaveAttribute('aria-selected', 'true');

    await user.click(screen.getByRole('tab', { name: /Active/ }));
    expect(screen.getByText('Trip Savings')).toBeInTheDocument();
  });

  it('creates a space and requires a name', async () => {
    const user = userEvent.setup();
    renderSpaces();
    await screen.findByText('Trip Savings');
    await user.click(screen.getByRole('button', { name: 'New Space' }));

    const nameInput = screen.getByLabelText('Name');
    expect(nameInput).toBeRequired();
    await user.click(screen.getByRole('button', { name: 'Create Space' }));
    expect(apiMock.post).not.toHaveBeenCalled();

    await user.type(nameInput, 'Emergency Fund');
    await chooseOption(user, 'Type', 'Business');
    await user.type(screen.getByLabelText('Description'), 'Reserve for emergencies');
    await user.click(screen.getByRole('button', { name: 'Create Space' }));

    await waitFor(() => expect(apiMock.post).toHaveBeenCalledWith('/spaces', {
      name: 'Emergency Fund',
      space_type: 'business',
      description: 'Reserve for emergencies',
    }));
    expect(await screen.findByText('Financial space created successfully.')).toBeInTheDocument();
    expect(await screen.findByText('Emergency Fund')).toBeInTheDocument();
  });

  it('edits an existing custom space', async () => {
    const user = userEvent.setup();
    renderSpaces();
    await screen.findByText('Trip Savings');
    await user.click(getSpaceCard('Trip Savings').getByRole('button', { name: 'Edit' }));

    expect(await screen.findByRole('heading', { name: 'Edit Financial Space' })).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('Trip Savings');
    await user.clear(screen.getByLabelText('Name'));
    await user.type(screen.getByLabelText('Name'), 'Summer Travel');
    await user.clear(screen.getByLabelText('Description'));
    await user.type(screen.getByLabelText('Description'), 'Updated travel fund');
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => expect(apiMock.put).toHaveBeenCalledWith('/spaces/space-trip', {
      name: 'Summer Travel',
      space_type: 'savings',
      description: 'Updated travel fund',
    }));
    expect(await screen.findByText('Financial space updated successfully.')).toBeInTheDocument();
    expect(await screen.findByText('Summer Travel')).toBeInTheDocument();
  });

  it('archives and restores a custom space after confirmation', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderSpaces();
    await screen.findByText('Trip Savings');

    await user.click(getSpaceCard('Trip Savings').getByRole('button', { name: 'Archive' }));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('Archive “Trip Savings”?'));
    await waitFor(() => expect(apiMock.patch).toHaveBeenCalledWith('/spaces/space-trip/archive'));
    await user.click(screen.getByRole('tab', { name: /Archived/ }));
    expect(await screen.findByText('Trip Savings')).toBeInTheDocument();

    await user.click(getSpaceCard('Trip Savings').getByRole('button', { name: 'Restore' }));
    expect(window.confirm).toHaveBeenLastCalledWith(expect.stringContaining('Restore “Trip Savings”?'));
    await waitFor(() => expect(apiMock.patch).toHaveBeenCalledWith('/spaces/space-trip/restore'));
    await waitFor(() => expect(screen.queryByText('Trip Savings')).not.toBeInTheDocument());
    expect(screen.getByText('Old Project')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /Active/ }));
    expect(await screen.findByText('Trip Savings')).toBeInTheDocument();
  });

  it('does not offer rename, archive, or delete actions for General Finances', async () => {
    const user = userEvent.setup();
    renderSpaces();
    await screen.findByText('General Finances');

    const generalCard = getSpaceCard('General Finances');
    expect(generalCard.getByText('Default')).toBeInTheDocument();
    expect(generalCard.getByText('The default space cannot be renamed or archived.')).toBeInTheDocument();
    await user.click(generalCard.getByRole('button', { name: 'Edit' }));
    const editDialog = await screen.findByRole('dialog');
    expect(within(editDialog).getByLabelText('Name')).toBeDisabled();
    expect(within(editDialog).getByLabelText('Description')).toBeEnabled();
    expect(within(editDialog).queryByRole('combobox')).not.toBeInTheDocument();
    expect(generalCard.queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument();
    expect(generalCard.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });

  it('opens View budgets for the selected space', async () => {
    const user = userEvent.setup();
    renderSpaces();
    await screen.findByText('Trip Savings');

    await user.click(getSpaceCard('Trip Savings').getByRole('button', { name: 'View budgets' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Trip Savings')).toBeInTheDocument();
    await waitFor(() => expect(apiMock.get).toHaveBeenCalledWith(
      expect.stringMatching(/^\/budgets\?space_id=space-trip&month=\d{4}-\d{2}&page=1&limit=100$/),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    ));
    expect(await within(dialog).findByText(/No budgets for/)).toBeInTheDocument();
  });

  it('shows loading, empty, and retryable API error states', async () => {
    const pending = deferred();
    apiMock.get.mockImplementationOnce(() => pending.promise);
    const { container, unmount } = renderSpaces();
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0);
    await act(async () => pending.resolve({ spaces: [] }));
    expect(await screen.findByText('No financial spaces found')).toBeInTheDocument();
    unmount();

    apiMock.get.mockReset()
      .mockRejectedValueOnce(new Error('Spaces failed to load'))
      .mockResolvedValue({ spaces: spacesState });
    const user = userEvent.setup();
    renderSpaces();
    expect(await screen.findByRole('alert')).toHaveTextContent('Spaces failed to load');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Trip Savings')).toBeInTheDocument();
  });
});
