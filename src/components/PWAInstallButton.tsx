import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        title="Install STRANGE 11 app on your device"
        className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/45 bg-cyan-500/15 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-cyan-600 dark:text-cyan-300 hover:bg-cyan-500/25 transition-colors whitespace-nowrap"
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>Install App</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setGuideOpen(true)}
        title={isIOS ? 'Install STRANGE 11 on iPhone / iPad' : 'Download / Install STRANGE 11 App'}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-cyan-500/50 hover:text-cyan-400 transition-colors whitespace-nowrap"
      >
        <Smartphone className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>
          {isIOS ? 'Install on iOS' : 'Get App'}
        </span>
      </button>

      {guideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 px-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-label="Install STRANGE 11 App"
        >
          <div className="relative w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080D18] p-5 shadow-2xl space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Download className="h-4 w-4 text-cyan-400" />
                <span>
                  {isIOS ? 'Install on iPhone / iPad' : 'Install STRANGE 11 on Device'}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Close install guide"
                className="rounded-lg p-1 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2 text-slate-600 dark:text-slate-300 list-decimal pl-4">
                <li>
                  Open this link in <strong>Safari</strong> (if opened inside another app, tap
                  Open in Safari first).
                </li>
                <li>
                  Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong>, then tap{' '}
                  <strong>Add</strong>.
                </li>
              </ol>
            ) : (
              <ol className="space-y-2 text-slate-600 dark:text-slate-300 list-decimal pl-4">
                <li>
                  Open this link directly in <strong>Chrome</strong> or <strong>Edge</strong> on
                  Android or Desktop (not inside an in-app browser).
                </li>
                <li>
                  Tap the browser menu (<strong>⋮</strong>) and choose{' '}
                  <strong>Install App</strong> or <strong>Add to Home screen</strong>.
                </li>
                <li>
                  STRANGE 11 installs as a standalone app icon right from this URL.
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="w-full rounded-xl bg-blue-600 py-2.5 text-xs font-medium text-white hover:bg-blue-500 transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-amber-400/50 bg-amber-500/95 px-3 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur-md">
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>Offline Mode — Cached interface active</span>
    </div>
  );
};
