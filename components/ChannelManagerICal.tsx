import React, { useEffect, useMemo, useState } from 'react';
import {
  Booking,
  ChannelSyncLogEntry,
  ExternalICalEvent,
  Guest,
  ICalFeedConnection,
  OtaChannelProvider,
  OverbookingConflict,
  Room,
} from '../types';
import {
  buildICalendarString,
  calculateBookingNights,
  downloadICalendarFile,
} from '../services/calendarExportService';
import {
  buildSampleConflictIcs,
  detectOverbookingConflicts,
  fetchExternalICalViaProxy,
  fetchICalFeedInfo,
  OTA_PROVIDER_META,
  publishRoomICalToServer,
} from '../services/channelManagerService';
import {
  AlertTriangleIcon,
  CalendarIcon,
  CheckIcon,
  CloseIcon,
  CopyIcon,
  DownloadIcon,
  EyeIcon,
  LinkIcon,
  PlusIcon,
  RefreshCwIcon,
  TrashIcon,
  UploadIcon,
} from './Icons';

interface ChannelManagerICalProps {
  rooms: Room[];
  bookings: Booking[];
  guests: Guest[];
  propertyName: string;
  propertyAddress: string;
  connections: ICalFeedConnection[];
  onUpdateConnections: React.Dispatch<React.SetStateAction<ICalFeedConnection[]>>;
  externalEvents: ExternalICalEvent[];
  onUpdateExternalEvents: React.Dispatch<React.SetStateAction<ExternalICalEvent[]>>;
  syncLogs: ChannelSyncLogEntry[];
  onUpdateSyncLogs: React.Dispatch<React.SetStateAction<ChannelSyncLogEntry[]>>;
  onUpdateBooking: (updated: Booking) => void;
  onImportExternalBooking: (event: ExternalICalEvent) => void;
  onOverbookingDetected?: (count: number, summary: string) => void;
  onNotify: (msg: string) => void;
}

type ChannelTab = 'timeline' | 'feeds' | 'events';

const TIMELINE_START = '2026-12-10';
const TIMELINE_DAYS = 18;

const formatShortDay = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return {
    dayNum: String(d).padStart(2, '0'),
    weekday: dt.toLocaleDateString('it-IT', { weekday: 'short' }).slice(0, 3),
    isWeekend: dt.getDay() === 0 || dt.getDay() === 6,
  };
};

const buildDateSequence = (startIso: string, count: number): string[] => {
  const [y, m, d] = startIso.split('-').map(Number);
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const dt = new Date(y, m - 1, d + i);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    out.push(`${yyyy}-${mm}-${dd}`);
  }
  return out;
};

const nowTimeLabel = () =>
  `Oggi, ${new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`;

const ChannelManagerICal: React.FC<ChannelManagerICalProps> = ({
  rooms,
  bookings,
  guests,
  propertyName,
  propertyAddress,
  connections,
  onUpdateConnections,
  externalEvents,
  onUpdateExternalEvents,
  syncLogs,
  onUpdateSyncLogs,
  onUpdateBooking,
  onImportExternalBooking,
  onOverbookingDetected,
  onNotify,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<ChannelTab>('timeline');
  const [feedToken, setFeedToken] = useState<string>('');
  const [publishedMeta, setPublishedMeta] = useState<
    Record<string, { updatedAt: string; eventCount: number; feedPath: string }>
  >({});
  const [includeGuestDetailsInExport, setIncludeGuestDetailsInExport] = useState(false);
  const [publishingAll, setPublishingAll] = useState(false);
  const [syncingConnectionId, setSyncingConnectionId] = useState<string | null>(null);
  const [previewIcsRoomId, setPreviewIcsRoomId] = useState<string | null>(null);

  // Add Inbound Connection / Manual iCal Import Modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newConnMode, setNewConnMode] = useState<'url' | 'raw'>('url');
  const [newConnRoomId, setNewConnRoomId] = useState<string>(rooms[0]?.id ?? '101');
  const [newConnProvider, setNewConnProvider] = useState<OtaChannelProvider>('booking');
  const [newConnLabel, setNewConnLabel] = useState('');
  const [newConnUrl, setNewConnUrl] = useState('');
  const [newConnRawIcs, setNewConnRawIcs] = useState('');
  const [newConnInterval, setNewConnInterval] = useState<15 | 30 | 60 | 0>(15);
  const [importingCustom, setImportingCustom] = useState(false);

  const timelineDates = useMemo(() => buildDateSequence(TIMELINE_START, TIMELINE_DAYS), []);

  const conflicts = useMemo<OverbookingConflict[]>(
    () => detectOverbookingConflicts(rooms, bookings, guests, externalEvents),
    [rooms, bookings, guests, externalEvents]
  );

  const activeExternalEvents = useMemo(
    () => externalEvents.filter((e) => !e.ignored),
    [externalEvents]
  );

  // Load feed token & publish current rooms to live server endpoints on mount
  useEffect(() => {
    let mounted = true;
    const initFeeds = async () => {
      try {
        const info = await fetchICalFeedInfo();
        if (!mounted) return;
        setFeedToken(info.token);
        const map: Record<string, { updatedAt: string; eventCount: number; feedPath: string }> = {};
        for (const item of info.publishedRooms) {
          map[item.roomId] = {
            updatedAt: item.updatedAt,
            eventCount: item.eventCount,
            feedPath: item.feedPath,
          };
        }
        setPublishedMeta(map);
      } catch {
        // Server endpoint may still be starting; user can publish manually
      }
    };
    void initFeeds();
    return () => {
      mounted = false;
    };
  }, []);

  const appendLog = (entry: Omit<ChannelSyncLogEntry, 'id' | 'timestamp'>) => {
    onUpdateSyncLogs((prev) => [
      {
        ...entry,
        id: `slog-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        timestamp: nowTimeLabel(),
      },
      ...prev.slice(0, 39),
    ]);
  };

  const getRoomLiveUrl = (roomId: string): string => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const customPath = publishedMeta[roomId]?.feedPath;
    if (customPath) return `${origin}${customPath}`;
    if (feedToken) {
      return `${origin}/api/ical/export/${encodeURIComponent(roomId)}.ics?token=${feedToken}`;
    }
    return `${origin}/api/ical/export/${encodeURIComponent(roomId)}.ics`;
  };

  const handlePublishRoomFeed = async (roomId: string, silent = false) => {
    const ics = buildICalendarString({
      bookings,
      rooms,
      guests,
      propertyName,
      propertyAddress,
      roomId,
      includeCancelled: false,
      includeGuestDetails: includeGuestDetailsInExport,
    });
    const eventCount = (ics.match(/BEGIN:VEVENT/g) || []).length;
    try {
      const result = await publishRoomICalToServer(roomId, ics, eventCount);
      setPublishedMeta((prev) => ({
        ...prev,
        [roomId]: {
          updatedAt: result.updatedAt,
          eventCount,
          feedPath: result.feedPath,
        },
      }));
      if (!silent) {
        appendLog({
          roomId,
          provider: 'export',
          direction: 'export',
          status: 'ok',
          summary: `Feed live .ics Camera ${roomId} aggiornato (${eventCount} eventi pubblicati)`,
        });
        onNotify(`Feed live .ics pubblicato per Camera ${roomId}`);
      }
    } catch (err) {
      if (!silent) {
        onNotify(err instanceof Error ? err.message : 'Errore pubblicazione feed iCal');
      }
    }
  };

  const handlePublishAllFeeds = async () => {
    setPublishingAll(true);
    try {
      await Promise.all(rooms.map((r) => handlePublishRoomFeed(r.id, true)));
      appendLog({
        roomId: 'Tutte',
        provider: 'export',
        direction: 'export',
        status: 'ok',
        summary: `Pubblicati e aggiornati tutti i ${rooms.length} feed live .ics in uscita`,
      });
      onNotify(`Pubblicati tutti i ${rooms.length} feed iCal outbound`);
    } finally {
      setPublishingAll(false);
    }
  };

  const handleCopyUrl = async (roomId: string) => {
    await handlePublishRoomFeed(roomId, true);
    const url = getRoomLiveUrl(roomId);
    try {
      await navigator.clipboard.writeText(url);
      onNotify(`URL feed iCal Camera ${roomId} copiato negli appunti`);
    } catch {
      onNotify(`URL pronto: ${url}`);
    }
  };

  const handleDownloadRoomIcs = (roomId: string) => {
    const res = downloadICalendarFile({
      bookings,
      rooms,
      guests,
      propertyName,
      propertyAddress,
      roomId,
      includeCancelled: false,
      includeGuestDetails: includeGuestDetailsInExport,
    });
    onNotify(`Scaricato ${res.fileName} (${res.count} eventi)`);
  };

  const mergeParsedEvents = (
    connection: ICalFeedConnection,
    parsedEvents: {
      uid: string;
      summary: string;
      description: string;
      checkIn: string;
      checkOut: string;
    }[]
  ) => {
    const stamp = nowTimeLabel();
    let nextExternalList: ExternalICalEvent[] = [];

    onUpdateExternalEvents((prev) => {
      const existingByUid = new Map<string, ExternalICalEvent>(
        prev
          .filter((e) => e.connectionId === connection.id)
          .map((e): [string, ExternalICalEvent] => [e.uid, e])
      );
      const retainedOther = prev.filter((e) => e.connectionId !== connection.id);
      const updatedForConn: ExternalICalEvent[] = parsedEvents.map((ev, idx) => {
        const prevItem = existingByUid.get(ev.uid);
        return {
          id: prevItem?.id ?? `ext-${connection.provider}-${Date.now()}-${idx}`,
          uid: ev.uid,
          connectionId: connection.id,
          provider: connection.provider,
          roomId: connection.roomId,
          summary: ev.summary,
          description: ev.description,
          checkIn: ev.checkIn,
          checkOut: ev.checkOut,
          importedAt: stamp,
          importedAsBookingId: prevItem?.importedAsBookingId,
          ignored: prevItem?.ignored ?? false,
        };
      });
      nextExternalList = [...updatedForConn, ...retainedOther];
      return nextExternalList;
    });

    const newConflicts = detectOverbookingConflicts(
      rooms,
      bookings,
      guests,
      nextExternalList
    );
    const roomConflicts = newConflicts.filter((c) => c.roomId === connection.roomId);

    onUpdateConnections((prev) =>
      prev.map((c) =>
        c.id === connection.id
          ? {
              ...c,
              lastSyncAt: stamp,
              importedEventsCount: parsedEvents.length,
              lastSyncStatus: roomConflicts.length > 0 ? 'warning' : 'ok',
              lastSyncMessage:
                roomConflicts.length > 0
                  ? `${parsedEvents.length} eventi · ${roomConflicts.length} conflitto overbooking`
                  : `${parsedEvents.length} eventi sincronizzati senza conflitti`,
            }
          : c
      )
    );

    appendLog({
      roomId: connection.roomId,
      provider: connection.provider,
      direction: 'import',
      status: roomConflicts.length > 0 ? 'conflict' : 'ok',
      summary:
        roomConflicts.length > 0
          ? `Importati ${parsedEvents.length} eventi (${OTA_PROVIDER_META[connection.provider].label}) — rilevati ${roomConflicts.length} conflitti`
          : `Importati ${parsedEvents.length} eventi da ${OTA_PROVIDER_META[connection.provider].label} senza sovrapposizioni`,
    });

    if (roomConflicts.length > 0 && onOverbookingDetected) {
      onOverbookingDetected(
        roomConflicts.length,
        `Camera ${connection.roomId}: sovrapposizione rilevata da ${OTA_PROVIDER_META[connection.provider].label} (${roomConflicts[0].overlapStart} → ${roomConflicts[0].overlapEnd})`
      );
    }
  };

  const handleSyncConnection = async (connection: ICalFeedConnection) => {
    setSyncingConnectionId(connection.id);
    try {
      const result = await fetchExternalICalViaProxy({ url: connection.importUrl });
      mergeParsedEvents(connection, result.events);
      onNotify(
        `Sincronizzazione ${OTA_PROVIDER_META[connection.provider].label} completata (${result.events.length} eventi)`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connessione al feed remoto non riuscita';
      const stamp = nowTimeLabel();
      onUpdateConnections((prev) =>
        prev.map((c) =>
          c.id === connection.id
            ? {
                ...c,
                lastSyncAt: stamp,
                lastSyncStatus: 'error',
                lastSyncMessage: msg,
              }
            : c
        )
      );
      appendLog({
        roomId: connection.roomId,
        provider: connection.provider,
        direction: 'import',
        status: 'error',
        summary: `Errore sync ${OTA_PROVIDER_META[connection.provider].label}: ${msg}`,
      });
      onNotify(`Sync feed non riuscita: ${msg}`);
    } finally {
      setSyncingConnectionId(null);
    }
  };

  const handleSimulateOtaConflict = async () => {
    // Pick an existing confirmed/pending booking to intentionally test real RFC 5545 parsing + overbooking detection
    const targetBooking =
      bookings.find(
        (b) =>
          b.status !== 'cancelled' &&
          !conflicts.some((c) => c.sourceAId === b.id || c.sourceBId === b.id)
      ) ?? bookings.find((b) => b.status !== 'cancelled');

    if (!targetBooking) {
      onNotify('Nessuna prenotazione attiva su cui testare il rilevamento conflitti');
      return;
    }

    const rawIcs = buildSampleConflictIcs(
      targetBooking.roomId,
      targetBooking.checkIn,
      targetBooking.checkOut
    );
    try {
      const parsed = await fetchExternalICalViaProxy({ rawIcs });
      const ev = parsed.events[0];
      if (!ev) return;

      const stamp = nowTimeLabel();
      const createdEvent: ExternalICalEvent = {
        id: `ext-sim-${Date.now()}`,
        uid: ev.uid,
        connectionId:
          connections.find((c) => c.roomId === targetBooking.roomId)?.id ?? 'conn-sim',
        provider: 'airbnb',
        roomId: targetBooking.roomId,
        summary: ev.summary,
        description: ev.description,
        checkIn: ev.checkIn,
        checkOut: ev.checkOut,
        importedAt: stamp,
      };
      onUpdateExternalEvents((prev) => [createdEvent, ...prev]);
      appendLog({
        roomId: targetBooking.roomId,
        provider: 'airbnb',
        direction: 'import',
        status: 'conflict',
        summary: `Test iCal RFC 5545: importato evento Airbnb in conflitto su Camera ${targetBooking.roomId} (${ev.checkIn} → ${ev.checkOut})`,
      });
      if (onOverbookingDetected) {
        onOverbookingDetected(
          1,
          `Conflitto su Camera ${targetBooking.roomId} dal ${ev.checkIn} al ${ev.checkOut} (Airbnb vs PMS)`
        );
      }
      setActiveSubTab('timeline');
      onNotify(`Conflitto OTA rilevato su Camera ${targetBooking.roomId}: verifica le opzioni di risoluzione`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Errore nel test iCal');
    }
  };

  const handleRelocateConflictBooking = (
    conflict: OverbookingConflict,
    targetRoomId: string
  ) => {
    const pmsBookingId =
      conflict.sourceAType === 'pms'
        ? conflict.sourceAId
        : conflict.sourceBType === 'pms'
          ? conflict.sourceBId
          : null;

    if (pmsBookingId) {
      const booking = bookings.find((b) => b.id === pmsBookingId);
      if (!booking) return;
      const targetRoom = rooms.find((r) => r.id === targetRoomId);
      const nights = calculateBookingNights(booking.checkIn, booking.checkOut);
      onUpdateBooking({
        ...booking,
        roomId: targetRoomId,
        totalPrice: targetRoom ? nights * targetRoom.price : booking.totalPrice,
      });
      appendLog({
        roomId: targetRoomId,
        provider: 'export',
        direction: 'export',
        status: 'ok',
        summary: `Overbooking risolto: prenotazione ${booking.id} spostata da Camera ${conflict.roomId} a Camera ${targetRoomId}`,
      });
      onNotify(
        `Conflitto risolto: soggiorno spostato su Camera ${targetRoomId}${targetRoom ? ` (${targetRoom.name})` : ''}`
      );
      return;
    }

    // If OTA vs OTA, relocate the second OTA block in the local planning map
    onUpdateExternalEvents((prev) =>
      prev.map((ev) =>
        ev.id === conflict.sourceBId ? { ...ev, roomId: targetRoomId } : ev
      )
    );
    appendLog({
      roomId: targetRoomId,
      provider: 'custom',
      direction: 'import',
      status: 'ok',
      summary: `Conflitto OTA-OTA risolto spostando blocco su Camera ${targetRoomId}`,
    });
    onNotify(`Evento OTA riassegnato su Camera ${targetRoomId}`);
  };

  const handleIgnoreConflictEvent = (eventId: string) => {
    onUpdateExternalEvents((prev) =>
      prev.map((ev) => (ev.id === eventId ? { ...ev, ignored: true } : ev))
    );
    onNotify('Blocco OTA archiviato come risolto / ignorato');
  };

  const handleFileUploadIcs = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_048_576) {
      onNotify('File .ics troppo grande (massimo 1 MB)');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setNewConnRawIcs(String(reader.result || ''));
      setNewConnMode('raw');
      if (!newConnLabel) {
        setNewConnLabel(`${OTA_PROVIDER_META[newConnProvider].label} · ${file.name}`);
      }
      onNotify(`File ${file.name} caricato e pronto per l'importazione`);
    };
    reader.readAsText(file);
  };

  const handleCreateConnectionOrImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportingCustom(true);
    try {
      const room = rooms.find((r) => r.id === newConnRoomId);
      const label =
        newConnLabel.trim() ||
        `${OTA_PROVIDER_META[newConnProvider].label} · ${room?.name ?? `Camera ${newConnRoomId}`}`;

      if (newConnMode === 'url') {
        const trimmedUrl = newConnUrl.trim();
        if (!trimmedUrl.startsWith('https://')) {
          onNotify('Inserisci un URL HTTPS valido del calendario iCal');
          return;
        }
        const newConn: ICalFeedConnection = {
          id: `conn-${newConnRoomId}-${newConnProvider}-${Date.now()}`,
          roomId: newConnRoomId,
          provider: newConnProvider,
          label,
          importUrl: trimmedUrl,
          enabled: true,
          syncIntervalMinutes: newConnInterval,
          lastSyncStatus: 'idle',
          importedEventsCount: 0,
        };
        onUpdateConnections((prev) => [newConn, ...prev]);

        try {
          const parsed = await fetchExternalICalViaProxy({ url: trimmedUrl });
          mergeParsedEvents(newConn, parsed.events);
          onNotify(`Canale collegato e sincronizzato (${parsed.events.length} eventi)`);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Feed salvato, sync iniziale non riuscita';
          onUpdateConnections((prev) =>
            prev.map((c) =>
              c.id === newConn.id
                ? { ...c, lastSyncStatus: 'error', lastSyncMessage: msg, lastSyncAt: nowTimeLabel() }
                : c
            )
          );
          onNotify(`Canale salvato · ${msg}`);
        }
      } else {
        if (!newConnRawIcs.trim()) {
          onNotify('Carica un file .ics o incolla il testo VCALENDAR');
          return;
        }
        const parsed = await fetchExternalICalViaProxy({ rawIcs: newConnRawIcs });
        const stamp = nowTimeLabel();
        const connId = `conn-file-${Date.now()}`;
        const createdEvents: ExternalICalEvent[] = parsed.events.map((ev, idx) => ({
          id: `ext-file-${Date.now()}-${idx}`,
          uid: ev.uid,
          connectionId: connId,
          provider: newConnProvider,
          roomId: newConnRoomId,
          summary: ev.summary,
          description: ev.description,
          checkIn: ev.checkIn,
          checkOut: ev.checkOut,
          importedAt: stamp,
        }));
        onUpdateExternalEvents((prev) => [...createdEvents, ...prev]);
        appendLog({
          roomId: newConnRoomId,
          provider: newConnProvider,
          direction: 'import',
          status: 'ok',
          summary: `Importati ${createdEvents.length} eventi da file .ics su Camera ${newConnRoomId}`,
        });
        onNotify(`Importati ${createdEvents.length} eventi iCal su Camera ${newConnRoomId}`);
      }

      setAddModalOpen(false);
      setNewConnLabel('');
      setNewConnUrl('');
      setNewConnRawIcs('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Errore importazione iCal');
    } finally {
      setImportingCustom(false);
    }
  };

  const previewIcsString = useMemo(() => {
    if (!previewIcsRoomId) return '';
    return buildICalendarString({
      bookings,
      rooms,
      guests,
      propertyName,
      propertyAddress,
      roomId: previewIcsRoomId,
      includeCancelled: false,
      includeGuestDetails: includeGuestDetailsInExport,
    });
  }, [previewIcsRoomId, bookings, rooms, guests, propertyName, propertyAddress, includeGuestDetailsInExport]);

  const guestMap = useMemo(
    () => new Map(guests.map((g) => [g.id, `${g.firstName} ${g.lastName}`])),
    [guests]
  );

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Channel Manager iCal &amp; Anti-Overbooking
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Sincronizzazione bidirezionale RFC 5545 con Booking.com, Airbnb, Vrbo ed Expedia e controllo continuo delle sovrapposizioni.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSimulateOtaConflict}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <AlertTriangleIcon className="w-3.5 h-3.5 text-amber-600" />
            <span>Simula Conflitto OTA</span>
          </button>
          <button
            type="button"
            onClick={handlePublishAllFeeds}
            disabled={publishingAll}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <RefreshCwIcon className={`w-3.5 h-3.5 ${publishingAll ? 'animate-spin' : ''}`} />
            <span>{publishingAll ? 'Pubblicazione...' : 'Aggiorna Feed Live'}</span>
          </button>
          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 shadow-sm whitespace-nowrap shrink-0 transition-colors"
          >
            <PlusIcon className="w-3.5 h-3.5" />
            <span>Collega Canale / .ics</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Canali OTA Collegati
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-slate-100">
              {connections.filter((c) => c.enabled).length}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              su {connections.length} configurati
            </span>
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Prenotazioni OTA Importate
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-slate-100">
              {activeExternalEvents.length}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              blocchi esterni attivi
            </span>
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Stato Overbooking
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className={`font-mono tabular-nums text-2xl font-bold ${
                conflicts.length > 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {conflicts.length}
            </span>
            <span
              className={`text-xs font-medium ${
                conflicts.length > 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {conflicts.length > 0 ? 'Conflitti da risolvere' : 'Calendario allineato'}
            </span>
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Feed Outbound Pubblicati
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-slate-100">
              {rooms.length}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              URL live protetti da token
            </span>
          </div>
        </div>
      </div>

      {/* Segmented Workspace Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg border border-slate-200/70 dark:border-slate-700/70">
          <button
            type="button"
            onClick={() => setActiveSubTab('timeline')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeSubTab === 'timeline'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Overbooking &amp; Timeline ({conflicts.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('feeds')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeSubTab === 'feeds'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Feed Bidirezionali (.ics)
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('events')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeSubTab === 'events'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Eventi OTA &amp; Log Sync
          </button>
        </div>

        <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
          <span>Protocollo RFC 5545</span>
          <span aria-hidden="true">·</span>
          <span>Proxy HTTPS verificato</span>
        </div>
      </div>

      {/* TAB 1: OVERBOOKING RESOLUTION & MULTI-ROOM TIMELINE */}
      {activeSubTab === 'timeline' && (
        <div className="space-y-6">
          {/* Active Overbooking Resolution Panel */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                {conflicts.length > 0 ? (
                  <AlertTriangleIcon className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                ) : (
                  <CheckIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                )}
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  {conflicts.length > 0
                    ? `Rilevamento Overbooking: ${conflicts.length} ${conflicts.length === 1 ? 'conflitto attivo' : 'conflitti attivi'}`
                    : 'Nessun Overbooking Rilevato'}
                </h2>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Controllo automatico tra PMS interno e tutti i calendari OTA importati
              </span>
            </div>

            {conflicts.length === 0 ? (
              <div className="p-6 text-sm text-slate-600 dark:text-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  Tutte le camere risultano prive di sovrapposizioni tra prenotazioni dirette e canali esterni. Puoi verificare la matrice qui sotto o testare il sistema con un evento OTA in conflitto.
                </div>
                <button
                  type="button"
                  onClick={handleSimulateOtaConflict}
                  className="px-3.5 py-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded-lg hover:bg-indigo-50 dark:hover:bg-indigo-950/40 whitespace-nowrap shrink-0 transition-colors"
                >
                  Esegui Test Overbooking
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {conflicts.map((conflict) => {
                  const room = rooms.find((r) => r.id === conflict.roomId);
                  return (
                    <div
                      key={conflict.id}
                      className="p-5 bg-red-50/40 dark:bg-red-950/15 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-semibold text-red-700 dark:text-red-400">
                            Conflitto Overbooking
                          </span>
                          <span aria-hidden="true" className="text-slate-400">·</span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            Camera {conflict.roomId} {room ? `(${room.name})` : ''}
                          </span>
                          <span aria-hidden="true" className="text-slate-400">·</span>
                          <span className="font-mono tabular-nums text-red-700 dark:text-red-300 font-semibold">
                            {conflict.overlapStart} → {conflict.overlapEnd} ({conflict.overlapNights}{' '}
                            {conflict.overlapNights === 1 ? 'notte' : 'notti'})
                          </span>
                        </div>

                        <div className="text-sm text-slate-800 dark:text-slate-200">
                          <strong>{conflict.sourceAChannel}:</strong> {conflict.sourceALabel}{' '}
                          <span className="text-slate-400 mx-1">contro</span>{' '}
                          <strong>{conflict.sourceBChannel}:</strong> {conflict.sourceBLabel}
                        </div>

                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {conflict.alternativeRoomIds.length > 0
                            ? `Camere libere verificate sulle stesse date: ${conflict.alternativeRoomIds
                                .map((id) => {
                                  const alt = rooms.find((r) => r.id === id);
                                  return alt ? `${alt.id} (${alt.name})` : id;
                                })
                                .join(', ')}`
                            : 'Nessuna camera alternativa completamente libera sulle date del conflitto: contatta l’ospite o il portale OTA.'}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {conflict.alternativeRoomIds.slice(0, 2).map((altId) => (
                          <button
                            key={altId}
                            type="button"
                            onClick={() => handleRelocateConflictBooking(conflict, altId)}
                            className="px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                          >
                            Sposta su Camera {altId}
                          </button>
                        ))}
                        {conflict.sourceBType === 'ota' && (
                          <button
                            type="button"
                            onClick={() => handleIgnoreConflictEvent(conflict.sourceBId)}
                            className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                          >
                            Segna Risolto
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Visual Multi-Room Channel Availability Matrix */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  Matrice Disponibilità Multi-Canale (Dicembre 2026)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Confronto giornaliero tra prenotazioni PMS dirette e blocchi sincronizzati dai canali OTA
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-sm bg-indigo-600 inline-block" /> PMS Diretto
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-sm bg-blue-600 inline-block" /> Booking
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-sm bg-rose-600 inline-block" /> Airbnb
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-sm bg-red-600 ring-2 ring-red-300 dark:ring-red-800 inline-block" /> Conflitto
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50">
                    <th className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-950 text-left px-4 py-3 font-semibold text-slate-700 dark:text-slate-300 min-w-[170px] border-r border-slate-200 dark:border-slate-800">
                      Camera
                    </th>
                    {timelineDates.map((iso) => {
                      const info = formatShortDay(iso);
                      return (
                        <th
                          key={iso}
                          className={`px-1.5 py-2 text-center font-mono tabular-nums min-w-[44px] ${
                            info.isWeekend
                              ? 'bg-slate-100/80 dark:bg-slate-800/40 text-slate-800 dark:text-slate-200'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          <div className="text-[10px] font-sans font-normal capitalize">
                            {info.weekday}
                          </div>
                          <div className="font-semibold">{info.dayNum}</div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {rooms.map((room) => {
                    const roomBookings = bookings.filter(
                      (b) => b.roomId === room.id && b.status !== 'cancelled'
                    );
                    const roomExternal = activeExternalEvents.filter(
                      (e) => e.roomId === room.id && !e.importedAsBookingId
                    );
                    const hasRoomConflict = conflicts.some((c) => c.roomId === room.id);

                    return (
                      <tr key={room.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-4 py-3 border-r border-slate-200 dark:border-slate-800">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {room.id} · {room.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                            <span className="font-mono tabular-nums">€ {room.price}</span>
                            {hasRoomConflict && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-red-600 dark:text-red-400 font-semibold">
                                  Overbooking
                                </span>
                              </>
                            )}
                          </div>
                        </td>
                        {timelineDates.map((iso) => {
                          const pmsHits = roomBookings.filter(
                            (b) => iso >= b.checkIn && iso < b.checkOut
                          );
                          const otaHits = roomExternal.filter(
                            (e) => iso >= e.checkIn && iso < e.checkOut
                          );
                          const totalHits = pmsHits.length + otaHits.length;
                          const isConflictCell = totalHits > 1;

                          let cellLabel = '';
                          let cellClass = '';
                          let tooltip = `Camera ${room.id} · ${iso} · Libera`;

                          if (isConflictCell) {
                            cellLabel = '!!';
                            cellClass = 'bg-red-600 text-white font-bold';
                            tooltip = `CONFLITTO OVERBOOKING su ${iso}: ${[
                              ...pmsHits.map((b) => `PMS (${guestMap.get(b.guestId) ?? b.id})`),
                              ...otaHits.map(
                                (e) => `${OTA_PROVIDER_META[e.provider].shortLabel} (${e.summary})`
                              ),
                            ].join(' + ')}`;
                          } else if (pmsHits.length === 1) {
                            const b = pmsHits[0];
                            cellLabel = 'PMS';
                            cellClass = 'bg-indigo-600 text-white font-semibold';
                            tooltip = `PMS Diretto · ${guestMap.get(b.guestId) ?? b.id} (${b.checkIn} → ${b.checkOut})`;
                          } else if (otaHits.length === 1) {
                            const ev = otaHits[0];
                            const meta = OTA_PROVIDER_META[ev.provider];
                            cellLabel = meta.shortLabel.slice(0, 3);
                            cellClass = `${meta.barClass} font-semibold`;
                            tooltip = `${meta.label} · ${ev.summary} (${ev.checkIn} → ${ev.checkOut})`;
                          }

                          return (
                            <td
                              key={iso}
                              title={tooltip}
                              className="p-1 text-center border-l border-slate-100 dark:border-slate-800/70"
                            >
                              {totalHits > 0 ? (
                                <div
                                  className={`h-7 rounded-md flex items-center justify-center text-[10px] font-mono ${cellClass}`}
                                >
                                  {cellLabel}
                                </div>
                              ) : (
                                <div className="h-7 rounded-md bg-slate-50/70 dark:bg-slate-800/30" />
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: BIDIRECTIONAL FEEDS (EXPORT OUTBOUND + IMPORT INBOUND) */}
      {activeSubTab === 'feeds' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
          {/* Outbound Export Feeds per Room */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  Feed Outbound (.ics in uscita per OTA)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Incolla questi URL live su Booking.com, Airbnb o Vrbo per bloccare subito le date occupate
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={includeGuestDetailsInExport}
                  onChange={(e) => setIncludeGuestDetailsInExport(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Includi nomi ospiti</span>
              </label>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {rooms.map((room) => {
                const roomBookingsCount = bookings.filter(
                  (b) => b.roomId === room.id && b.status !== 'cancelled'
                ).length;
                const url = getRoomLiveUrl(room.id);
                const meta = publishedMeta[room.id];

                return (
                  <div key={room.id} className="p-4 sm:p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                          Camera {room.id} · {room.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2 mt-0.5">
                          <span className="font-mono tabular-nums">
                            {roomBookingsCount} soggiorni attivi
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {meta
                              ? `Pubblicato (${meta.eventCount} VEVENT)`
                              : 'Pronto per pubblicazione'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewIcsRoomId(room.id)}
                          title="Anteprima RFC 5545"
                          className="p-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                        >
                          <EyeIcon className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadRoomIcs(room.id)}
                          title="Scarica file .ics"
                          className="p-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                        >
                          <DownloadIcon className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyUrl(room.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors whitespace-nowrap"
                        >
                          <CopyIcon className="w-3.5 h-3.5" />
                          <span>Copia URL</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
                      <LinkIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <code className="text-[11px] font-mono text-slate-600 dark:text-slate-400 truncate flex-1">
                        {url}
                      </code>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Inbound OTA Connections */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  Feed Inbound (Importazione da OTA)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Calendari esterni monitorati per importare prenotazioni e bloccare sovrapposizioni
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg whitespace-nowrap shrink-0 transition-colors"
              >
                <PlusIcon className="w-3.5 h-3.5" />
                <span>Nuovo Feed</span>
              </button>
            </div>

            {connections.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Nessun canale OTA collegato. Aggiungi il primo feed iCal per attivare la sincronizzazione.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {connections.map((conn) => {
                  const meta = OTA_PROVIDER_META[conn.provider];
                  const isSyncing = syncingConnectionId === conn.id;

                  return (
                    <div key={conn.id} className="p-4 sm:p-5 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                            <span className={meta.accentText}>{meta.label}</span>
                            <span aria-hidden="true" className="text-slate-400">·</span>
                            <span>Camera {conn.roomId}</span>
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                            {conn.importUrl}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <select
                            aria-label={`Intervallo sincronizzazione ${conn.label}`}
                            value={conn.syncIntervalMinutes}
                            onChange={(e) => {
                              const val = Number(e.target.value) as 15 | 30 | 60 | 0;
                              onUpdateConnections((prev) =>
                                prev.map((c) =>
                                  c.id === conn.id ? { ...c, syncIntervalMinutes: val } : c
                                )
                              );
                            }}
                            className="px-2 py-1.5 text-xs font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                          >
                            <option value={15}>Ogni 15m</option>
                            <option value={30}>Ogni 30m</option>
                            <option value={60}>Ogni 60m</option>
                            <option value={0}>Manuale</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => handleSyncConnection(conn)}
                            disabled={isSyncing}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-60 whitespace-nowrap"
                          >
                            <RefreshCwIcon
                              className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                            />
                            <span>{isSyncing ? 'Sync...' : 'Sincronizza'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateConnections((prev) =>
                                prev.filter((c) => c.id !== conn.id)
                              );
                              onUpdateExternalEvents((prev) =>
                                prev.filter((e) => e.connectionId !== conn.id)
                              );
                              onNotify(`Connessione ${conn.label} rimossa`);
                            }}
                            aria-label={`Rimuovi ${conn.label}`}
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                          >
                            <TrashIcon className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2 text-slate-500 dark:text-slate-400">
                          <span
                            className={`font-semibold ${
                              conn.lastSyncStatus === 'ok'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : conn.lastSyncStatus === 'warning'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : conn.lastSyncStatus === 'error'
                                    ? 'text-red-600 dark:text-red-400'
                                    : 'text-slate-500'
                            }`}
                          >
                            {conn.lastSyncStatus === 'ok'
                              ? 'Sincronizzato'
                              : conn.lastSyncStatus === 'warning'
                                ? 'Conflitto rilevato'
                                : conn.lastSyncStatus === 'error'
                                  ? 'Errore connessione'
                                  : 'In attesa'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {conn.importedEventsCount} eventi
                          </span>
                          {conn.lastSyncAt && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">{conn.lastSyncAt}</span>
                            </>
                          )}
                        </div>
                        {conn.lastSyncMessage && (
                          <span className="text-slate-500 dark:text-slate-400 truncate max-w-xs">
                            {conn.lastSyncMessage}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: IMPORTED OTA EVENTS & SYNC LOG */}
      {activeSubTab === 'events' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
          {/* Imported Events Table */}
          <section className="xl:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  Eventi Esterni Importati via iCal
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Converti con un clic i soggiorni OTA confermati in prenotazioni del gestionale
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Canale / Evento</th>
                    <th className="px-4 py-3 font-semibold">Camera</th>
                    <th className="px-4 py-3 font-semibold">Date Soggiorno</th>
                    <th className="px-4 py-3 font-semibold text-right">Azione</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {externalEvents.map((ev) => {
                    const meta = OTA_PROVIDER_META[ev.provider];
                    const nights = calculateBookingNights(ev.checkIn, ev.checkOut);
                    const hasConflict = conflicts.some(
                      (c) => c.sourceAId === ev.id || c.sourceBId === ev.id
                    );

                    return (
                      <tr
                        key={ev.id}
                        className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                          ev.ignored ? 'opacity-50' : ''
                        }`}
                      >
                        <td className="px-4 py-3.5">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {ev.summary}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                            <span className={`font-semibold ${meta.accentText}`}>{meta.label}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{ev.uid.slice(0, 22)}</span>
                            {hasConflict && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-red-600 dark:text-red-400 font-semibold">
                                  In conflitto
                                </span>
                              </>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                          {ev.roomId}
                        </td>
                        <td className="px-4 py-3.5 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {ev.checkIn} → {ev.checkOut}{' '}
                          <span className="text-slate-400">({nights}n)</span>
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          {ev.importedAsBookingId ? (
                            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                              Importata in PMS
                            </span>
                          ) : ev.ignored ? (
                            <span className="text-slate-400">Archiviata</span>
                          ) : (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={hasConflict}
                                onClick={() => onImportExternalBooking(ev)}
                                title={
                                  hasConflict
                                    ? 'Risolvi prima il conflitto di overbooking'
                                    : 'Crea prenotazione nel PMS'
                                }
                                className="px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-md disabled:opacity-40 transition-colors"
                              >
                                Importa in PMS
                              </button>
                              <button
                                type="button"
                                onClick={() => handleIgnoreConflictEvent(ev.id)}
                                className="px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700 rounded-md"
                              >
                                Ignora
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Sync Audit Log */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Registro Sincronizzazioni
              </h2>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[460px] overflow-y-auto">
              {syncLogs.map((log) => (
                <div key={log.id} className="px-4 py-3.5 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-mono tabular-nums">{log.timestamp}</span>
                    <span
                      className={`font-semibold ${
                        log.status === 'ok'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : log.status === 'conflict'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {log.direction === 'import' ? 'Inbound' : 'Outbound'} · Camera {log.roomId}
                    </span>
                  </div>
                  <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                    {log.summary}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* RFC 5545 Live Preview Modal */}
      {previewIcsRoomId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewIcsRoomId(null)}
        >
          <div
            className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarIcon className="w-4 h-4 text-indigo-600" />
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  Anteprima Feed iCal (RFC 5545) — Camera {previewIcsRoomId}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewIcsRoomId(null)}
                aria-label="Chiudi anteprima"
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>
            <pre className="p-5 text-xs font-mono text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 max-h-[60vh] overflow-auto whitespace-pre-wrap">
              {previewIcsString}
            </pre>
            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => handleDownloadRoomIcs(previewIcsRoomId)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg"
              >
                <DownloadIcon className="w-3.5 h-3.5" />
                <span>Scarica .ics</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Connection / Import .ics Modal */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setAddModalOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                Collega Feed OTA o Importa File .ics
              </h3>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                aria-label="Chiudi"
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateConnectionOrImport} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setNewConnMode('url')}
                  className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                    newConnMode === 'url'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  URL HTTPS Live (OTA)
                </button>
                <button
                  type="button"
                  onClick={() => setNewConnMode('raw')}
                  className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                    newConnMode === 'raw'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Carica / Incolla .ics
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Camera
                  </label>
                  <select
                    value={newConnRoomId}
                    onChange={(e) => setNewConnRoomId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.id} · {r.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Portale OTA
                  </label>
                  <select
                    value={newConnProvider}
                    onChange={(e) => setNewConnProvider(e.target.value as OtaChannelProvider)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    {Object.values(OTA_PROVIDER_META).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Etichetta connessione (opzionale)
                </label>
                <input
                  type="text"
                  value={newConnLabel}
                  onChange={(e) => setNewConnLabel(e.target.value)}
                  placeholder={`es. ${OTA_PROVIDER_META[newConnProvider].label} · Camera ${newConnRoomId}`}
                  className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>

              {newConnMode === 'url' ? (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Indirizzo URL iCal (solo HTTPS)
                    </label>
                    <input
                      type="url"
                      required
                      value={newConnUrl}
                      onChange={(e) => setNewConnUrl(e.target.value)}
                      placeholder={OTA_PROVIDER_META[newConnProvider].sampleUrlHint}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Frequenza controllo automatico
                    </label>
                    <select
                      value={newConnInterval}
                      onChange={(e) =>
                        setNewConnInterval(Number(e.target.value) as 15 | 30 | 60 | 0)
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      <option value={15}>Ogni 15 minuti (Consigliato)</option>
                      <option value={30}>Ogni 30 minuti</option>
                      <option value={60}>Ogni 60 minuti</option>
                      <option value={0}>Solo sincronizzazione manuale</option>
                    </select>
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  <label className="flex items-center justify-center gap-2 px-4 py-3 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                    <UploadIcon className="w-4 h-4" />
                    <span>Seleziona un file .ics dal dispositivo</span>
                    <input
                      type="file"
                      accept=".ics,text/calendar"
                      onChange={handleFileUploadIcs}
                      className="hidden"
                    />
                  </label>
                  <textarea
                    rows={5}
                    value={newConnRawIcs}
                    onChange={(e) => setNewConnRawIcs(e.target.value)}
                    placeholder="Oppure incolla qui il contenuto BEGIN:VCALENDAR ... END:VCALENDAR"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={importingCustom}
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg disabled:opacity-60"
                >
                  {importingCustom ? 'Importazione...' : 'Salva e Sincronizza'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ChannelManagerICal;
