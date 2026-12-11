'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/auth-context';
import { getHomeRouteForRole } from '@/lib/api';

export default function HomePage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading) {
      if (!user) {
        router.replace('/login');
      } else if (user.password_reset_required) {
        router.replace('/change-password');
      } else {
        router.replace(getHomeRouteForRole(user.role));
      }
    }
  }, [loading, user, router]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-6">
      <div className="rounded-2xl border border-slate-200 bg-white px-8 py-6 text-center shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
          DUROZEN SMARTPRICE
        </p>
        <p className="mt-2 text-sm text-slate-600">Loading workspace...</p>
      </div>
    </main>
  );
}
