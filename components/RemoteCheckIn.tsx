import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  INITIAL_REMOTE_CHECKIN_CONFIG,
  INITIAL_ROOM_LOCKS,
} from '../constants';
import {
  Booking,
  Guest,
  GuestCheckInState,
  RemoteCheckInConfig,
  Room,
  RoomLockConfig,
} from '../types';
import {
  CheckIcon,
  CloseIcon,
  CopyIcon,
  DownloadIcon,
  KeyIcon,
  QrCodeIcon,
} from './Icons';

interface RemoteCheckInProps {
  rooms: Room[];
  bookings: Booking[];
  guests: Guest[];
  onNotify: (message: string) => void;
  onQrGenerated?: (label: string) => void;
}

const ACCESS_TYPE_LABELS: Record<RoomLockConfig['accessType'], string> = {
  keypad: 'Tastierino PIN',
  keybox: 'Keybox Smart',
  'smart-link': 'Link + PIN',
};

const generateRandomPin = (): string =>
  String(Math.floor(1000 + Math.random() * 9000));

const RemoteCheckIn: React.FC<RemoteCheckInProps> = ({
  rooms,
  bookings,
  guests,
  onNotify,
  onQrGenerated,
}) => {
  const [config, setConfig] = useState<RemoteCheckInConfig>(
    INITIAL_REMOTE_CHECKIN_CONFIG
  );
  const [locks, setLocks] = useState<RoomLockConfig[]>(INITIAL_ROOM_LOCKS);
  const [guestStates, setGuestStates] = useState<Record<string, GuestCheckInState>>(
    () => {
      const initial: Record<string, GuestCheckInState> = {};
      bookings.forEach((b, idx) => {
        const lock = INITIAL_ROOM_LOCKS.find((l) => l.roomId === b.roomId);
        initial[b.id] = {
          bookingId: b.id,
          idVerified: b.status === 'checked-in' || idx === 1,
          instructionsSent: b.status === 'checked-in',
          customPin: lock?.activePin ?? generateRandomPin(),
        };
      });
      return initial;
    }
  );
  const [previewBookingId, setPreviewBookingId] = useState<string | null>(null);

  // QR Modal state: bookingId or 'property' for general property/Wi-Fi QR
  const [qrTarget, setQrTarget] = useState<string | null>(null);
  const [qrMode, setQrMode] = useState<'pass' | 'wifi'>('pass');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const upcomingArrivals = useMemo(
    () =>
      bookings.filter(
        (b) =>
          b.status === 'confirmed' ||
          b.status === 'pending' ||
          b.status === 'checked-in'
      ),
    [bookings]
  );

  const getGuest = (id: string) => guests.find((g) => g.id === id);
  const getRoom = (id: string) => rooms.find((r) => r.id === id);

  const getCheckInState = (booking: Booking): GuestCheckInState => {
    const existing = guestStates[booking.id];
    if (existing) return existing;
    const lock = locks.find((l) => l.roomId === booking.roomId);
    return {
      bookingId: booking.id,
      idVerified: booking.status === 'checked-in',
      instructionsSent: booking.status === 'checked-in',
      customPin: lock?.activePin ?? '4821',
    };
  };

  const buildGuestMessage = (booking: Booking): string => {
    const guest = getGuest(booking.guestId);
    const room = getRoom(booking.roomId);
    const st = getCheckInState(booking);
    return [
      `Gentile ${guest ? `${guest.firstName} ${guest.lastName}` : 'Ospite'},`,
      `ecco le istruzioni per il Suo self check-in presso la nostra struttura:`,
      ``,
      `• Camera: ${room ? `${room.id} - ${room.name}` : booking.roomId}`,
      `• Check-in: ${booking.checkIn} (dalle ${config.checkInFrom} alle ${config.checkInTo})`,
      `• Check-out: ${booking.checkOut} (entro le ${config.checkOutBy})`,
      `• Codice cancello esterno: ${config.gateCode}`,
      `• Codice portone ingresso: ${config.mainDoorCode}`,
      `• PIN accesso camera: ${st.customPin}`,
      `• Wi-Fi: ${config.wifiSsid} | Password: ${config.wifiPassword}`,
      `• Colazione servita dalle ${config.breakfastHours}`,
      ``,
      `Le auguriamo un piacevole soggiorno!`,
    ].join('\n');
  };

  const qrBooking =
    qrTarget && qrTarget !== 'property'
      ? bookings.find((b) => b.id === qrTarget) ?? null
      : null;

  const qrPayload = useMemo(() => {
    if (!qrTarget) return '';
    if (qrMode === 'wifi') {
      return `WIFI:T:WPA;S:${config.wifiSsid};P:${config.wifiPassword};;`;
    }
    if (qrBooking) {
      const guest = getGuest(qrBooking.guestId);
      const room = getRoom(qrBooking.roomId);
      const st = getCheckInState(qrBooking);
      return [
        `CHECK-IN PASS | B&B MANAGER PRO`,
        `Ospite: ${guest ? `${guest.firstName} ${guest.lastName}` : 'Ospite'}`,
        `Camera: ${room ? `${room.id} ${room.name}` : qrBooking.roomId}`,
        `Arrivo: ${qrBooking.checkIn} (${config.checkInFrom})`,
        `Partenza: ${qrBooking.checkOut} (${config.checkOutBy})`,
        `Cancello: ${config.gateCode} | Portone: ${config.mainDoorCode}`,
        `PIN Camera: ${st.customPin}`,
        `Wi-Fi: ${config.wifiSsid} / ${config.wifiPassword}`,
      ].join('\n');
    }
    return [
      `SELF CHECK-IN STRUTTURA | B&B MANAGER PRO`,
      `Check-in: ${config.checkInFrom}-${config.checkInTo} | Check-out: ${config.checkOutBy}`,
      `Cancello: ${config.gateCode} | Portone: ${config.mainDoorCode}`,
      `Wi-Fi: ${config.wifiSsid} / ${config.wifiPassword}`,
      `Colazione: ${config.breakfastHours}`,
    ].join('\n');
  }, [qrTarget, qrMode, qrBooking, config, guestStates, locks]);

  useEffect(() => {
    if (!qrPayload) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(qrPayload, {
      width: 280,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });

    return () => {
      cancelled = true;
    };
  }, [qrPayload]);

  const handleOpenQrModal = (target: string, mode: 'pass' | 'wifi' = 'pass') => {
    setQrTarget(target);
    setQrMode(mode);
    if (target === 'property') {
      onQrGenerated?.('QR Check-in Struttura');
    } else {
      const b = bookings.find((bk) => bk.id === target);
      const g = b ? getGuest(b.guestId) : undefined;
      onQrGenerated?.(
        g ? `QR Pass ${g.firstName} ${g.lastName}` : 'QR Pass Ospite'
      );
    }
  };

  const handleDownloadQrPng = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    const suffix = qrBooking
      ? `camera-${qrBooking.roomId}`
      : qrMode === 'wifi'
        ? 'wifi'
        : 'struttura';
    link.href = qrDataUrl;
    link.download = `qr-checkin-${suffix}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onNotify('Codice QR scaricato in formato PNG');
  };

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    onNotify('Configurazione check-in remoto salvata');
  };

  const handleRegenerateLockPin = (roomId: string) => {
    const newPin = generateRandomPin();
    setLocks((prev) =>
      prev.map((l) => (l.roomId === roomId ? { ...l, activePin: newPin } : l))
    );
    const roomName = getRoom(roomId)?.name ?? roomId;
    onNotify(`Nuovo PIN generato per ${roomName}: ${newPin}`);
  };

  const handleToggleLockAccessType = (
    roomId: string,
    accessType: RoomLockConfig['accessType']
  ) => {
    setLocks((prev) =>
      prev.map((l) => (l.roomId === roomId ? { ...l, accessType } : l))
    );
  };

  const handleToggleIdVerified = (booking: Booking) => {
    const cur = getCheckInState(booking);
    setGuestStates((prev) => ({
      ...prev,
      [booking.id]: { ...cur, idVerified: !cur.idVerified },
    }));
  };

  const handleMarkSent = (booking: Booking) => {
    const cur = getCheckInState(booking);
    setGuestStates((prev) => ({
      ...prev,
      [booking.id]: { ...cur, instructionsSent: true },
    }));
    const guest = getGuest(booking.guestId);
    onNotify(
      `Istruzioni segnate come inviate a ${guest ? `${guest.firstName} ${guest.lastName}` : 'ospite'}`
    );
  };

  const handleCopyInstructions = async (booking: Booking) => {
    await navigator.clipboard.writeText(buildGuestMessage(booking));
    handleMarkSent(booking);
  };

  const previewBooking = previewBookingId
    ? bookings.find((b) => b.id === previewBookingId) ?? null
    : null;

  return (
    <div className="space-y-6 animate-view-enter">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Configura Check-in Remoto
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Codici d&apos;accesso, serrature smart, generazione QR Check-in e pass digitali ospiti
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {locks.filter((l) => l.online).length}/{locks.length} serrature online
          </span>
          <button
            type="button"
            onClick={() => handleOpenQrModal('property', 'pass')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <QrCodeIcon className="w-3.5 h-3.5" />
            Genera QR Struttura / Wi-Fi
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* General Access & Automation Config */}
        <form
          onSubmit={handleSaveConfig}
          className="xl:col-span-5 bg-white p-6 rounded-xl border border-slate-200 space-y-5"
        >
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Accessi Generali e Regole
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Parametri inclusi nei messaggi di benvenuto e nei codici QR
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Codice Cancello
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={config.gateCode}
                  onChange={(e) =>
                    setConfig({ ...config, gateCode: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    setConfig({ ...config, gateCode: `${generateRandomPin()}#` })
                  }
                  className="px-2.5 py-2 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors shrink-0"
                >
                  Nuovo
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Codice Portone
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={config.mainDoorCode}
                  onChange={(e) =>
                    setConfig({ ...config, mainDoorCode: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    setConfig({
                      ...config,
                      mainDoorCode: `${generateRandomPin()}*`,
                    })
                  }
                  className="px-2.5 py-2 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors shrink-0"
                >
                  Nuovo
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Check-in da
              </label>
              <input
                type="time"
                value={config.checkInFrom}
                onChange={(e) =>
                  setConfig({ ...config, checkInFrom: e.target.value })
                }
                className="w-full px-2.5 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Check-in a
              </label>
              <input
                type="time"
                value={config.checkInTo}
                onChange={(e) =>
                  setConfig({ ...config, checkInTo: e.target.value })
                }
                className="w-full px-2.5 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Check-out
              </label>
              <input
                type="time"
                value={config.checkOutBy}
                onChange={(e) =>
                  setConfig({ ...config, checkOutBy: e.target.value })
                }
                className="w-full px-2.5 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Rete Wi-Fi Ospiti
              </label>
              <input
                type="text"
                value={config.wifiSsid}
                onChange={(e) =>
                  setConfig({ ...config, wifiSsid: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Password Wi-Fi
              </label>
              <input
                type="text"
                value={config.wifiPassword}
                onChange={(e) =>
                  setConfig({ ...config, wifiPassword: e.target.value })
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-3">
            <label className="flex items-start justify-between gap-3 text-xs cursor-pointer">
              <div>
                <div className="font-semibold text-slate-800">
                  Invio automatico 24h prima
                </div>
                <div className="text-slate-500">
                  Prepara il messaggio di self check-in il giorno precedente l&apos;arrivo
                </div>
              </div>
              <input
                type="checkbox"
                checked={config.autoSend24h}
                onChange={(e) =>
                  setConfig({ ...config, autoSend24h: e.target.checked })
                }
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
            </label>

            <label className="flex items-start justify-between gap-3 text-xs cursor-pointer">
              <div>
                <div className="font-semibold text-slate-800">
                  Verifica documento obbligatoria
                </div>
                <div className="text-slate-500">
                  Sblocca PIN e QR camera solo dopo controllo dati Alloggiati Web
                </div>
              </div>
              <input
                type="checkbox"
                checked={config.requireIdVerification}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    requireIdVerification: e.target.checked,
                  })
                }
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
            </label>

            <label className="flex items-start justify-between gap-3 text-xs cursor-pointer">
              <div>
                <div className="font-semibold text-slate-800">
                  PIN univoco per prenotazione
                </div>
                <div className="text-slate-500">
                  Rigenera un codice temporaneo ad ogni nuovo soggiorno
                </div>
              </div>
              <input
                type="checkbox"
                checked={config.uniquePinPerBooking}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    uniquePinPerBooking: e.target.checked,
                  })
                }
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
            </label>
          </div>

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors"
          >
            <CheckIcon className="w-3.5 h-3.5" />
            Salva Configurazione
          </button>
        </form>

        {/* Smart Locks Status Table */}
        <section className="xl:col-span-7 bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h3 className="font-display text-base font-bold text-slate-900">
              Serrature Smart e Codici Camere
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Gestione dispositivi di accesso, modalità apertura e livello batteria
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr className="text-xs font-semibold text-slate-600">
                  <th className="px-5 py-3">Camera</th>
                  <th className="px-5 py-3">Modalità</th>
                  <th className="px-5 py-3">PIN Attivo</th>
                  <th className="px-5 py-3 text-right">Batteria</th>
                  <th className="px-5 py-3 text-right">Azioni</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {locks.map((lock) => {
                  const room = getRoom(lock.roomId);
                  const lowBattery = lock.batteryLevel < 40;
                  return (
                    <tr key={lock.roomId} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-5 py-3.5">
                        <div className="font-semibold text-slate-900">
                          {lock.roomId} · {room?.name ?? ''}
                        </div>
                        <div className="text-xs text-slate-500">{lock.lockModel}</div>
                      </td>
                      <td className="px-5 py-3.5">
                        <select
                          aria-label={`Modalità accesso ${room?.name ?? lock.roomId}`}
                          value={lock.accessType}
                          onChange={(e) =>
                            handleToggleLockAccessType(
                              lock.roomId,
                              e.target.value as RoomLockConfig['accessType']
                            )
                          }
                          className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:border-indigo-500 focus:outline-none"
                        >
                          {Object.entries(ACCESS_TYPE_LABELS).map(([val, lbl]) => (
                            <option key={val} value={val}>
                              {lbl}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-5 py-3.5 font-mono tabular-nums font-semibold text-indigo-700">
                        {lock.activePin}
                      </td>
                      <td
                        className={`px-5 py-3.5 text-right font-mono tabular-nums text-xs font-semibold ${
                          lowBattery ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {lock.batteryLevel}%{lowBattery ? ' (Bassa)' : ''}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleRegenerateLockPin(lock.roomId)}
                          className="px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors whitespace-nowrap"
                        >
                          Rigenera PIN
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Guest Self Check-in Queue */}
      <section aria-label="Invio codici agli ospiti" className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Coda Self Check-in Ospiti
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Verifica documenti, generazione QR Check-in individuale e copia istruzioni
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr className="text-xs font-semibold text-slate-600">
                <th className="px-6 py-3">Ospite</th>
                <th className="px-6 py-3">Camera</th>
                <th className="px-6 py-3">Arrivo</th>
                <th className="px-6 py-3">PIN Soggiorno</th>
                <th className="px-6 py-3">Documento</th>
                <th className="px-6 py-3">Invio</th>
                <th className="px-6 py-3 text-right">Azioni</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {upcomingArrivals.map((booking) => {
                const guest = getGuest(booking.guestId);
                const room = getRoom(booking.roomId);
                const st = getCheckInState(booking);
                const blockedById =
                  config.requireIdVerification && !st.idVerified;

                return (
                  <tr key={booking.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-6 py-3.5">
                      <div className="font-semibold text-slate-900">
                        {guest ? `${guest.firstName} ${guest.lastName}` : 'Ospite'}
                      </div>
                      <div className="text-xs text-slate-500">{guest?.email}</div>
                    </td>
                    <td className="px-6 py-3.5 text-slate-700 whitespace-nowrap">
                      {booking.roomId} · {room?.name ?? ''}
                    </td>
                    <td className="px-6 py-3.5 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                      {booking.checkIn}
                    </td>
                    <td className="px-6 py-3.5 font-mono tabular-nums font-semibold text-slate-900">
                      {blockedById ? 'Bloccato' : st.customPin}
                    </td>
                    <td className="px-6 py-3.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleToggleIdVerified(booking)}
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                          st.idVerified ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            st.idVerified ? 'bg-emerald-600' : 'bg-amber-600'
                          }`}
                          aria-hidden="true"
                        />
                        {st.idVerified ? 'Verificato' : 'Verifica doc'}
                      </button>
                    </td>
                    <td className="px-6 py-3.5 whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold ${
                          st.instructionsSent ? 'text-indigo-700' : 'text-slate-500'
                        }`}
                      >
                        {st.instructionsSent ? 'Inviato' : 'Da inviare'}
                      </span>
                    </td>
                    <td className="px-6 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          disabled={blockedById}
                          onClick={() => handleOpenQrModal(booking.id, 'pass')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          <QrCodeIcon className="w-3.5 h-3.5" />
                          Genera QR
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewBookingId(booking.id)}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
                        >
                          Anteprima
                        </button>
                        <button
                          type="button"
                          disabled={blockedById}
                          onClick={() => handleCopyInstructions(booking)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          <CopyIcon className="w-3.5 h-3.5" />
                          Copia
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Guest Digital Pass Preview Modal */}
      {previewBooking && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="checkin-preview-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md animate-modal-in overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyIcon className="w-4 h-4 text-indigo-600" />
                <h3
                  id="checkin-preview-title"
                  className="font-display text-base font-bold text-slate-900"
                >
                  Anteprima Pass Ospite
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewBookingId(null)}
                aria-label="Chiudi anteprima"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-4">
                {buildGuestMessage(previewBooking)}
              </pre>

              <div className="flex justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const id = previewBooking.id;
                    setPreviewBookingId(null);
                    handleOpenQrModal(id, 'pass');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  <QrCodeIcon className="w-3.5 h-3.5" />
                  Apri QR Pass
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewBookingId(null)}
                    className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
                  >
                    Chiudi
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleCopyInstructions(previewBooking);
                      setPreviewBookingId(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors"
                  >
                    <CopyIcon className="w-3.5 h-3.5" />
                    Copia e Invia
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* QR Code Generator Modal */}
      {qrTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="qr-checkin-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md animate-modal-in overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <QrCodeIcon className="w-4 h-4 text-indigo-600" />
                <h3
                  id="qr-checkin-title"
                  className="font-display text-base font-bold text-slate-900"
                >
                  {qrBooking
                    ? `QR Check-in · Camera ${qrBooking.roomId}`
                    : 'QR Check-in Struttura'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setQrTarget(null)}
                aria-label="Chiudi finestra QR"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {/* QR Mode Switcher */}
              <div
                role="group"
                aria-label="Modalità codice QR"
                className="inline-flex w-full p-1 bg-slate-100 rounded-lg border border-slate-200/80"
              >
                <button
                  type="button"
                  onClick={() => setQrMode('pass')}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    qrMode === 'pass'
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Pass Check-in Completo
                </button>
                <button
                  type="button"
                  onClick={() => setQrMode('wifi')}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    qrMode === 'wifi'
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Accesso Rapido Wi-Fi
                </button>
              </div>

              {/* Generated QR Display */}
              <div className="flex flex-col items-center justify-center p-5 bg-slate-50 border border-slate-200 rounded-xl">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="Codice QR Check-in scansionabile"
                    className="w-56 h-56 rounded-lg bg-white p-2 border border-slate-200 shadow-xs"
                  />
                ) : (
                  <div className="w-56 h-56 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-xs text-slate-400">
                    Generazione QR...
                  </div>
                )}

                <div className="mt-4 text-center space-y-1">
                  {qrMode === 'wifi' ? (
                    <>
                      <div className="text-xs font-semibold text-slate-900">
                        Rete: {config.wifiSsid}
                      </div>
                      <div className="text-xs font-mono text-slate-600">
                        Password: {config.wifiPassword}
                      </div>
                    </>
                  ) : qrBooking ? (
                    <>
                      <div className="text-xs font-semibold text-slate-900">
                        {(() => {
                          const g = getGuest(qrBooking.guestId);
                          return g ? `${g.firstName} ${g.lastName}` : 'Ospite';
                        })()}{' '}
                        · {getRoom(qrBooking.roomId)?.name}
                      </div>
                      <div className="text-xs font-mono tabular-nums text-slate-600">
                        {qrBooking.checkIn} → {qrBooking.checkOut} · PIN{' '}
                        {getCheckInState(qrBooking).customPin}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-xs font-semibold text-slate-900">
                        Pass Accoglienza B&amp;B Manager Pro
                      </div>
                      <div className="text-xs font-mono tabular-nums text-slate-600">
                        Cancello {config.gateCode} · Portone {config.mainDoorCode}
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(qrPayload);
                    onNotify('Contenuto del QR copiato negli appunti');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  <CopyIcon className="w-3.5 h-3.5" />
                  Copia Dati
                </button>

                <button
                  type="button"
                  disabled={!qrDataUrl}
                  onClick={handleDownloadQrPng}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors disabled:opacity-50"
                >
                  <DownloadIcon className="w-3.5 h-3.5" />
                  Scarica QR (PNG)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default RemoteCheckIn;
