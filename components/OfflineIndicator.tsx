import React, { useEffect, useState } from 'react';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import { getLastOfflineSyncLabel } from '../services/offlineStorageService';
import { WifiOffIcon } from './Icons';

interface UpdateEventDetail {
  updateSW?: (reloadPage?: boolean) => Promise<void>;
}

const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const [pendingUpdateFn, setPendingUpdateFn] = useState<
    ((reloadPage?: boolean) => Promise<void>) | null
  >(null);

  useEffect(() => {
    const handleNeedRefresh = (event: Event) => {
      const custom = event as CustomEvent<UpdateEventDetail>;
      if (custom.detail?.updateSW) {
        setPendingUpdateFn(() => custom.detail.updateSW!);
      }
    };
    window.addEventListener('pwa-need-refresh', handleNeedRefresh);
    return () => window.removeEventListener('pwa-need-refresh', handleNeedRefresh);
  }, []);

  const lastSync = getLastOfflineSyncLabel();

  return (
    <>
      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-5 z-50 flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-amber-600 text-white text-xs font-semibold shadow-lg border border-amber-400/30 animate-toast-in"
        >
          <WifiOffIcon className="w-4 h-4 shrink-0" />
          <span>
            Modalità Offline — Dati salvati in cache locale
            {lastSync ? ` (${lastSync})` : ''}
          </span>
        </div>
      )}

      {pendingUpdateFn && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-5 z-50 flex items-center gap-3 px-4 py-2.5 rounded-xl bg-slate-900 text-slate-100 text-xs font-medium shadow-xl border border-white/15 animate-toast-in"
        >
          <span>Nuova versione dell’app pronta</span>
          <button
            type="button"
            onClick={() => {
              void pendingUpdateFn(true);
            }}
            className="px-2.5 py-1 rounded-md bg-indigo-500 hover:bg-indigo-400 text-white font-semibold transition-colors"
          >
            Aggiorna
          </button>
          <button
            type="button"
            onClick={() => setPendingUpdateFn(null)}
            className="text-slate-400 hover:text-white"
          >
            Dopo
          </button>
        </div>
      )}
    </>
  );
};

export default OfflineIndicator;
