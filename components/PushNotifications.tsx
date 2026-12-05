import React, { useMemo, useState } from 'react';
import {
  AppNotification,
  NotificationCategory,
  PushNotificationSettings,
} from '../types';
import { BellIcon, CheckIcon } from './Icons';

interface PushNotificationsProps {
  notifications: AppNotification[];
  settings: PushNotificationSettings;
  browserPermission: NotificationPermission | 'unsupported';
  onRequestBrowserPermission: () => Promise<void>;
  onUpdateSettings: (updated: PushNotificationSettings) => void;
  onSendTestPush: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onClearRead: () => void;
  onNavigateTab: (tab: string) => void;
}

const CATEGORY_META: Record<
  NotificationCategory,
  { label: string; dotColor: string; textColor: string }
> = {
  booking: { label: 'Prenotazione', dotColor: 'bg-indigo-600', textColor: 'text-indigo-700' },
  checkin: { label: 'Check-in', dotColor: 'bg-emerald-600', textColor: 'text-emerald-700' },
  maintenance: { label: 'Manutenzione', dotColor: 'bg-rose-600', textColor: 'text-rose-700' },
  security: { label: 'Serrature & Accessi', dotColor: 'bg-amber-600', textColor: 'text-amber-700' },
};

const PushNotifications: React.FC<PushNotificationsProps> = ({
  notifications,
  settings,
  browserPermission,
  onRequestBrowserPermission,
  onUpdateSettings,
  onSendTestPush,
  onMarkRead,
  onMarkAllRead,
  onClearRead,
  onNavigateTab,
}) => {
  const [filterMode, setFilterMode] = useState<'all' | 'unread'>('all');

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const visibleNotifications = useMemo(() => {
    if (filterMode === 'unread') {
      return notifications.filter((n) => !n.read);
    }
    return notifications;
  }, [notifications, filterMode]);

  const permissionStatusLabel =
    browserPermission === 'granted'
      ? 'Autorizzate dal browser'
      : browserPermission === 'denied'
        ? 'Bloccate dal browser'
        : browserPermission === 'unsupported'
          ? 'Solo notifiche in-app (ambiente sandbox)'
          : 'In attesa di autorizzazione';

  const permissionColor =
    browserPermission === 'granted'
      ? 'text-emerald-700'
      : browserPermission === 'denied'
        ? 'text-rose-700'
        : 'text-amber-700';

  return (
    <div className="space-y-6 animate-view-enter">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Notifiche Push e Avvisi
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Avvisi in tempo reale per prenotazioni, arrivi, serrature smart e manutenzioni urgenti
          </p>
        </div>

        <button
          type="button"
          onClick={onSendTestPush}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0"
        >
          <BellIcon className="w-3.5 h-3.5" />
          Invia Notifica di Test
        </button>
      </header>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Browser Push & Triggers Settings */}
        <section className="xl:col-span-5 bg-white p-6 rounded-xl border border-slate-200 space-y-5">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Canale Push Browser e Regole
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Abilita le notifiche desktop e scegli gli eventi automatici
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/90 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-slate-700">
                Stato permessi browser
              </span>
              <span className={`text-xs font-semibold ${permissionColor}`}>
                {permissionStatusLabel}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {browserPermission !== 'granted' &&
                browserPermission !== 'unsupported' && (
                  <button
                    type="button"
                    onClick={onRequestBrowserPermission}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
                  >
                    Attiva Push Browser
                  </button>
                )}

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer ml-auto">
                <input
                  type="checkbox"
                  checked={settings.browserEnabled}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      browserEnabled: e.target.checked,
                    })
                  }
                  className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Notifiche attive</span>
              </label>
            </div>
          </div>

          <div className="space-y-3.5 pt-2 border-t border-slate-100">
            {[
              {
                key: 'onNewBooking' as const,
                title: 'Nuove prenotazioni e modifiche',
                desc: 'Avvisa alla creazione o conferma di un soggiorno',
              },
              {
                key: 'onCheckInEvent' as const,
                title: 'Aggiornamenti Check-in & Documenti',
                desc: 'Notifica quando un ospite completa la verifica o cambia stato',
              },
              {
                key: 'onUrgentMaintenance' as const,
                title: 'Segnalazioni manutenzione urgenti',
                desc: 'Avviso prioritario per guasti ad alta o urgente criticità',
              },
              {
                key: 'onLowLockBattery' as const,
                title: 'Allerta batteria serrature smart',
                desc: 'Avvisa quando la carica scende sotto la soglia del 40%',
              },
              {
                key: 'onQrGenerated' as const,
                title: 'Log generazione QR Check-in',
                desc: 'Registra nella cronologia ogni pass QR generato',
              },
            ].map((rule) => (
              <label
                key={rule.key}
                className="flex items-start justify-between gap-3 text-xs cursor-pointer"
              >
                <div>
                  <div className="font-semibold text-slate-800">{rule.title}</div>
                  <div className="text-slate-500">{rule.desc}</div>
                </div>
                <input
                  type="checkbox"
                  checked={settings[rule.key]}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      [rule.key]: e.target.checked,
                    })
                  }
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
              </label>
            ))}
          </div>
        </section>

        {/* Notifications Feed */}
        <section className="xl:col-span-7 bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h3 className="font-display text-base font-bold text-slate-900">
                Cronologia Avvisi
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {unreadCount} non lette
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Filtra notifiche"
                className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200/80"
              >
                <button
                  type="button"
                  onClick={() => setFilterMode('all')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    filterMode === 'all'
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tutte
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('unread')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    filterMode === 'unread'
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Non lette
                </button>
              </div>

              <button
                type="button"
                disabled={unreadCount === 0}
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors disabled:opacity-45"
              >
                <CheckIcon className="w-3.5 h-3.5" />
                Segna tutte lette
              </button>

              <button
                type="button"
                onClick={onClearRead}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
              >
                Pulisci lette
              </button>
            </div>
          </div>

          {visibleNotifications.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-sm font-medium text-slate-900">
                Nessuna notifica da mostrare
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Tutte le attività della struttura sono aggiornate.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {visibleNotifications.map((item) => {
                const cat = CATEGORY_META[item.category];
                return (
                  <div
                    key={item.id}
                    className={`px-6 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 transition-colors ${
                      item.read ? 'bg-white' : 'bg-indigo-50/35'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`inline-flex items-center gap-1.5 font-semibold ${cat.textColor}`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${cat.dotColor}`}
                            aria-hidden="true"
                          />
                          {cat.label}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="font-mono tabular-nums text-slate-500">
                          {item.timestamp}
                        </span>
                        {!item.read && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">
                              ·
                            </span>
                            <span className="font-semibold text-indigo-700">
                              Nuova
                            </span>
                          </>
                        )}
                      </div>

                      <h4 className="text-sm font-semibold text-slate-900">
                        {item.title}
                      </h4>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {item.message}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.targetTab && (
                        <button
                          type="button"
                          onClick={() => {
                            onMarkRead(item.id);
                            onNavigateTab(item.targetTab!);
                          }}
                          className="px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors whitespace-nowrap"
                        >
                          Apri modulo
                        </button>
                      )}
                      {!item.read && (
                        <button
                          type="button"
                          onClick={() => onMarkRead(item.id)}
                          className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
                        >
                          Segna letta
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default PushNotifications;
