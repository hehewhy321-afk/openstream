import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppProvider, useApp } from './context/AppContext';
import { WatchTogetherProvider } from './context/WatchTogetherContext';
import { MobileAppShell } from './mobile/MobileAppShell';

function ToastOverlay() {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed right-4 left-4 bottom-[calc(5.8rem+var(--cs-inset-bottom,18px))] z-50 mx-auto flex max-w-sm flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`liquid-glass-pill pointer-events-auto flex items-center gap-2.5 rounded-2xl px-4 py-2.5 text-xs font-medium shadow-2xl ${
            t.tone === 'error'
              ? '!border-red-500/35 !bg-[#1B1216]/85 text-red-200'
              : t.tone === 'success'
              ? '!border-emerald-500/35 !bg-[#111A16]/85 text-emerald-200'
              : 'text-[var(--text-primary)]'
          }`}
        >
          {t.tone === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
          ) : t.tone === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <Info className="h-4 w-4 shrink-0 text-[var(--accent-brand)]" />
          )}
          <span className="flex-1">{t.message}</span>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            className="rounded p-0.5 opacity-60 active:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <WatchTogetherProvider>
          <MobileAppShell toastOverlay={<ToastOverlay />} />
        </WatchTogetherProvider>
      </AppProvider>
    </ErrorBoundary>
  );
}

export default App;
