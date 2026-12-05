import React, { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { CloseIcon, DownloadIcon, SmartphoneIcon } from './Icons';

interface PWAInstallButtonProps {
  onInstalled?: () => void;
  compact?: boolean;
}

const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  onInstalled,
  compact = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  // Suppress button when already running as an installed standalone PWA
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted && onInstalled) {
        onInstalled();
      }
      return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Installa B&B Manager Pro come app sul dispositivo"
        className={`inline-flex items-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 btn-tactile focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
          isInstallable
            ? 'px-3 py-2 border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
            : 'px-2.5 py-2 border-slate-200/80 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900'
        }`}
      >
        {isInstallable ? (
          <DownloadIcon className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <SmartphoneIcon className="w-3.5 h-3.5 shrink-0" />
        )}
        <span className={compact ? 'hidden sm:inline' : ''}>
          {isIOS ? 'Installa su iOS' : 'Installa App'}
        </span>
      </button>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden animate-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                  <SmartphoneIcon className="w-4 h-4" />
                </span>
                <div>
                  <h3
                    id="pwa-install-guide-title"
                    className="font-display text-base font-bold text-slate-900"
                  >
                    Installa B&amp;B Manager Pro
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Accesso rapido offline-first come app nativa
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Chiudi finestra installazione"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-600 leading-relaxed">
              {isIOS ? (
                <div className="space-y-2.5">
                  <p className="font-semibold text-slate-900">
                    Su iPhone e iPad (Safari):
                  </p>
                  <ol className="list-decimal list-inside space-y-1.5">
                    <li>
                      Tocca il pulsante <strong>Condividi</strong> nella barra di Safari.
                    </li>
                    <li>
                      Scorri verso il basso e scegli{' '}
                      <strong>Aggiungi alla schermata Home</strong>.
                    </li>
                    <li>
                      Conferma con <strong>Aggiungi</strong> per avviarla a schermo intero anche offline.
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <p className="font-semibold text-slate-900">
                    Su Chrome, Edge o Android:
                  </p>
                  <ol className="list-decimal list-inside space-y-1.5">
                    <li>
                      Apri l’app nella scheda principale del browser (fuori dall’anteprima incorporata).
                    </li>
                    <li>
                      Clicca sull’icona <strong>Installa</strong> nella barra degli indirizzi oppure scegli{' '}
                      <strong>Installa app</strong> dal menu del browser.
                    </li>
                    <li>
                      Camere, prenotazioni, ospiti e task vengono salvati automaticamente anche in modalità offline.
                    </li>
                  </ol>
                </div>
              )}

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px] text-slate-500">
                I dati operativi modificati senza connessione rimangono salvati in locale sul dispositivo e disponibili al riavvio.
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors btn-tactile"
                >
                  Ho capito
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default PWAInstallButton;
