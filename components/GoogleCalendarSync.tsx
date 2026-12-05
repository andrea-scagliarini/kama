import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  createBookingCalendarEvent,
  deleteCalendarEvent,
  getGoogleCalendarAccessToken,
  googleCalendarLogout,
  googleCalendarSignIn,
  initGoogleCalendarAuth,
  listCalendarEvents,
  listUserCalendars,
  updateBookingCalendarEvent,
} from '../services/googleCalendarService';
import {
  Booking,
  GoogleCalendarEventItem,
  GoogleCalendarSummary,
  Guest,
  Room,
} from '../types';
import {
  CalendarIcon,
  CheckIcon,
  CloseIcon,
  PlusIcon,
  TrashIcon,
} from './Icons';

interface GoogleCalendarSyncProps {
  bookings: Booking[];
  guests: Guest[];
  rooms: Room[];
  propertyAddress: string;
  onNotify?: (message: string) => void;
}

type PendingMutation =
  | {
      type: 'sync-single';
      booking: Booking;
      existingEventId?: string;
      label: string;
    }
  | {
      type: 'sync-bulk';
      bookingsToSync: { booking: Booking; existingEventId?: string }[];
    }
  | {
      type: 'delete-event';
      event: GoogleCalendarEventItem;
    };

const GoogleCalendarSync: React.FC<GoogleCalendarSyncProps> = ({
  bookings,
  guests,
  rooms,
  propertyAddress,
  onNotify,
}) => {
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(() =>
    getGoogleCalendarAccessToken()
  );
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [calendars, setCalendars] = useState<GoogleCalendarSummary[]>([]);
  const [selectedCalendarId, setSelectedCalendarId] = useState<string>('primary');
  const [events, setEvents] = useState<GoogleCalendarEventItem[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [eventFilter, setEventFilter] = useState<'all' | 'beb' | 'external'>('all');
  const [pendingMutation, setPendingMutation] = useState<PendingMutation | null>(
    null
  );

  const guestMap = useMemo(() => new Map(guests.map((g) => [g.id, g])), [guests]);
  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);

  const loadCalendarData = useCallback(
    async (token: string, calendarIdOverride?: string) => {
      setLoadingEvents(true);
      setErrorMessage(null);
      try {
        const list = await listUserCalendars(token);
        setCalendars(list);
        const targetId =
          calendarIdOverride ||
          list.find((c) => c.primary)?.id ||
          list[0]?.id ||
          'primary';
        setSelectedCalendarId(targetId);

        // Fetch window covering Nov 2026 - Feb 2027 around current bookings
        const timeMin = new Date('2026-11-01T00:00:00Z').toISOString();
        const timeMax = new Date('2027-02-28T23:59:59Z').toISOString();
        const loadedEvents = await listCalendarEvents(
          token,
          targetId,
          timeMin,
          timeMax
        );
        setEvents(loadedEvents);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Errore nel caricamento di Google Calendar.';
        setErrorMessage(msg);
        if (msg.toLowerCase().includes('credential') || msg.toLowerCase().includes('401')) {
          setNeedsAuth(true);
        }
      } finally {
        setLoadingEvents(false);
      }
    },
    []
  );

  useEffect(() => {
    const unsubscribe = initGoogleCalendarAuth(
      (authedUser, token) => {
        setUser(authedUser);
        setAccessToken(token);
        setNeedsAuth(false);
        loadCalendarData(token);
      },
      () => {
        setNeedsAuth(true);
        setAccessToken(null);
      }
    );
    return () => unsubscribe();
  }, [loadCalendarData]);

  const handleSignIn = async () => {
    setIsLoggingIn(true);
    setErrorMessage(null);
    try {
      const res = await googleCalendarSignIn();
      setUser(res.user);
      setAccessToken(res.accessToken);
      setNeedsAuth(false);
      onNotify?.('Account Google Calendar collegato');
      await loadCalendarData(res.accessToken);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Accesso Google Calendar non completato.';
      setErrorMessage(msg);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await googleCalendarLogout();
    setUser(null);
    setAccessToken(null);
    setCalendars([]);
    setEvents([]);
    setNeedsAuth(true);
    onNotify?.('Disconnesso da Google Calendar');
  };

  const handleSelectCalendar = async (newId: string) => {
    setSelectedCalendarId(newId);
    if (accessToken) {
      await loadCalendarData(accessToken, newId);
    }
  };

  const linkedEventByBookingId = useMemo(() => {
    const map = new Map<string, GoogleCalendarEventItem>();
    events.forEach((ev) => {
      if (ev.linkedBookingId) {
        map.set(ev.linkedBookingId, ev);
      }
    });
    return map;
  }, [events]);

  const activeBookings = useMemo(
    () => bookings.filter((b) => b.status !== 'cancelled'),
    [bookings]
  );

  const syncedBookingsCount = useMemo(
    () =>
      activeBookings.filter((b) => linkedEventByBookingId.has(b.id)).length,
    [activeBookings, linkedEventByBookingId]
  );

  const filteredEvents = useMemo(() => {
    if (eventFilter === 'beb') {
      return events.filter((e) => Boolean(e.linkedBookingId));
    }
    if (eventFilter === 'external') {
      return events.filter((e) => !e.linkedBookingId);
    }
    return events;
  }, [events, eventFilter]);

  const selectedCalendarName =
    calendars.find((c) => c.id === selectedCalendarId)?.summary ??
    'Calendario principale';

  const handleConfirmMutation = async () => {
    if (!pendingMutation || !accessToken) return;
    setSyncBusy(true);
    setErrorMessage(null);
    try {
      if (pendingMutation.type === 'sync-single') {
        const { booking, existingEventId } = pendingMutation;
        const guest = guestMap.get(booking.guestId);
        const room = roomMap.get(booking.roomId);
        if (existingEventId) {
          await updateBookingCalendarEvent(
            accessToken,
            selectedCalendarId,
            existingEventId,
            booking,
            guest,
            room,
            propertyAddress
          );
          onNotify?.('Evento aggiornato su Google Calendar');
        } else {
          await createBookingCalendarEvent(
            accessToken,
            selectedCalendarId,
            booking,
            guest,
            room,
            propertyAddress
          );
          onNotify?.('Prenotazione pubblicata su Google Calendar');
        }
      } else if (pendingMutation.type === 'sync-bulk') {
        let count = 0;
        for (const item of pendingMutation.bookingsToSync) {
          const guest = guestMap.get(item.booking.guestId);
          const room = roomMap.get(item.booking.roomId);
          if (item.existingEventId) {
            await updateBookingCalendarEvent(
              accessToken,
              selectedCalendarId,
              item.existingEventId,
              item.booking,
              guest,
              room,
              propertyAddress
            );
          } else {
            await createBookingCalendarEvent(
              accessToken,
              selectedCalendarId,
              item.booking,
              guest,
              room,
              propertyAddress
            );
          }
          count += 1;
        }
        onNotify?.(`${count} prenotazioni sincronizzate con Google Calendar`);
      } else if (pendingMutation.type === 'delete-event') {
        await deleteCalendarEvent(
          accessToken,
          selectedCalendarId,
          pendingMutation.event.id
        );
        onNotify?.('Evento rimosso da Google Calendar');
      }

      setPendingMutation(null);
      await loadCalendarData(accessToken, selectedCalendarId);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Operazione su Google Calendar non riuscita.';
      setErrorMessage(msg);
      setPendingMutation(null);
    } finally {
      setSyncBusy(false);
    }
  };

  return (
    <div className="space-y-8 animate-view-enter">
      {/* Header */}
      <header className="flex flex-col gap-4 xl:flex-row xl:items-end justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500 mb-1">
            Sincronizzazione bidirezionale soggiorni e disponibilità
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Integrazione Google Calendar
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Collega il tuo account Google per visualizzare gli impegni in calendario e sincronizzare i soggiorni del B&amp;B
          </p>
        </div>

        {!needsAuth && user && (
          <div className="flex flex-wrap items-center gap-3">
            <div className="text-right">
              <div className="text-xs font-semibold text-slate-900">
                {user.displayName || 'Account Google'}
              </div>
              <div className="text-[11px] text-slate-500">{user.email}</div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              Disconnetti
            </button>
          </div>
        )}
      </header>

      {/* Error Notice */}
      {errorMessage && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <p className="text-xs text-rose-900">{errorMessage}</p>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-xs font-semibold text-rose-800 hover:underline shrink-0 self-start sm:self-center"
          >
            Chiudi
          </button>
        </div>
      )}

      {/* Auth Required Gate */}
      {needsAuth || !accessToken ? (
        <section className="bg-white p-8 rounded-xl border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="max-w-2xl space-y-2">
            <h3 className="font-display text-lg font-bold text-slate-900">
              Connetti il tuo Google Calendar
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Accedi con Google per selezionare il calendario della struttura, leggere gli eventi esistenti ed esportare le prenotazioni con conferma esplicita prima di ogni modifica.
            </p>
            <div className="text-xs text-slate-500 pt-1">
              <span className="font-mono tabular-nums font-semibold text-slate-700">
                {activeBookings.length}
              </span>{' '}
              prenotazioni pronte per la sincronizzazione · {propertyAddress}
            </div>
          </div>

          <button
            type="button"
            onClick={handleSignIn}
            disabled={isLoggingIn}
            className="inline-flex items-center gap-3 px-5 py-2.5 bg-white border border-slate-300 rounded-lg shadow-sm hover:bg-slate-50 transition-colors text-sm font-medium text-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <svg
              className="w-4 h-4 shrink-0"
              viewBox="0 0 48 48"
              aria-hidden="true"
            >
              <path
                fill="#EA4335"
                d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
              />
              <path
                fill="#4285F4"
                d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
              />
              <path
                fill="#FBBC05"
                d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
              />
              <path
                fill="#34A853"
                d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
              />
            </svg>
            <span>{isLoggingIn ? 'Accesso in corso...' : 'Sign in with Google'}</span>
          </button>
        </section>
      ) : (
        <>
          {/* KPI & Target Calendar Controls */}
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <div className="bg-white p-5 rounded-xl border border-slate-200">
              <div className="text-xs font-medium text-slate-500">
                Prenotazioni Sincronizzate
              </div>
              <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-2">
                {syncedBookingsCount} / {activeBookings.length}
              </div>
              <div className="text-xs text-slate-500 mt-2">
                Soggiorni attivi collegati al calendario
              </div>
            </div>

            <div className="bg-white p-5 rounded-xl border border-slate-200">
              <div className="text-xs font-medium text-slate-500">
                Eventi Caricati (Nov–Feb)
              </div>
              <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-2">
                {events.length}
              </div>
              <div className="text-xs text-slate-500 mt-2">
                Include soggiorni B&amp;B ed eventi personali
              </div>
            </div>

            <div className="bg-white p-5 rounded-xl border border-slate-200">
              <label
                htmlFor="gcal-select"
                className="block text-xs font-medium text-slate-500 mb-2"
              >
                Calendario Selezionato
              </label>
              <select
                id="gcal-select"
                value={selectedCalendarId}
                onChange={(e) => handleSelectCalendar(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                {calendars.length === 0 ? (
                  <option value="primary">Calendario principale</option>
                ) : (
                  calendars.map((cal) => (
                    <option key={cal.id} value={cal.id}>
                      {cal.summary} {cal.primary ? '(Principale)' : ''}
                    </option>
                  ))
                )}
              </select>
            </div>
          </section>

          {/* Main 2-Column Workspace: B&B Bookings Sync + Live Calendar Events */}
          <section className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
            {/* Column 1: B&B Bookings to Sync */}
            <article className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Prenotazioni da Sincronizzare
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Pubblica o aggiorna i soggiorni su &ldquo;{selectedCalendarName}&rdquo;
                  </p>
                </div>

                <button
                  type="button"
                  disabled={activeBookings.length === 0 || syncBusy}
                  onClick={() =>
                    setPendingMutation({
                      type: 'sync-bulk',
                      bookingsToSync: activeBookings.map((booking) => ({
                        booking,
                        existingEventId: linkedEventByBookingId.get(booking.id)?.id,
                      })),
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                >
                  <PlusIcon className="w-3.5 h-3.5" />
                  Sincronizza Tutte ({activeBookings.length})
                </button>
              </div>

              <div className="divide-y divide-slate-100">
                {activeBookings.map((booking) => {
                  const guest = guestMap.get(booking.guestId);
                  const room = roomMap.get(booking.roomId);
                  const linked = linkedEventByBookingId.get(booking.id);
                  const guestName = guest
                    ? `${guest.firstName} ${guest.lastName}`
                    : 'Ospite';

                  return (
                    <div
                      key={booking.id}
                      className="p-4 px-6 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {guestName}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span>
                            {room ? `${room.id} · ${room.name}` : booking.roomId}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {booking.checkIn} → {booking.checkOut}
                          </span>
                        </div>
                        <div className="text-xs mt-1">
                          {linked ? (
                            <span className="font-semibold text-emerald-700">
                              Sincronizzata su Google Calendar
                            </span>
                          ) : (
                            <span className="font-medium text-amber-700">
                              Non ancora su Google Calendar
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={syncBusy}
                        onClick={() =>
                          setPendingMutation({
                            type: 'sync-single',
                            booking,
                            existingEventId: linked?.id,
                            label: `${guestName} (${booking.checkIn} → ${booking.checkOut})`,
                          })
                        }
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                          linked
                            ? 'text-slate-700 bg-slate-100 hover:bg-slate-200'
                            : 'text-indigo-700 bg-indigo-50 hover:bg-indigo-100'
                        }`}
                      >
                        {linked ? 'Aggiorna Evento' : 'Invia a Calendar'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </article>

            {/* Column 2: Live Google Calendar Events */}
            <article className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Eventi su Google Calendar
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Elenco live da &ldquo;{selectedCalendarName}&rdquo;
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <div
                    role="group"
                    aria-label="Filtra eventi calendario"
                    className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200/80"
                  >
                    {[
                      { id: 'all' as const, label: 'Tutti' },
                      { id: 'beb' as const, label: 'B&B' },
                      { id: 'external' as const, label: 'Esterni' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setEventFilter(f.id)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          eventFilter === f.id
                            ? 'bg-white text-slate-900 shadow-sm font-semibold'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={loadingEvents}
                    onClick={() =>
                      accessToken && loadCalendarData(accessToken, selectedCalendarId)
                    }
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    {loadingEvents ? 'Aggiorno...' : 'Ricarica'}
                  </button>
                </div>
              </div>

              {loadingEvents ? (
                <div className="p-6 space-y-3 animate-pulse">
                  <div className="h-12 bg-slate-100 rounded-lg" />
                  <div className="h-12 bg-slate-100 rounded-lg" />
                  <div className="h-12 bg-slate-100 rounded-lg" />
                </div>
              ) : filteredEvents.length === 0 ? (
                <div className="p-10 text-center">
                  <CalendarIcon className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-900">
                    Nessun evento trovato nel periodo selezionato
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Sincronizza le prenotazioni dalla colonna accanto per visualizzarle qui.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
                  {filteredEvents.map((ev) => (
                    <div
                      key={ev.id}
                      className="p-4 px-6 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {ev.summary}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span className="font-mono tabular-nums">
                            {ev.startDate}
                            {ev.endDate && ev.endDate !== ev.startDate
                              ? ` → ${ev.endDate}`
                              : ''}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              ev.linkedBookingId
                                ? 'text-indigo-700 font-medium'
                                : 'text-slate-500'
                            }
                          >
                            {ev.linkedBookingId
                              ? `Prenotazione ${ev.linkedBookingId}`
                              : 'Evento esterno'}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={syncBusy}
                        onClick={() =>
                          setPendingMutation({
                            type: 'delete-event',
                            event: ev,
                          })
                        }
                        title="Elimina evento da Google Calendar"
                        className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors shrink-0"
                      >
                        <TrashIcon className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </article>
          </section>
        </>
      )}

      {/* Explicit Confirmation Modal for Any Google Calendar Write/Delete */}
      {pendingMutation && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="gcal-confirm-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md animate-modal-in overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3
                id="gcal-confirm-title"
                className="font-display text-base font-bold text-slate-900"
              >
                Conferma Modifica Google Calendar
              </h3>
              <button
                type="button"
                onClick={() => setPendingMutation(null)}
                aria-label="Chiudi conferma"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-3 text-sm text-slate-700">
              {pendingMutation.type === 'sync-single' && (
                <p>
                  Vuoi{' '}
                  <strong>
                    {pendingMutation.existingEventId ? 'aggiornare' : 'creare'}
                  </strong>{' '}
                  l&apos;evento su Google Calendar (&ldquo;{selectedCalendarName}&rdquo;) per{' '}
                  <strong>{pendingMutation.label}</strong>?
                </p>
              )}
              {pendingMutation.type === 'sync-bulk' && (
                <p>
                  Vuoi sincronizzare{' '}
                  <strong className="font-mono tabular-nums">
                    {pendingMutation.bookingsToSync.length}
                  </strong>{' '}
                  prenotazioni attive sul calendario{' '}
                  <strong>&ldquo;{selectedCalendarName}&rdquo;</strong>? Gli eventi già collegati verranno aggiornati e quelli nuovi verranno creati.
                </p>
              )}
              {pendingMutation.type === 'delete-event' && (
                <p>
                  Sei sicuro di voler <strong>eliminare definitivamente</strong> l&apos;evento{' '}
                  <strong>&ldquo;{pendingMutation.event.summary}&rdquo;</strong> ({pendingMutation.event.startDate}) da Google Calendar?
                </p>
              )}
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button
                type="button"
                disabled={syncBusy}
                onClick={() => setPendingMutation(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-200/70 transition-colors"
              >
                Annulla
              </button>
              <button
                type="button"
                disabled={syncBusy}
                onClick={handleConfirmMutation}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg transition-colors ${
                  pendingMutation.type === 'delete-event'
                    ? 'bg-rose-700 hover:bg-rose-800'
                    : 'bg-indigo-600 hover:bg-indigo-700'
                }`}
              >
                <CheckIcon className="w-3.5 h-3.5" />
                <span>
                  {syncBusy
                    ? 'Esecuzione...'
                    : pendingMutation.type === 'delete-event'
                      ? 'Elimina Evento'
                      : 'Conferma Sincronizzazione'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default GoogleCalendarSync;
