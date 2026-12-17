import { useRef } from 'react';
import { Wallet, X } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@/components/ui/dialog';
import { NAV_ITEMS } from '@/lib/navigation';
import { cn } from '@/lib/utils';

function SidebarContent({ onNavigate }) {
  return (
    <div className="flex h-full flex-col bg-slate-900 text-slate-100">
      <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-800 text-white ring-1 ring-slate-700">
            <Wallet className="h-4 w-4" />
          </div>
          <div>
            <span className="text-base font-semibold tracking-tight text-white">
              SpendWise
            </span>
          </div>
        </div>

        {onNavigate ? (
          <button
            type="button"
            onClick={onNavigate}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        ) : null}
      </div>

      <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-slate-800 text-white shadow-xs'
                    : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-slate-800 px-5 py-3 text-xs text-slate-400">
        Personal Finance Ledger
      </div>
    </div>
  );
}

export default function Sidebar({ isOpen, onClose }) {
  const returnFocusRef = useRef(null);

  function handleOpenAutoFocus() {
    returnFocusRef.current = document.activeElement;
  }

  function handleCloseAutoFocus(event) {
    event.preventDefault();
    const opener = returnFocusRef.current;
    if (opener instanceof HTMLElement && opener.isConnected) {
      opener.focus();
    }
  }

  return (
    <>
      {/* Desktop sticky sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-800 bg-slate-900 lg:sticky lg:top-0 lg:block lg:h-screen">
        <SidebarContent />
      </aside>

      {/* Mobile slide-over sidebar */}
      <Dialog
        open={isOpen}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <DialogContent
          showCloseButton={false}
          onOpenAutoFocus={handleOpenAutoFocus}
          onCloseAutoFocus={handleCloseAutoFocus}
          className="!fixed !inset-y-0 !left-0 !top-0 !h-full !w-64 !max-w-[80vw] !translate-x-0 !translate-y-0 !rounded-none !border-0 !bg-slate-900 !p-0 !shadow-xl sm:!max-w-[80vw]"
        >
          <DialogTitle className="sr-only">SpendWise navigation</DialogTitle>
          <aside className="h-full w-full">
            <SidebarContent onNavigate={onClose} />
          </aside>
        </DialogContent>
      </Dialog>
    </>
  );
}
