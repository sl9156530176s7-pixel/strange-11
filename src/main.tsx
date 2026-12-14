import React from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  error: Error | null;
}

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-[100dvh] bg-[#05070B] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-slate-800 bg-[#0B111E] p-6 space-y-4 text-center shadow-2xl">
            <h1 className="font-display text-xl font-bold text-white">STRANGE 11</h1>
            <p className="text-sm text-slate-300">
              A startup error occurred while loading the interface.
            </p>
            <p className="text-xs font-mono text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-lg p-3 break-words">
              {this.state.error.message || 'Unexpected application error'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 cursor-pointer"
            >
              Reload STRANGE 11
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

try {
  registerSW({ immediate: true });
} catch {
  // Service worker registration skipped if unsupported
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RootErrorBoundary>
      <App />
    </RootErrorBoundary>
  </React.StrictMode>
);
