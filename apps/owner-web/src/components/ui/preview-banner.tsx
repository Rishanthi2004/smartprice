import { Info } from 'lucide-react';

export function PreviewBanner({ moduleName }: { moduleName: string }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-sm text-amber-900">
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
      <div>
        <span className="font-semibold">UI Preview Data:</span> {moduleName} currently displays
        sample bilingual data for UI layout verification. Live PostgreSQL CRUD integration is
        scheduled in the next development phase.
      </div>
    </div>
  );
}
