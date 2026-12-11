'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function LegacyOwnersRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/super-admin/stores');
  }, [router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50">
      <div className="rounded-xl border border-slate-200 bg-white px-6 py-4 text-sm text-slate-600 shadow-xs">
        Redirecting to Store Management...
      </div>
    </div>
  );
}
