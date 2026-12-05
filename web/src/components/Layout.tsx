import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { LayoutDashboard, Mic2, ShieldCheck, Users, LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '@/lib/auth';

export function Layout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  const navItems = [
    { label: 'Overview', href: '/', icon: LayoutDashboard },
    { label: 'Audit Workspace', href: '/workspace', icon: Mic2 },
    { label: 'Compliance Rules', href: '/compliance', icon: ShieldCheck },
    ...(user?.role === 'ADMIN' ? [{ label: 'Admin & Logs', href: '/admin', icon: Users }] : []),
  ];

  const navContent = (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-slate-200 flex items-center justify-between">
        <img src="/logo.png" alt="VoiceGuard" className="h-10 object-contain" />
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={() => setMenuOpen(false)}
          className="md:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
        >
          <X size={20} />
        </button>
      </div>

      <nav aria-label="Primary Navigation" className="flex-1 p-3 space-y-1">
        {navItems.map(({ label, href, icon: Icon }) => {
          const active = href === '/' ? router.pathname === '/' : router.pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              onClick={() => setMenuOpen(false)}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-600 transition-colors ${
                active
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon size={18} aria-hidden="true" />
              {label}
            </Link>
          );
        })}
      </nav>

      {user && (
        <div className="p-4 border-t border-slate-200 space-y-3">
          <div>
            <p className="text-sm font-semibold text-slate-900 truncate">{user.name}</p>
            <p className="text-xs font-semibold text-blue-700">{user.role}</p>
          </div>
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <LogOut size={14} aria-hidden="true" />
            Sign Out
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen md:h-screen flex flex-col md:flex-row bg-slate-50 text-slate-900">
      {/* Mobile Header */}
      <header className="md:hidden flex items-center justify-between px-4 py-3 bg-white border-b border-slate-200">
        <img src="/logo.png" alt="VoiceGuard" className="h-8 object-contain" />
        <button
          type="button"
          aria-label="Open navigation menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(true)}
          className="p-2 rounded-lg text-slate-700 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
        >
          <Menu size={20} />
        </button>
      </header>

      {/* Mobile Drawer */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="w-64 bg-white h-full shadow-xl border-r border-slate-200">{navContent}</div>
          <button
            type="button"
            aria-label="Close navigation backdrop"
            className="flex-1 bg-slate-900/40"
            onClick={() => setMenuOpen(false)}
          />
        </div>
      )}

      {/* Desktop Sidebar */}
      <aside className="hidden md:flex w-60 border-r border-slate-200 bg-white flex-col shrink-0">
        {navContent}
      </aside>

      <main className="flex-1 overflow-y-auto">{children}</main>
    </div>
  );
}
