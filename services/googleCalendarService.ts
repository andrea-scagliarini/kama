import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';
import {
  Booking,
  GoogleCalendarEventItem,
  GoogleCalendarSummary,
  Guest,
  Room,
} from '../types';

export const SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
];

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
SCOPES.forEach((scope) => provider.addScope(scope));

let isSigningIn = false;
// In-memory cache ONLY (never localStorage or sessionStorage)
let cachedAccessToken: string | null = null;

export const initGoogleCalendarAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
};

export const googleCalendarSignIn = async (): Promise<{
  user: User;
  accessToken: string;
}> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'Token di accesso Google Calendar non ricevuto. Verifica le autorizzazioni popup.'
      );
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getGoogleCalendarAccessToken = (): string | null => cachedAccessToken;

export const googleCalendarLogout = async (): Promise<void> => {
  await auth.signOut();
  cachedAccessToken = null;
};

interface RawCalendarListResponse {
  items?: {
    id: string;
    summary?: string;
    primary?: boolean;
    accessRole?: string;
    backgroundColor?: string;
  }[];
  error?: { message?: string };
}

interface RawCalendarEventsResponse {
  items?: {
    id: string;
    summary?: string;
    description?: string;
    location?: string;
    htmlLink?: string;
    start?: { date?: string; dateTime?: string };
    end?: { date?: string; dateTime?: string };
    extendedProperties?: { private?: { bebBookingId?: string } };
  }[];
  error?: { message?: string };
}

export const listUserCalendars = async (
  accessToken: string
): Promise<GoogleCalendarSummary[]> => {
  const res = await fetch(
    'https://www.googleapis.com/calendar/v3/users/me/calendarList',
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  const data = (await res.json()) as RawCalendarListResponse;
  if (!res.ok) {
    throw new Error(
      data.error?.message || 'Impossibile caricare i calendari Google.'
    );
  }
  return (data.items ?? []).map((item) => ({
    id: item.id,
    summary: item.summary || item.id,
    primary: item.primary,
    accessRole: item.accessRole,
    backgroundColor: item.backgroundColor,
  }));
};

export const listCalendarEvents = async (
  accessToken: string,
  calendarId: string,
  timeMinIso: string,
  timeMaxIso: string
): Promise<GoogleCalendarEventItem[]> => {
  const params = new URLSearchParams({
    timeMin: timeMinIso,
    timeMax: timeMaxIso,
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '100',
  });
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  const data = (await res.json()) as RawCalendarEventsResponse;
  if (!res.ok) {
    throw new Error(
      data.error?.message || 'Impossibile leggere gli eventi dal calendario.'
    );
  }
  return (data.items ?? []).map((ev) => {
    const startRaw = ev.start?.date || ev.start?.dateTime || '';
    const endRaw = ev.end?.date || ev.end?.dateTime || '';
    return {
      id: ev.id,
      summary: ev.summary || '(Senza titolo)',
      description: ev.description,
      location: ev.location,
      htmlLink: ev.htmlLink,
      startDate: startRaw.slice(0, 10),
      endDate: endRaw.slice(0, 10),
      isAllDay: Boolean(ev.start?.date),
      linkedBookingId: ev.extendedProperties?.private?.bebBookingId,
    };
  });
};

const buildBookingEventBody = (
  booking: Booking,
  guest: Guest | undefined,
  room: Room | undefined,
  propertyAddress: string
) => {
  const guestName = guest ? `${guest.firstName} ${guest.lastName}` : 'Ospite';
  const roomLabel = room ? `${room.id} · ${room.name}` : `Camera ${booking.roomId}`;
  return {
    summary: `Soggiorno ${guestName} — ${roomLabel}`,
    location: propertyAddress,
    description: [
      `Prenotazione ID: ${booking.id}`,
      `Ospite: ${guestName}`,
      guest?.phone ? `Telefono: ${guest.phone}` : '',
      guest?.email ? `Email: ${guest.email}` : '',
      `Ospiti: ${booking.guestsCount}`,
      `Totale soggiorno: EUR ${booking.totalPrice}`,
      `Stato: ${booking.status}`,
    ]
      .filter(Boolean)
      .join('\n'),
    start: { date: booking.checkIn },
    end: { date: booking.checkOut },
    extendedProperties: {
      private: {
        bebBookingId: booking.id,
      },
    },
  };
};

export const createBookingCalendarEvent = async (
  accessToken: string,
  calendarId: string,
  booking: Booking,
  guest: Guest | undefined,
  room: Room | undefined,
  propertyAddress: string
): Promise<GoogleCalendarEventItem> => {
  const body = buildBookingEventBody(booking, guest, room, propertyAddress);
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    }
  );
  const ev = await res.json();
  if (!res.ok) {
    throw new Error(
      ev.error?.message || 'Errore nella creazione evento su Google Calendar.'
    );
  }
  return {
    id: ev.id,
    summary: ev.summary || body.summary,
    description: ev.description,
    location: ev.location,
    htmlLink: ev.htmlLink,
    startDate: (ev.start?.date || booking.checkIn).slice(0, 10),
    endDate: (ev.end?.date || booking.checkOut).slice(0, 10),
    isAllDay: true,
    linkedBookingId: booking.id,
  };
};

export const updateBookingCalendarEvent = async (
  accessToken: string,
  calendarId: string,
  eventId: string,
  booking: Booking,
  guest: Guest | undefined,
  room: Room | undefined,
  propertyAddress: string
): Promise<GoogleCalendarEventItem> => {
  const body = buildBookingEventBody(booking, guest, room, propertyAddress);
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    }
  );
  const ev = await res.json();
  if (!res.ok) {
    throw new Error(
      ev.error?.message || 'Errore nell\'aggiornamento evento su Google Calendar.'
    );
  }
  return {
    id: ev.id,
    summary: ev.summary || body.summary,
    description: ev.description,
    location: ev.location,
    htmlLink: ev.htmlLink,
    startDate: (ev.start?.date || booking.checkIn).slice(0, 10),
    endDate: (ev.end?.date || booking.checkOut).slice(0, 10),
    isAllDay: true,
    linkedBookingId: booking.id,
  };
};

export const deleteCalendarEvent = async (
  accessToken: string,
  calendarId: string,
  eventId: string
): Promise<void> => {
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok && res.status !== 204) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      data.error?.message || 'Errore nella rimozione evento da Google Calendar.'
    );
  }
};
