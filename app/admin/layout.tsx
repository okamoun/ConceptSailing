'use client';

import { type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useAdminAuth } from './AdminAuthContext';
import AdminNav from './AdminNav';
import AdminSignInForm from './AdminSignInForm';
import { adminPageFor } from '../../lib/adminUsers';

const bg = 'min-h-screen bg-gradient-to-br from-blue-950 via-blue-900 to-slate-900';

function AdminShell({ children }: { children: ReactNode }) {
  const { status, allowedPages } = useAdminAuth();
  const pathname = usePathname() ?? '/admin';

  if (status === 'loading') {
    return (
      <div className={`flex items-center justify-center ${bg}`}>
        <p className="text-blue-200 text-sm">Checking access…</p>
      </div>
    );
  }

  if (status !== 'authed') {
    return (
      <div className={`flex items-center justify-center px-4 ${bg}`}>
        <div className="w-full max-w-sm bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-8 space-y-4">
          <h1 className="text-white font-bold text-xl text-center">Admin sign-in</h1>
          <AdminSignInForm autoFocus />
        </div>
      </div>
    );
  }

  // The database rules enforce access too; this just avoids showing a page
  // whose data the user isn't allowed to load.
  const page = adminPageFor(pathname);
  const allowed = page !== null && allowedPages.includes(page);

  return (
    <div className={bg}>
      <AdminNav />
      {/* pt-12 clears the fixed nav (h-12 = 48px) */}
      <div className="pt-12">
        {allowed ? children : (
          <div className="max-w-md mx-auto py-20 px-4 text-center">
            <h1 className="text-white font-bold text-xl mb-2">No access to this page</h1>
            <p className="text-blue-200 text-sm">Ask a super admin to give you access on the Users page.</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
