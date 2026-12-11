import type { Metadata, Viewport } from 'next';
import { Noto_Sans, Noto_Sans_Tamil } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '@/components/auth-context';
import { PwaRegister } from '@/components/pwa-register';
import { ToastProvider } from '@/components/ui/toast-provider';

const notoSans = Noto_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-noto-sans',
});

const notoSansTamil = Noto_Sans_Tamil({
  subsets: ['tamil'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-noto-tamil',
});

export const metadata: Metadata = {
  title: 'DUROZEN SMARTPRICE | Owner Portal',
  description: 'Digital Price Display System for Departmental Stores',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'SMARTPRICE',
  },
};

export const viewport: Viewport = {
  themeColor: '#0F5132',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${notoSans.variable} ${notoSansTamil.variable}`}>
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <PwaRegister />
        <ToastProvider>
          <AuthProvider>{children}</AuthProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
