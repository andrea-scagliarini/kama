import { authFetch } from './apiClient';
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
import { calculateBookingNights } from './calendarExportService';

export interface OtaProviderMeta {
  id: OtaChannelProvider;
  label: string;
  shortLabel: string;
  accentText: string;
  barClass: string;
  sampleUrlHint: string;
}

export const OTA_PROVIDER_META: Record<OtaChannelProvider, OtaProviderMeta> = {
  booking: {
    id: 'booking',
    label: 'Booking.com',
    shortLabel: 'Booking',
    accentText: 'text-blue-700 dark:text-blue-300',
    barClass: 'bg-blue-600 text-white',
    sampleUrlHint: 'https://ical.booking.com/v1/export?t=...',
  },
  airbnb: {
    id: 'airbnb',
    label: 'Airbnb',
    shortLabel: 'Airbnb',
    accentText: 'text-rose-700 dark:text-rose-300',
    barClass: 'bg-rose-600 text-white',
    sampleUrlHint: 'https://www.airbnb.it/calendar/ical/123456.ics?s=...',
  },
  vrbo: {
    id: 'vrbo',
    label: 'Vrbo / HomeAway',
    shortLabel: 'Vrbo',
    accentText: 'text-indigo-700 dark:text-indigo-300',
    barClass: 'bg-indigo-600 text-white',
    sampleUrlHint: 'https://www.vrbo.com/icalendar/abc123.ics',
  },
  expedia: {
    id: 'expedia',
    label: 'Expedia',
    shortLabel: 'Expedia',
    accentText: 'text-amber-700 dark:text-amber-300',
    barClass: 'bg-amber-600 text-white',
    sampleUrlHint: 'https://expediapartnercentral.com/ical/room.ics',
  },
  custom: {
    id: 'custom',
    label: 'Feed iCal Esterno',
    shortLabel: 'iCal',
    accentText: 'text-slate-700 dark:text-slate-300',
    barClass: 'bg-slate-700 text-white',
    sampleUrlHint: 'https://esempio.it/calendari/camera.ics',
  },
};

export const INITIAL_ICAL_CONNECTIONS: ICalFeedConnection[] = [
  {
    id: 'conn-101-booking',
    roomId: '101',
    provider: 'booking',
    label: 'Booking.com · Alba Marina',
    importUrl: 'https://ical.booking.com/v1/export?t=alba-marina-101',
    enabled: true,
    syncIntervalMinutes: 15,
    lastSyncAt: 'Oggi, 08:15',
    lastSyncStatus: 'warning',
    lastSyncMessage: 'Rilevata 1 sovrapposizione con prenotazione diretta',
    importedEventsCount: 2,
  },
  {
    id: 'conn-101-airbnb',
    roomId: '101',
    provider: 'airbnb',
    label: 'Airbnb · Alba Marina',
    importUrl: 'https://www.airbnb.it/calendar/ical/1019283.ics?s=demo',
    enabled: true,
    syncIntervalMinutes: 15,
    lastSyncAt: 'Oggi, 08:15',
    lastSyncStatus: 'ok',
    lastSyncMessage: 'Sincronizzato senza conflitti',
    importedEventsCount: 1,
  },
  {
    id: 'conn-201-booking',
    roomId: '201',
    provider: 'booking',
    label: 'Booking.com · Suite Vento del Sud',
    importUrl: 'https://ical.booking.com/v1/export?t=vento-sud-201',
    enabled: true,
    syncIntervalMinutes: 30,
    lastSyncAt: 'Oggi, 08:00',
    lastSyncStatus: 'ok',
    lastSyncMessage: 'Sincronizzato senza conflitti',
    importedEventsCount: 1,
  },
  {
    id: 'conn-202-vrbo',
    roomId: '202',
    provider: 'vrbo',
    label: 'Vrbo · Family Raggio di Sole',
    importUrl: 'https://www.vrbo.com/icalendar/raggio-sole-202.ics',
    enabled: true,
    syncIntervalMinutes: 30,
    lastSyncAt: 'Oggi, 08:00',
    lastSyncStatus: 'ok',
    lastSyncMessage: 'Sincronizzato senza conflitti',
    importedEventsCount: 1,
  },
  {
    id: 'conn-301-airbnb',
    roomId: '301',
    provider: 'airbnb',
    label: 'Airbnb · Luna Nuova',
    importUrl: 'https://www.airbnb.it/calendar/ical/3018842.ics?s=demo',
    enabled: true,
    syncIntervalMinutes: 15,
    lastSyncAt: 'Oggi, 08:12',
    lastSyncStatus: 'ok',
    lastSyncMessage: 'Sincronizzato senza conflitti',
    importedEventsCount: 1,
  },
];

export const INITIAL_EXTERNAL_ICAL_EVENTS: ExternalICalEvent[] = [
  {
    id: 'ext-bk-101-overlap',
    uid: 'bk-994812@booking.com',
    connectionId: 'conn-101-booking',
    provider: 'booking',
    roomId: '101',
    summary: 'Booking.com — Hans & Petra Weber (2 ospiti)',
    description: 'Prenotazione confermata da Booking.com #BK-994812, pagamento in struttura.',
    checkIn: '2026-12-14',
    checkOut: '2026-12-17',
    importedAt: 'Oggi, 08:15',
  },
  {
    id: 'ext-ab-101-clean',
    uid: 'ab-441092@airbnb.com',
    connectionId: 'conn-101-airbnb',
    provider: 'airbnb',
    roomId: '101',
    summary: 'Airbnb — Claire Laurent',
    description: 'Prenotazione Airbnb confermata, arrivo previsto 15:30.',
    checkIn: '2026-12-19',
    checkOut: '2026-12-22',
    importedAt: 'Oggi, 08:15',
  },
  {
    id: 'ext-bk-201-clean',
    uid: 'bk-778231@booking.com',
    connectionId: 'conn-201-booking',
    provider: 'booking',
    roomId: '201',
    summary: 'Booking.com — James & Sophie Miller',
    description: 'Suite con vista e richiesta late check-out.',
    checkIn: '2026-12-14',
    checkOut: '2026-12-18',
    importedAt: 'Oggi, 08:00',
  },
  {
    id: 'ext-vr-202-clean',
    uid: 'vrbo-31094@vrbo.com',
    connectionId: 'conn-202-vrbo',
    provider: 'vrbo',
    roomId: '202',
    summary: 'Vrbo — Famiglia De Vries (4 ospiti)',
    description: 'Soggiorno pre-natalizio in Puglia.',
    checkIn: '2026-12-19',
    checkOut: '2026-12-23',
    importedAt: 'Oggi, 08:00',
  },
  {
    id: 'ext-ab-301-clean',
    uid: 'ab-559102@airbnb.com',
    connectionId: 'conn-301-airbnb',
    provider: 'airbnb',
    roomId: '301',
    summary: 'Airbnb — Mateo & Lucia Alvarez',
    description: 'Coppia da Madrid, richiesta parcheggio.',
    checkIn: '2026-12-11',
    checkOut: '2026-12-14',
    importedAt: 'Oggi, 08:12',
  },
];

export const INITIAL_SYNC_LOGS: ChannelSyncLogEntry[] = [
  {
    id: 'slog-1',
    timestamp: 'Oggi, 08:15',
    roomId: '101',
    provider: 'booking',
    direction: 'import',
    status: 'conflict',
    summary: 'Importati 2 eventi da Booking.com — rilevato conflitto 14-16 Dic con PMS',
  },
  {
    id: 'slog-2',
    timestamp: 'Oggi, 08:15',
    roomId: '101',
    provider: 'airbnb',
    direction: 'import',
    status: 'ok',
    summary: 'Importato 1 evento da Airbnb · nessun conflitto',
  },
  {
    id: 'slog-3',
    timestamp: 'Oggi, 08:12',
    roomId: '301',
    provider: 'export',
    direction: 'export',
    status: 'ok',
    summary: 'Feed live .ics pubblicato per Booking.com e Airbnb',
  },
];

export interface OverlapWindow {
  start: string;
  end: string;
  nights: number;
}

export function computeDateOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string
): OverlapWindow | null {
  if (startA < endB && startB < endA) {
    const start = startA > startB ? startA : startB;
    const end = endA < endB ? endA : endB;
    if (start < end) {
      return {
        start,
        end,
        nights: calculateBookingNights(start, end),
      };
    }
  }
  return null;
}

export function findFreeRoomsForRange(
  checkIn: string,
  checkOut: string,
  rooms: Room[],
  bookings: Booking[],
  externalEvents: ExternalICalEvent[],
  excludeRoomId?: string
): string[] {
  const activeBookings = bookings.filter((b) => b.status !== 'cancelled');
  const activeExternal = externalEvents.filter(
    (e) => !e.ignored && !e.importedAsBookingId
  );

  return rooms
    .filter((room) => {
      if (excludeRoomId && room.id === excludeRoomId) return false;
      if (room.status === 'maintenance') return false;

      const hasPmsConflict = activeBookings.some(
        (b) =>
          b.roomId === room.id &&
          computeDateOverlap(b.checkIn, b.checkOut, checkIn, checkOut) !== null
      );
      if (hasPmsConflict) return false;

      const hasOtaConflict = activeExternal.some(
        (ev) =>
          ev.roomId === room.id &&
          computeDateOverlap(ev.checkIn, ev.checkOut, checkIn, checkOut) !== null
      );
      return !hasOtaConflict;
    })
    .map((r) => r.id);
}

export function detectOverbookingConflicts(
  rooms: Room[],
  bookings: Booking[],
  guests: Guest[],
  externalEvents: ExternalICalEvent[]
): OverbookingConflict[] {
  const conflicts: OverbookingConflict[] = [];
  const activeBookings = bookings.filter((b) => b.status !== 'cancelled');
  const activeExternal = externalEvents.filter(
    (e) => !e.ignored && !e.importedAsBookingId
  );

  const guestNameById = new Map(
    guests.map((g) => [g.id, `${g.firstName} ${g.lastName}`])
  );

  for (const room of rooms) {
    const roomBookings = activeBookings.filter((b) => b.roomId === room.id);
    const roomEvents = activeExternal.filter((e) => e.roomId === room.id);

    // 1. PMS vs PMS double booking
    for (let i = 0; i < roomBookings.length; i++) {
      for (let j = i + 1; j < roomBookings.length; j++) {
        const a = roomBookings[i];
        const b = roomBookings[j];
        const overlap = computeDateOverlap(a.checkIn, a.checkOut, b.checkIn, b.checkOut);
        if (overlap) {
          conflicts.push({
            id: `conf-pms-${a.id}-${b.id}`,
            roomId: room.id,
            severity: 'critical',
            kind: 'pms-vs-pms',
            overlapStart: overlap.start,
            overlapEnd: overlap.end,
            overlapNights: overlap.nights,
            sourceALabel: guestNameById.get(a.guestId) || `Prenotazione ${a.id}`,
            sourceAChannel: 'PMS Diretto',
            sourceAId: a.id,
            sourceAType: 'pms',
            sourceBLabel: guestNameById.get(b.guestId) || `Prenotazione ${b.id}`,
            sourceBChannel: 'PMS Diretto',
            sourceBId: b.id,
            sourceBType: 'pms',
            alternativeRoomIds: findFreeRoomsForRange(
              a.checkIn,
              a.checkOut,
              rooms,
              bookings,
              externalEvents,
              room.id
            ),
          });
        }
      }
    }

    // 2. PMS vs External OTA iCal
    for (const b of roomBookings) {
      for (const ev of roomEvents) {
        const overlap = computeDateOverlap(b.checkIn, b.checkOut, ev.checkIn, ev.checkOut);
        if (overlap) {
          conflicts.push({
            id: `conf-pms-ota-${b.id}-${ev.id}`,
            roomId: room.id,
            severity: 'critical',
            kind: 'pms-vs-ota',
            overlapStart: overlap.start,
            overlapEnd: overlap.end,
            overlapNights: overlap.nights,
            sourceALabel: guestNameById.get(b.guestId) || `Prenotazione ${b.id}`,
            sourceAChannel: 'PMS Diretto',
            sourceAId: b.id,
            sourceAType: 'pms',
            sourceBLabel: ev.summary,
            sourceBChannel: OTA_PROVIDER_META[ev.provider].label,
            sourceBId: ev.id,
            sourceBType: 'ota',
            alternativeRoomIds: findFreeRoomsForRange(
              b.checkIn,
              b.checkOut,
              rooms,
              bookings,
              externalEvents,
              room.id
            ),
          });
        }
      }
    }

    // 3. External OTA vs External OTA
    for (let i = 0; i < roomEvents.length; i++) {
      for (let j = i + 1; j < roomEvents.length; j++) {
        const a = roomEvents[i];
        const b = roomEvents[j];
        const overlap = computeDateOverlap(a.checkIn, a.checkOut, b.checkIn, b.checkOut);
        if (overlap) {
          conflicts.push({
            id: `conf-ota-${a.id}-${b.id}`,
            roomId: room.id,
            severity: 'critical',
            kind: 'ota-vs-ota',
            overlapStart: overlap.start,
            overlapEnd: overlap.end,
            overlapNights: overlap.nights,
            sourceALabel: a.summary,
            sourceAChannel: OTA_PROVIDER_META[a.provider].label,
            sourceAId: a.id,
            sourceAType: 'ota',
            sourceBLabel: b.summary,
            sourceBChannel: OTA_PROVIDER_META[b.provider].label,
            sourceBId: b.id,
            sourceBType: 'ota',
            alternativeRoomIds: findFreeRoomsForRange(
              a.checkIn,
              a.checkOut,
              rooms,
              bookings,
              externalEvents,
              room.id
            ),
          });
        }
      }
    }
  }

  return conflicts.sort((x, y) => x.overlapStart.localeCompare(y.overlapStart));
}

export async function fetchICalFeedInfo(): Promise<{
  token: string;
  publishedRooms: { roomId: string; updatedAt: string; eventCount: number; feedPath: string }[];
}> {
  const res = await authFetch('/api/ical/feed-info');
  if (!res.ok) {
    throw new Error('Impossibile leggere lo stato dei feed iCal dal server.');
  }
  return res.json();
}

export async function publishRoomICalToServer(
  roomId: string,
  icsContent: string,
  eventCount: number
): Promise<{ ok: boolean; feedPath: string; updatedAt: string }> {
  const res = await authFetch('/api/ical/publish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ roomId, icsContent, eventCount }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Errore nella pubblicazione del feed iCal.');
  }
  return data;
}

export async function fetchExternalICalViaProxy(params: {
  url?: string;
  rawIcs?: string;
}): Promise<{
  events: {
    uid: string;
    summary: string;
    description: string;
    checkIn: string;
    checkOut: string;
  }[];
  fetchedAt: string;
}> {
  const res = await authFetch('/api/ical/fetch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Impossibile sincronizzare il calendario iCal esterno.');
  }
  return { events: data.events || [], fetchedAt: data.fetchedAt };
}

export function buildSampleConflictIcs(roomId: string, checkIn: string, checkOut: string): string {
  const start = checkIn.replace(/-/g, '');
  const end = checkOut.replace(/-/g, '');
  const now = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Airbnb Inc//Hosting Calendar 1.0//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:sim-ota-${roomId}-${Date.now()}@airbnb.com`,
    `DTSTAMP:${now}`,
    `DTSTART;VALUE=DATE:${start}`,
    `DTEND;VALUE=DATE:${end}`,
    `SUMMARY:Airbnb — Prenotazione Last Minute (Camera ${roomId})`,
    'DESCRIPTION:Prenotazione simulata per test rilevamento overbooking bidirezionale.',
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}
