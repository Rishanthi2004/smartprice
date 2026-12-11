'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';

export type ToastTone = 'success' | 'error';

interface ToastEntry {
  id: string;
  tone: ToastTone;
  message: string;
}

interface ToastContextValue {
  success: (message: string) => void;
  error: (message: string) => void;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());

  const dismiss = useCallback((id: string) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const push = useCallback(
    (tone: ToastTone, rawMessage: string) => {
      const message = rawMessage.trim();
      if (!message) return;

      const duration = tone === 'error' ? 5500 : 3800;

      setToasts((prev) => {
        const duplicate = prev.find(
          (item) => item.tone === tone && item.message === message,
        );
        if (duplicate) {
          const oldTimer = timersRef.current.get(duplicate.id);
          if (oldTimer !== undefined) {
            window.clearTimeout(oldTimer);
          }
          const nextTimer = window.setTimeout(() => dismiss(duplicate.id), duration);
          timersRef.current.set(duplicate.id, nextTimer);
          return prev;
        }

        const id =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `toast-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

        const timer = window.setTimeout(() => dismiss(id), duration);
        timersRef.current.set(id, timer);

        return [...prev.slice(-3), { id, tone, message }];
      });
    },
    [dismiss],
  );

  useEffect(() => {
    const activeTimers = timersRef.current;
    return () => {
      activeTimers.forEach((timer) => window.clearTimeout(timer));
      activeTimers.clear();
    };
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({
      success: (message: string) => push('success', message),
      error: (message: string) => push('error', message),
      dismiss,
    }),
    [push, dismiss],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}

      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed top-4 right-4 z-[80] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2.5"
      >
        {toasts.map((item) => {
          const isSuccess = item.tone === 'success';
          return (
            <div
              key={item.id}
              role={isSuccess ? 'status' : 'alert'}
              className={`pointer-events-auto flex items-start gap-3 rounded-xl border bg-white px-4 py-3 text-sm shadow-lg transition-all ${
                isSuccess
                  ? 'border-emerald-200 text-emerald-950'
                  : 'border-rose-200 text-rose-950'
              }`}
            >
              {isSuccess ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              )}
              <span className="min-w-0 flex-1 font-medium leading-snug">
                {item.message}
              </span>
              <button
                type="button"
                aria-label="Close notification"
                onClick={() => dismiss(item.id)}
                className="rounded-md p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}
