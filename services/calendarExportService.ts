import { Booking, BookingStatus, Guest, Room } from '../types';

export type CalendarExportFormat = 'ics' | 'csv' | 'json' | 'pdf';
export type CalendarExportScope = 'active-month' | 'filtered' | 'all' | 'date-range';

export interface CalendarExportOptions {
  bookings: Booking[];
  rooms: Room[];
  guests: Guest[];
  propertyName: string;
  propertyAddress: string;
  roomId?: string; // 'all' or specific room id
  includeCancelled?: boolean;
  includeGuestDetails?: boolean;
  calendarName?: string;
}

const STATUS_LABELS_IT: Record<BookingStatus, string> = {
  confirmed: 'Confermata',
  'checked-in': 'Check-in effettuato',
  'checked-out': 'Check-out effettuato',
  pending: 'In attesa di conferma',
  cancelled: 'Annullata',
};

const ICAL_STATUS_MAP: Record<BookingStatus, 'CONFIRMED' | 'TENTATIVE' | 'CANCELLED'> = {
  confirmed: 'CONFIRMED',
  'checked-in': 'CONFIRMED',
  'checked-out': 'CONFIRMED',
  pending: 'TENTATIVE',
  cancelled: 'CANCELLED',
};

export const calculateBookingNights = (checkIn: string, checkOut: string): number => {
  const [sy, sm, sd] = checkIn.split('-').map(Number);
  const [ey, em, ed] = checkOut.split('-').map(Number);
  const startMs = new Date(sy, sm - 1, sd).getTime();
  const endMs = new Date(ey, em - 1, ed).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) return 1;
  return Math.max(1, Math.round((endMs - startMs) / (1000 * 60 * 60 * 24)));
};

const escapeIcalText = (input: string): string =>
  input
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\n|\r/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');

// RFC 5545 line folding at 75 octets
const foldIcalLine = (line: string): string => {
  if (line.length <= 72) return line;
  const chunks: string[] = [];
  let cursor = 0;
  let first = true;
  while (cursor < line.length) {
    const limit = first ? 72 : 71;
    const part = line.slice(cursor, cursor + limit);
    chunks.push(first ? part : ` ${part}`);
    cursor += limit;
    first = false;
  }
  return chunks.join('\r\n');
};

const toIcalDateValue = (isoDate: string): string => isoDate.replace(/-/g, '').slice(0, 8);

const formatUtcTimestamp = (date: Date): string => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(
    date.getUTCDate()
  )}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(
    date.getUTCSeconds()
  )}Z`;
};

export const filterBookingsForExport = (params: {
  allBookings: Booking[];
  filteredBookings: Booking[];
  scope: CalendarExportScope;
  activeYear: number;
  activeMonthIndex: number;
  rangeStart?: string;
  rangeEnd?: string;
  roomId: string;
  includeCancelled: boolean;
}): Booking[] => {
  const {
    allBookings,
    filteredBookings,
    scope,
    activeYear,
    activeMonthIndex,
    rangeStart,
    rangeEnd,
    roomId,
    includeCancelled,
  } = params;

  let base: Booking[] = scope === 'filtered' ? [...filteredBookings] : [...allBookings];

  if (scope === 'active-month') {
    const pad2 = (n: number) => String(n).padStart(2, '0');
    const monthStart = `${activeYear}-${pad2(activeMonthIndex + 1)}-01`;
    const nextMonth = new Date(activeYear, activeMonthIndex + 1, 1);
    const monthEndExclusive = `${nextMonth.getFullYear()}-${pad2(
      nextMonth.getMonth() + 1
    )}-01`;
    base = base.filter((b) => b.checkIn < monthEndExclusive && b.checkOut > monthStart);
  } else if (scope === 'date-range' && rangeStart && rangeEnd) {
    base = base.filter((b) => b.checkIn <= rangeEnd && b.checkOut >= rangeStart);
  }

  if (roomId && roomId !== 'all') {
    base = base.filter((b) => b.roomId === roomId);
  }

  if (!includeCancelled) {
    base = base.filter((b) => b.status !== 'cancelled');
  }

  return base.sort((a, b) => a.checkIn.localeCompare(b.checkIn));
};

export const buildICalendarString = (options: CalendarExportOptions): string => {
  const {
    bookings,
    rooms,
    guests,
    propertyName,
    propertyAddress,
    roomId = 'all',
    includeCancelled = false,
    includeGuestDetails = true,
    calendarName,
  } = options;

  const targetRoom = roomId !== 'all' ? rooms.find((r) => r.id === roomId) : null;
  const calTitle =
    calendarName ||
    (targetRoom
      ? `${propertyName} - Camera ${targetRoom.id} ${targetRoom.name}`
      : `${propertyName} - Calendario Prenotazioni`);

  const nowStamp = formatUtcTimestamp(new Date());
  const selected = bookings.filter((b) => {
    if (roomId !== 'all' && b.roomId !== roomId) return false;
    if (!includeCancelled && b.status === 'cancelled') return false;
    return true;
  });

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//B&B Manager Pro//Calendar Export 1.0//IT',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcalText(calTitle)}`,
    'X-WR-TIMEZONE:Europe/Rome',
  ];

  selected.forEach((booking) => {
    const room = rooms.find((r) => r.id === booking.roomId);
    const guest = guests.find((g) => g.id === booking.guestId);
    const nights = calculateBookingNights(booking.checkIn, booking.checkOut);
    const roomLabel = room ? `Camera ${room.id} (${room.name})` : `Camera ${booking.roomId}`;
    const guestName = guest ? `${guest.firstName} ${guest.lastName}` : 'Ospite';

    const summary = includeGuestDetails
      ? `${roomLabel} - ${guestName}`
      : `Occupata - ${roomLabel}`;

    const descriptionParts = [
      `Codice prenotazione: ${booking.id}`,
      `Camera: ${roomLabel}`,
      `Stato: ${STATUS_LABELS_IT[booking.status]}`,
      `Soggiorno: ${nights} ${nights === 1 ? 'notte' : 'notti'} (${booking.guestsCount} ${
        booking.guestsCount === 1 ? 'ospite' : 'ospiti'
      })`,
    ];

    if (includeGuestDetails) {
      descriptionParts.push(`Ospite: ${guestName}`);
      if (guest?.phone) descriptionParts.push(`Telefono: ${guest.phone}`);
      if (guest?.email) descriptionParts.push(`Email: ${guest.email}`);
      descriptionParts.push(`Importo concordato: EUR ${booking.totalPrice}`);
    }

    const location = `${propertyName}${propertyAddress ? `, ${propertyAddress}` : ''}`;

    lines.push(
      'BEGIN:VEVENT',
      `UID:booking-${booking.id}@bbmanager.local`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART;VALUE=DATE:${toIcalDateValue(booking.checkIn)}`,
      `DTEND;VALUE=DATE:${toIcalDateValue(booking.checkOut)}`,
      `SUMMARY:${escapeIcalText(summary)}`,
      `DESCRIPTION:${escapeIcalText(descriptionParts.join('\n'))}`,
      `LOCATION:${escapeIcalText(location)}`,
      `STATUS:${ICAL_STATUS_MAP[booking.status]}`,
      'TRANSP:OPAQUE',
      'END:VEVENT'
    );
  });

  lines.push('END:VCALENDAR');
  return lines.map(foldIcalLine).join('\r\n') + '\r\n';
};

const triggerFileDownload = (content: string, mimeType: string, fileName: string) => {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export const downloadICalendarFile = (
  options: CalendarExportOptions,
  fileSuffix?: string
): { count: number; fileName: string; content: string } => {
  const content = buildICalendarString(options);
  const count = (content.match(/BEGIN:VEVENT/g) || []).length;
  const roomSlug =
    options.roomId && options.roomId !== 'all' ? `-camera-${options.roomId}` : '-tutte-camere';
  const suffix = fileSuffix ? `-${fileSuffix}` : `-${new Date().toISOString().slice(0, 10)}`;
  const fileName = `calendario-beb${roomSlug}${suffix}.ics`;
  triggerFileDownload(content, 'text/calendar;charset=utf-8;', fileName);
  return { count, fileName, content };
};

export const downloadCalendarCsvFile = (
  bookings: Booking[],
  rooms: Room[],
  guests: Guest[],
  fileSuffix?: string
): { count: number; fileName: string } => {
  const headers = [
    'ID Prenotazione',
    'Ospite',
    'Email',
    'Telefono',
    'Camera ID',
    'Camera Nome',
    'Tipologia',
    'Check-in',
    'Check-out',
    'Notti',
    'Numero Ospiti',
    'Totale (EUR)',
    'ADR (EUR)',
    'Stato',
  ];

  const escapeCsv = (val: string | number) => {
    const str = String(val);
    if (str.includes(';') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = bookings.map((b) => {
    const g = guests.find((item) => item.id === b.guestId);
    const r = rooms.find((item) => item.id === b.roomId);
    const nights = calculateBookingNights(b.checkIn, b.checkOut);
    const adr = Math.round(b.totalPrice / nights);
    return [
      b.id,
      g ? `${g.firstName} ${g.lastName}` : 'Ospite',
      g?.email ?? '',
      g?.phone ?? '',
      b.roomId,
      r?.name ?? '',
      r?.type ?? '',
      b.checkIn,
      b.checkOut,
      nights,
      b.guestsCount,
      b.totalPrice,
      adr,
      STATUS_LABELS_IT[b.status],
    ].map(escapeCsv);
  });

  const csvContent =
    '\uFEFF' + [headers.map(escapeCsv), ...rows].map((row) => row.join(';')).join('\n');
  const suffix = fileSuffix || new Date().toISOString().slice(0, 10);
  const fileName = `calendario-prenotazioni-${suffix}.csv`;
  triggerFileDownload(csvContent, 'text/csv;charset=utf-8;', fileName);
  return { count: bookings.length, fileName };
};

export const downloadCalendarJsonFile = (
  bookings: Booking[],
  rooms: Room[],
  guests: Guest[],
  propertyName: string,
  fileSuffix?: string
): { count: number; fileName: string } => {
  const payload = {
    exportedAt: new Date().toISOString(),
    propertyName,
    totalBookings: bookings.length,
    totalRevenueEur: bookings
      .filter((b) => b.status !== 'cancelled')
      .reduce((sum, b) => sum + b.totalPrice, 0),
    events: bookings.map((b) => {
      const g = guests.find((item) => item.id === b.guestId);
      const r = rooms.find((item) => item.id === b.roomId);
      const nights = calculateBookingNights(b.checkIn, b.checkOut);
      return {
        id: b.id,
        status: b.status,
        statusLabel: STATUS_LABELS_IT[b.status],
        checkIn: b.checkIn,
        checkOut: b.checkOut,
        nights,
        guestsCount: b.guestsCount,
        totalPriceEur: b.totalPrice,
        room: r
          ? { id: r.id, name: r.name, type: r.type, basePriceEur: r.price }
          : { id: b.roomId },
        guest: g
          ? {
              firstName: g.firstName,
              lastName: g.lastName,
              email: g.email,
              phone: g.phone,
              city: g.city ?? null,
            }
          : null,
      };
    }),
  };

  const suffix = fileSuffix || new Date().toISOString().slice(0, 10);
  const fileName = `calendario-prenotazioni-${suffix}.json`;
  triggerFileDownload(
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8;',
    fileName
  );
  return { count: bookings.length, fileName };
};
