import React, { useState } from 'react';
import { Download, MonitorSmartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall.ts';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        title="Install STRANGE 11 as an app on this device"
        className={`inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
          isInstallable
            ? 'border-sky-500/40 bg-sky-600 text-white hover:bg-sky-500'
            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1322] text-slate-700 dark:text-slate-200 hover:border-sky-500/50'
        } ${compact ? 'px-3 py-1.5' : 'px-4 py-2'}`}
      >
        <Download className="w-3.5 h-3.5" />
        <span>{isInstallable ? 'Install App' : isIOS ? 'Add to Home' : 'Install App'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Install STRANGE 11 App"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-sky-500/10 text-sky-400">
                  <MonitorSmartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    Install STRANGE 11
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Progressive Web App installation guide
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm text-slate-600 dark:text-slate-300">
              {isIOS ? (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070B14] p-4 space-y-2">
                  <p className="font-medium text-slate-900 dark:text-white">iPhone & iPad (Safari):</p>
                  <p>1. Tap the <strong>Share</strong> icon in Safari's toolbar.</p>
                  <p>2. Scroll down and select <strong>Add to Home Screen</strong>.</p>
                  <p>3. Tap <strong>Add</strong> to launch STRANGE 11 full-screen.</p>
                </div>
              ) : (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070B14] p-4 space-y-2">
                  <p className="font-medium text-slate-900 dark:text-white">Android, Windows & macOS:</p>
                  <p>1. Open this site in Chrome, Edge, or Brave over HTTPS.</p>
                  <p>2. Click the install icon in the browser address bar or choose <strong>Install STRANGE 11</strong> from the browser menu.</p>
                </div>
              )}
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Installing downloads all STRANGE 11 app files onto your device for Android, iPhone, Windows, macOS, and Linux. In standalone mode, your chats, notebooks, files, and memories stay strictly private on your own device and can be exported anytime as a .ZIP archive in Settings.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-lg bg-sky-600 py-2 text-sm font-medium text-white hover:bg-sky-500 transition-colors"
            >
              Got it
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
    <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-950/95 px-3.5 py-2 text-xs font-medium text-amber-100 shadow-xl">
      <WifiOff className="w-3.5 h-3.5 text-amber-400" />
      <span>Offline Mode · App shell active (cloud AI requires internet)</span>
    </div>
  );
};
