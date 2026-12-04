import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { LayoutDashboard, Mic2, ShieldCheck } from 'lucide-react';

const NAV_ITEMS = [
  { label: 'Overview', href: '/', icon: LayoutDashboard },
  { label: 'Audit Workspace', href: '/workspace', icon: Mic2 },
  { label: 'Compliance Rules', href: '/compliance', icon: ShieldCheck },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const router = useRouter();

  return (
    <div className="flex h-screen bg-slate-50 text-slate-900">
      <aside className="w-60 border-r border-slate-200 bg-white flex flex-col shrink-0">
        <div className="p-5 border-b border-slate-100 flex items-center justify-center">
          <img src="/logo.png" alt="VoiceGuard" className="h-12 object-contain" />
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map(({ label, href, icon: Icon }) => {
            const active = href === '/' ? router.pathname === '/' : router.pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon size={18} />
                {label}
              </Link>
            );
          })}
        </nav>
      </aside>

      <main className="flex-1 overflow-y-auto">{children}</main>
    </div>
  );
}
