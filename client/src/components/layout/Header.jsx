import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Loader2, LogOut, Menu } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { authClient } from '@/lib/auth-client';
import { NAV_ITEMS } from '@/lib/navigation';

function getInitials(name, email) {
  const source = (name || email || 'U').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export default function Header({ onOpenMobileNav, onLogoutError }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, clearAuthState } = useAuth();

  const [menuOpen, setMenuOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const menuRef = useRef(null);

  const currentNav = NAV_ITEMS.find((item) =>
    location.pathname.startsWith(item.to)
  );
  const pageTitle = currentNav?.label || 'Dashboard';
  const initials = getInitials(user?.name, user?.email);

  useEffect(() => {
    if (!menuOpen) {
      return;
    }

    function handleClickOutside(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    }

    function handleEscape(event) {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [menuOpen]);

  async function handleLogout() {
    if (isLoggingOut) {
      return;
    }

    onLogoutError?.('');
    setIsLoggingOut(true);

    try {
      const result = await authClient.signOut();
      if (result?.error) {
        onLogoutError?.(
          result.error.message || 'Unable to sign out. Please try again.'
        );
        setIsLoggingOut(false);
        return;
      }

      setMenuOpen(false);
      clearAuthState();
      setIsLoggingOut(false);
      navigate('/login', { replace: true });
    } catch (error) {
      onLogoutError?.(
        error?.message || 'Unable to sign out. Please try again.'
      );
      setIsLoggingOut(false);
    }
  }

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileNav}
          className="rounded-md p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 lg:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>
        <h1 className="text-lg font-semibold tracking-tight text-slate-900 sm:text-xl">
          {pageTitle}
        </h1>
      </div>

      <div className="relative" ref={menuRef}>
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
          aria-expanded={menuOpen}
          aria-haspopup="menu"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
            {initials}
          </span>
          <span className="hidden max-w-36 truncate sm:inline">
            {user?.name || user?.email || 'Account'}
          </span>
          <ChevronDown className="h-4 w-4 text-slate-400" />
        </button>

        {menuOpen ? (
          <div
            role="menu"
            className="absolute right-0 mt-2 w-56 rounded-lg border border-slate-200 bg-white py-1.5 shadow-lg"
          >
            <div className="border-b border-slate-100 px-3.5 py-2">
              <p className="truncate text-sm font-medium text-slate-900">
                {user?.name || 'User'}
              </p>
              <p className="truncate text-xs text-slate-500">{user?.email}</p>
            </div>

            <button
              type="button"
              role="menuitem"
              onClick={handleLogout}
              disabled={isLoggingOut}
              className="mt-1 flex w-full items-center gap-2 px-3.5 py-2 text-left text-sm text-red-600 hover:bg-red-50 disabled:opacity-60"
            >
              {isLoggingOut ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Signing out...</span>
                </>
              ) : (
                <>
                  <LogOut className="h-4 w-4" />
                  <span>Sign out</span>
                </>
              )}
            </button>
          </div>
        ) : null}
      </div>
    </header>
  );
}
