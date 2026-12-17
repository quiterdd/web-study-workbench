import { BookOpen } from 'lucide-react';

/**
 * M0 minimal popup shell.
 * Full page-index and study status dashboard will be implemented in M3.
 */
export default function App() {
  return (
    <main className="w-72 bg-white p-4 text-slate-900">
      <header className="flex items-center gap-2">
        <BookOpen className="h-5 w-5 text-amber-500" aria-hidden="true" />
        <h1 className="text-sm font-semibold">Web Study Workbench</h1>
      </header>
      <p className="mt-2 text-xs text-slate-600">
        M0 scaffold initialized. Local-first study workbench ready for M1+.
      </p>
    </main>
  );
}
