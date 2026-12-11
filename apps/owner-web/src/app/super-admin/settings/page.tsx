'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Save } from 'lucide-react';
import {
  DEFAULT_LANGUAGE_MODE,
  DEFAULT_PAGE_DURATION_SECONDS,
  LANGUAGE_MODES,
  LANGUAGE_MODE_LABELS,
  MAX_PAGE_DURATION_SECONDS,
  MIN_PAGE_DURATION_SECONDS,
  type LanguageMode,
} from '@smartprice/shared';
import { SuperAdminShell } from '@/components/super-admin-shell';
import { useAuth } from '@/components/auth-context';
import { ApiClientError, superAdminApi } from '@/lib/api';

export default function SuperAdminSettingsPage() {
  const { user } = useAuth();
  const [platformName, setPlatformName] = useState('DUROZEN SMARTPRICE');
  const [supportEmail, setSupportEmail] = useState('support@durozen.in');
  const [defaultLanguage, setDefaultLanguage] =
    useState<LanguageMode>(DEFAULT_LANGUAGE_MODE);
  const [defaultTimezone, setDefaultTimezone] = useState('Asia/Kolkata');
  const [defaultPageDuration, setDefaultPageDuration] = useState(
    DEFAULT_PAGE_DURATION_SECONDS,
  );
  const [defaultRowsPerPage, setDefaultRowsPerPage] = useState(10);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (user?.role !== 'SUPER_ADMIN') return;
    setLoading(true);
    superAdminApi
      .getSettings()
      .then((data) => {
        setPlatformName(data.platform_name);
        setSupportEmail(data.support_email);
        setDefaultLanguage(data.default_language);
        setDefaultTimezone(data.default_timezone);
        setDefaultPageDuration(data.default_page_duration_seconds);
        setDefaultRowsPerPage(data.default_rows_per_page);
      })
      .catch((err) => {
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to load platform settings.',
        );
      })
      .finally(() => setLoading(false));
  }, [user]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      await superAdminApi.updateSettings({
        platform_name: platformName.trim(),
        support_email: supportEmail.trim(),
        default_language: defaultLanguage,
        default_timezone: defaultTimezone.trim(),
        default_page_duration_seconds: Number(defaultPageDuration),
        default_rows_per_page: Number(defaultRowsPerPage),
      });
      setSavedMsg('Platform defaults saved.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SuperAdminShell
      title="Platform Settings"
      subtitle="Configure global SMARTPRICE defaults applied to newly onboarded stores."
    >
      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}
      {savedMsg && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{savedMsg}</span>
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium text-slate-700">
              Platform Name
            </label>
            <input
              type="text"
              required
              disabled={loading}
              value={platformName}
              onChange={(e) => setPlatformName(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Support Contact Email
            </label>
            <input
              type="email"
              required
              disabled={loading}
              value={supportEmail}
              onChange={(e) => setSupportEmail(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Default Store Display Language
            </label>
            <select
              disabled={loading}
              value={defaultLanguage}
              onChange={(e) => setDefaultLanguage(e.target.value as LanguageMode)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
            >
              {LANGUAGE_MODES.map((m) => (
                <option key={m} value={m}>
                  {LANGUAGE_MODE_LABELS[m]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Default Timezone
            </label>
            <input
              type="text"
              required
              disabled={loading}
              value={defaultTimezone}
              onChange={(e) => setDefaultTimezone(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Default Display Page Duration (seconds)
            </label>
            <input
              type="number"
              min={MIN_PAGE_DURATION_SECONDS}
              max={MAX_PAGE_DURATION_SECONDS}
              disabled={loading}
              value={defaultPageDuration}
              onChange={(e) => setDefaultPageDuration(Number(e.target.value))}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Default: {DEFAULT_PAGE_DURATION_SECONDS}s per page.
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">
              Default Rows Per Page
            </label>
            <input
              type="number"
              min={4}
              max={25}
              disabled={loading}
              value={defaultRowsPerPage}
              onChange={(e) => setDefaultRowsPerPage(Number(e.target.value))}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900"
            />
          </div>
        </div>

        <div className="mt-6 flex justify-end border-t border-slate-100 pt-5">
          <button
            type="submit"
            disabled={loading || saving}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? 'Saving...' : 'Save Platform Defaults'}</span>
          </button>
        </div>
      </form>
    </SuperAdminShell>
  );
}
