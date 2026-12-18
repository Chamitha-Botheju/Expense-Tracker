import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const authMock = vi.hoisted(() => ({
  snapshot: { data: null, isPending: false },
  listeners: new Set(),
  refetch: vi.fn(),
  signInEmail: vi.fn(),
  signUpEmail: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock('@/lib/auth-client', async () => {
  const React = await import('react');

  function useSession() {
    const [snapshot, setSnapshot] = React.useState(authMock.snapshot);

    React.useEffect(() => {
      authMock.listeners.add(setSnapshot);
      return () => authMock.listeners.delete(setSnapshot);
    }, []);

    return { ...snapshot, refetch: authMock.refetch };
  }

  return {
    authClient: {
      useSession,
      signIn: { email: authMock.signInEmail },
      signUp: { email: authMock.signUpEmail },
      signOut: authMock.signOut,
    },
  };
});

import { Route, Routes, MemoryRouter, useLocation } from 'react-router-dom';
import ProtectedRoute from '@/components/ProtectedRoute';
import PublicOnlyRoute from '@/components/PublicOnlyRoute';
import Header from '@/components/layout/Header';
import { AuthProvider } from '@/context/AuthContext';
import { useAuth } from '@/hooks/useAuth';
import Login from '@/pages/Login';
import Register from '@/pages/Register';

const testUser = {
  id: 'frontend-test-user',
  name: 'SpendWise Test User',
  email: 'frontend-test@example.test',
};

const activeSession = {
  user: testUser,
  session: { id: 'frontend-test-session', userId: testUser.id },
};

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: vi.fn().mockResolvedValue(JSON.stringify(body)),
  };
}

function setMockSession(data, isPending = false) {
  const snapshot = { data, isPending };
  authMock.snapshot = snapshot;
  act(() => {
    authMock.listeners.forEach((listener) => listener(snapshot));
  });
}

function AuthStatus() {
  const { isAuthenticated, isLoading, user } = useAuth();
  if (isLoading) return <output>Auth state loading</output>;
  return (
    <output>{isAuthenticated ? `Authenticated: ${user?.email}` : 'Unauthenticated'}</output>
  );
}

function LocationStatus() {
  const location = useLocation();
  const fromPath = location.state?.from?.pathname || '';
  return <output data-testid="route-location">{`${location.pathname}:${fromPath}`}</output>;
}

function ProtectedDashboard() {
  return (
    <>
      <Header onOpenMobileNav={() => {}} />
      <h1>Protected dashboard</h1>
      <AuthStatus />
      <LocationStatus />
    </>
  );
}

function AuthTestApp({ initialPath = '/login', initialState }) {
  return (
    <MemoryRouter initialEntries={[{ pathname: initialPath, state: initialState }]}>
      <AuthProvider>
        <Routes>
          <Route element={<PublicOnlyRoute />}>
            <Route
              path="/login"
              element={<><Login /><AuthStatus /><LocationStatus /></>}
            />
            <Route
              path="/register"
              element={<><Register /><AuthStatus /><LocationStatus /></>}
            />
          </Route>
          <Route element={<ProtectedRoute />}>
            <Route path="/dashboard" element={<ProtectedDashboard />} />
            <Route path="/budgets" element={<ProtectedDashboard />} />
          </Route>
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('authentication pages, context, and route guards', () => {
  let fetchMock;

  beforeEach(() => {
    authMock.snapshot = { data: null, isPending: false };
    authMock.listeners.clear();
    authMock.refetch.mockReset();
    authMock.signInEmail.mockReset();
    authMock.signUpEmail.mockReset();
    authMock.signOut.mockReset();

    fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ user: testUser, defaultSpace: { id: 'frontend-test-space' } })
    );
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    authMock.listeners.clear();
  });

  it('renders the login form and displays required-field validation', async () => {
    const user = userEvent.setup();
    render(<AuthTestApp />);

    expect(screen.getByText('Sign in to SpendWise')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    expect(authMock.signInEmail).not.toHaveBeenCalled();
  });

  it('shows a visible server error when login fails', async () => {
    const user = userEvent.setup();
    authMock.signInEmail.mockResolvedValue({
      error: { message: 'Invalid email or password. Please try again.' },
    });
    render(<AuthTestApp />);

    await user.type(screen.getByLabelText('Email'), 'person@example.test');
    await user.type(screen.getByLabelText('Password'), 'not-the-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
    expect(authMock.signInEmail).toHaveBeenCalledWith({
      email: 'person@example.test',
      password: 'not-the-password',
    });
  });

  it('logs in successfully, refreshes the real auth context, and navigates to the protected page', async () => {
    const user = userEvent.setup();
    authMock.signInEmail.mockImplementation(async () => {
      setMockSession(activeSession);
      return { error: null };
    });
    render(
      <AuthTestApp
        initialState={{ from: { pathname: '/dashboard' } }}
      />
    );

    await user.type(screen.getByLabelText('Email'), 'frontend-test@example.test');
    await user.type(screen.getByLabelText('Password'), 'correct-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('heading', { name: 'Protected dashboard' })).toBeInTheDocument();
    expect(screen.getByTestId('route-location')).toHaveTextContent('/dashboard:');
    expect(screen.getByText('Authenticated: frontend-test@example.test')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/me', expect.any(Object));
  });

  it('shows login loading state and prevents duplicate submissions', async () => {
    const user = userEvent.setup();
    let resolveSignIn;
    authMock.signInEmail.mockReturnValue(
      new Promise((resolve) => {
        resolveSignIn = resolve;
      })
    );
    render(<AuthTestApp />);

    await user.type(screen.getByLabelText('Email'), 'frontend-test@example.test');
    await user.type(screen.getByLabelText('Password'), 'correct-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    const pendingButton = await screen.findByRole('button', { name: 'Signing in...' });
    expect(pendingButton).toBeDisabled();
    await user.click(pendingButton);
    expect(authMock.signInEmail).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveSignIn({ error: { message: 'Sign in stopped for test' } });
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Sign in stopped for test');
  });

  it('renders registration fields and validates required values and matching passwords', async () => {
    const user = userEvent.setup();
    render(<AuthTestApp initialPath="/register" />);

    expect(screen.getByText('Create your SpendWise account')).toBeInTheDocument();
    expect(screen.getByLabelText('Full Name')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('Confirm Password')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('Name is required')).toBeInTheDocument();
    expect(screen.getByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Password must be at least 8 characters long')).toBeInTheDocument();
    expect(screen.getByText('Please confirm your password')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Full Name'), 'Test Person');
    await user.type(screen.getByLabelText('Email'), 'person@example.test');
    await user.type(screen.getByLabelText('Password'), 'long-enough-password');
    await user.type(screen.getByLabelText('Confirm Password'), 'different-password');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('Passwords do not match')).toBeInTheDocument();
    expect(authMock.signUpEmail).not.toHaveBeenCalled();
  });

  it('registers successfully, refreshes the auth context, and navigates to the dashboard', async () => {
    const user = userEvent.setup();
    authMock.signUpEmail.mockImplementation(async () => {
      setMockSession(activeSession);
      return { data: { session: activeSession.session }, error: null };
    });
    render(<AuthTestApp initialPath="/register" />);

    await user.type(screen.getByLabelText('Full Name'), testUser.name);
    await user.type(screen.getByLabelText('Email'), testUser.email);
    await user.type(screen.getByLabelText('Password'), 'register-password');
    await user.type(screen.getByLabelText('Confirm Password'), 'register-password');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('heading', { name: 'Protected dashboard' })).toBeInTheDocument();
    expect(screen.getByText('Authenticated: frontend-test@example.test')).toBeInTheDocument();
    expect(authMock.signUpEmail).toHaveBeenCalledWith({
      name: testUser.name,
      email: testUser.email,
      password: 'register-password',
    });
  });

  it('shows registration loading state and prevents duplicate submissions', async () => {
    const user = userEvent.setup();
    let resolveSignUp;
    authMock.signUpEmail.mockReturnValue(
      new Promise((resolve) => {
        resolveSignUp = resolve;
      })
    );
    render(<AuthTestApp initialPath="/register" />);

    await user.type(screen.getByLabelText('Full Name'), testUser.name);
    await user.type(screen.getByLabelText('Email'), testUser.email);
    await user.type(screen.getByLabelText('Password'), 'register-password');
    await user.type(screen.getByLabelText('Confirm Password'), 'register-password');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    const pendingButton = await screen.findByRole('button', { name: 'Creating account...' });
    expect(pendingButton).toBeDisabled();
    await user.click(pendingButton);
    expect(authMock.signUpEmail).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveSignUp({ error: { message: 'Registration stopped for test' } });
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Registration stopped for test');
  });

  it('shows session loading, then loads the authenticated context and protected route', async () => {
    authMock.snapshot = { data: null, isPending: true };
    render(<AuthTestApp initialPath="/budgets" />);

    expect(screen.getByText('Checking session...')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    setMockSession(activeSession);
    expect(await screen.findByRole('heading', { name: 'Protected dashboard' })).toBeInTheDocument();
    expect(screen.getByText('Authenticated: frontend-test@example.test')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/me', expect.any(Object));
  });

  it('redirects unauthenticated users to login and preserves the requested path', async () => {
    render(<AuthTestApp initialPath="/budgets" />);

    expect(await screen.findByText('Sign in to SpendWise')).toBeInTheDocument();
    expect(screen.getByTestId('route-location')).toHaveTextContent('/login:/budgets');
    expect(screen.getByText('Unauthenticated')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('redirects an authenticated visitor away from login to the protected dashboard', async () => {
    authMock.snapshot = { data: activeSession, isPending: false };
    render(<AuthTestApp initialPath="/login" />);

    expect(await screen.findByRole('heading', { name: 'Protected dashboard' })).toBeInTheDocument();
    expect(screen.getByText('Authenticated: frontend-test@example.test')).toBeInTheDocument();
  });

  it('logs out, clears the session state, and returns to login', async () => {
    const user = userEvent.setup();
    authMock.snapshot = { data: activeSession, isPending: false };
    authMock.signOut.mockImplementation(async () => {
      setMockSession(null);
      return {};
    });
    render(<AuthTestApp initialPath="/dashboard" />);

    expect(await screen.findByText('Authenticated: frontend-test@example.test')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /SpendWise Test User/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Sign out' }));

    expect(await screen.findByText('Sign in to SpendWise')).toBeInTheDocument();
    expect(screen.getByText('Unauthenticated')).toBeInTheDocument();
    expect(authMock.signOut).toHaveBeenCalledTimes(1);
  });
});
