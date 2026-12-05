import React, { useCallback, useMemo, useState } from 'react';
import {
  downloadCalendarCsvFile,
  downloadCalendarJsonFile,
  downloadICalendarFile,
} from '../services/calendarExportService';
import { exportBookingsPlanningPdf } from '../services/pdfReportService';
import {
  Booking,
  BookingStatus,
  Guest,
  MaintenanceTicket,
  Room,
} from '../types';
import BookingCalendar from './BookingCalendar';
import CalendarExportModal from './CalendarExportModal';
import {
  CalendarIcon,
  CloseIcon,
  DownloadIcon,
  ListIcon,
  PlusIcon,
  SearchIcon,
} from './Icons';

interface BookingListProps {
  bookings: Booking[];
  guests: Guest[];
  rooms: Room[];
  maintenanceTickets?: MaintenanceTicket[];
  propertyName?: string;
  propertyAddress?: string;
  onOpenNewBooking: (prefill?: {
    roomId?: string;
    checkIn?: string;
    checkOut?: string;
  }) => void;
  onUpdateBooking: (updated: Booking) => void;
  onNotify: (message: string) => void;
}

const STATUS_META: Record<
  BookingStatus,
  { label: string; dotColor: string; textColor: string }
> = {
  confirmed: { label: 'Confermata', dotColor: 'bg-emerald-600', textColor: 'text-emerald-700' },
  'checked-in': { label: 'Check-in', dotColor: 'bg-indigo-600', textColor: 'text-indigo-700' },
  'checked-out': { label: 'Check-out', dotColor: 'bg-slate-400', textColor: 'text-slate-600' },
  pending: { label: 'In attesa', dotColor: 'bg-amber-600', textColor: 'text-amber-700' },
  cancelled: { label: 'Annullata', dotColor: 'bg-rose-600', textColor: 'text-rose-700' },
};

const calculateNights = (checkIn: string, checkOut: string): number => {
  const [sy, sm, sd] = checkIn.split('-').map(Number);
  const [ey, em, ed] = checkOut.split('-').map(Number);
  const startMs = new Date(sy, sm - 1, sd).getTime();
  const endMs = new Date(ey, em - 1, ed).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) return 1;
  return Math.max(1, Math.round((endMs - startMs) / (1000 * 60 * 60 * 24)));
};

const MONTH_NAMES_IT = [
  'Gennaio',
  'Febbraio',
  'Marzo',
  'Aprile',
  'Maggio',
  'Giugno',
  'Luglio',
  'Agosto',
  'Settembre',
  'Ottobre',
  'Novembre',
  'Dicembre',
];

const ROOM_TYPE_LABELS: Record<Room['type'], string> = {
  single: 'Singola',
  double: 'Doppia',
  suite: 'Suite',
  family: 'Family',
};

const ROOM_STATUS_LABELS: Record<Room['status'], string> = {
  available: 'Libera',
  occupied: 'Occupata',
  cleaning: 'In pulizia',
  maintenance: 'Manutenzione',
};

const BookingList: React.FC<BookingListProps> = ({
  bookings,
  guests,
  rooms,
  maintenanceTickets = [],
  propertyName = 'Villa Alba Marina B&B',
  propertyAddress = 'Via S. Vito 14, 70044 Polignano a Mare BA, Italia',
  onOpenNewBooking,
  onUpdateBooking,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<'calendar' | 'list'>('calendar');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | BookingStatus>('all');
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [calendarPeriod, setCalendarPeriod] = useState({ year: 2026, monthIndex: 11 });

  const handleMonthChange = useCallback((year: number, monthIndex: number) => {
    setCalendarPeriod({ year, monthIndex });
  }, []);

  const getGuest = (id: string) => guests.find((g) => g.id === id);

  const getGuestName = (id: string) => {
    const guest = getGuest(id);
    return guest ? `${guest.firstName} ${guest.lastName}` : 'Ospite sconosciuto';
  };

  const getRoomName = (id: string) => {
    const room = rooms.find((r) => r.id === id);
    return room ? `${room.id} · ${room.name}` : 'N/A';
  };

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bookings.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (!q) return true;
      const guestName = getGuestName(b.guestId).toLowerCase();
      const roomName = getRoomName(b.roomId).toLowerCase();
      return (
        guestName.includes(q) ||
        roomName.includes(q) ||
        b.checkIn.includes(q) ||
        b.checkOut.includes(q)
      );
    });
  }, [bookings, guests, rooms, searchQuery, statusFilter]);

  const matchingBookingIds = useMemo(
    () => new Set(filteredBookings.map((b) => b.id)),
    [filteredBookings]
  );

  const hasActiveFilter = searchQuery.trim().length > 0 || statusFilter !== 'all';

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBooking) return;
    onUpdateBooking(editingBooking);
    setEditingBooking(null);
  };

  const handleMoveBooking = (
    booking: Booking,
    targetRoomId: string,
    newCheckIn: string,
    newCheckOut: string
  ) => {
    const targetRoom = rooms.find((r) => r.id === targetRoomId);
    const prevNights = calculateNights(booking.checkIn, booking.checkOut);
    const nights = calculateNights(newCheckIn, newCheckOut);
    const updatedPrice =
      (booking.roomId !== targetRoomId || prevNights !== nights) && targetRoom
        ? nights * targetRoom.price
        : booking.totalPrice;
    onUpdateBooking({
      ...booking,
      roomId: targetRoomId,
      checkIn: newCheckIn,
      checkOut: newCheckOut,
      totalPrice: updatedPrice,
    });
    onNotify(
      booking.roomId === targetRoomId && booking.checkIn === newCheckIn
        ? `Durata soggiorno aggiornata a ${nights} ${nights === 1 ? 'notte' : 'notti'} (€ ${updatedPrice})`
        : `Soggiorno spostato su ${targetRoom ? `${targetRoom.id} · ${targetRoom.name}` : targetRoomId} (${newCheckIn})`
    );
  };

  const handleQuickStatusChange = (
    booking: Booking,
    nextStatus: BookingStatus
  ) => {
    onUpdateBooking({ ...booking, status: nextStatus });
  };

  const handleExportIcsQuick = () => {
    const res = downloadICalendarFile({
      bookings: filteredBookings,
      rooms,
      guests,
      propertyName,
      propertyAddress,
      roomId: 'all',
      includeCancelled: false,
      includeGuestDetails: true,
    });
    setExportMenuOpen(false);
    onNotify(`Esportati ${res.count} soggiorni in iCalendar (.ics)`);
  };

  const handleExportCsv = () => {
    const res = downloadCalendarCsvFile(filteredBookings, rooms, guests);
    setExportMenuOpen(false);
    onNotify(`Esportate ${res.count} prenotazioni in CSV`);
  };

  const handleExportJson = () => {
    const res = downloadCalendarJsonFile(
      filteredBookings,
      rooms,
      guests,
      propertyName
    );
    setExportMenuOpen(false);
    onNotify(`Esportate ${res.count} prenotazioni in JSON`);
  };

  const handleExportPlanningPdf = (
    year: number,
    monthIndex: number,
    visibleRooms: Room[],
    filterSummary: string
  ) => {
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    const pad2 = (n: number) => String(n).padStart(2, '0');
    const monthStartStr = `${year}-${pad2(monthIndex + 1)}-01`;
    const nextMonthDate = new Date(year, monthIndex + 1, 1);
    const monthEndExclusiveStr = `${nextMonthDate.getFullYear()}-${pad2(
      nextMonthDate.getMonth() + 1
    )}-01`;

    const activeStays = bookings.filter((b) => b.status !== 'cancelled');
    const totalRoomNights = visibleRooms.length * daysInMonth;
    let occupiedRoomNights = 0;

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${pad2(monthIndex + 1)}-${pad2(d)}`;
      visibleRooms.forEach((room) => {
        if (
          activeStays.some(
            (b) => b.roomId === room.id && dateStr >= b.checkIn && dateStr < b.checkOut
          )
        ) {
          occupiedRoomNights += 1;
        }
      });
    }

    const occupancyPct =
      totalRoomNights > 0 ? Math.round((occupiedRoomNights / totalRoomNights) * 100) : 0;

    const visibleRoomIds = new Set(visibleRooms.map((r) => r.id));
    const exportBookings = filteredBookings.filter(
      (b) =>
        visibleRoomIds.has(b.roomId) &&
        (b.checkIn < monthEndExclusiveStr && b.checkOut > monthStartStr
          ? true
          : !hasActiveFilter)
    );

    exportBookingsPlanningPdf({
      year,
      monthIndex,
      monthName: MONTH_NAMES_IT[monthIndex] ?? 'Mese',
      filterSummary,
      occupancyPct,
      occupiedRoomNights,
      totalRoomNights,
      rooms: visibleRooms.map((r) => ({
        id: r.id,
        name: r.name,
        typeLabel: ROOM_TYPE_LABELS[r.type],
        price: r.price,
        statusLabel: ROOM_STATUS_LABELS[r.status],
        openMaintenanceCount: maintenanceTickets.filter(
          (t) => t.roomId === r.id && t.status !== 'resolved'
        ).length,
      })),
      bookings: (exportBookings.length > 0 ? exportBookings : filteredBookings).map((b) => ({
        id: b.id,
        guestName: getGuestName(b.guestId),
        roomId: b.roomId,
        roomLabel: getRoomName(b.roomId),
        checkIn: b.checkIn,
        checkOut: b.checkOut,
        nights: calculateNights(b.checkIn, b.checkOut),
        guestsCount: b.guestsCount,
        totalPrice: b.totalPrice,
        status: b.status,
        statusLabel: STATUS_META[b.status].label,
      })),
    });

    setExportMenuOpen(false);
    onNotify(
      `Planning ${MONTH_NAMES_IT[monthIndex]} ${year} esportato in PDF`
    );
  };

  return (
    <div className="space-y-6 animate-view-enter">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Prenotazioni
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Calendario mensile disponibilità camere, durata soggiorni e registro prenotazioni
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* View Mode Toggle: Calendar vs List */}
          <div
            role="group"
            aria-label="Modalità di visualizzazione"
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200/80"
          >
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                viewMode === 'calendar'
                  ? 'bg-white text-slate-900 shadow-sm font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CalendarIcon className="w-3.5 h-3.5" />
              Calendario
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                viewMode === 'list'
                  ? 'bg-white text-slate-900 shadow-sm font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ListIcon className="w-3.5 h-3.5" />
              Elenco
            </button>
          </div>

          {/* Export Data Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setExportMenuOpen((prev) => !prev)}
              aria-expanded={exportMenuOpen}
              aria-haspopup="menu"
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <DownloadIcon className="w-3.5 h-3.5" />
              Esporta Dati
            </button>

            {exportMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-20"
                  onClick={() => setExportMenuOpen(false)}
                  aria-hidden="true"
                />
                <div
                  role="menu"
                  className="absolute right-0 mt-1.5 w-64 bg-white rounded-xl border border-slate-200 shadow-lg py-1.5 z-30 animate-modal-in"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setExportMenuOpen(false);
                      setExportModalOpen(true);
                    }}
                    className="w-full text-left px-3.5 py-2.5 text-xs font-semibold text-indigo-700 bg-indigo-50/50 hover:bg-indigo-50 flex items-center justify-between border-b border-slate-100"
                  >
                    <span>Esporta Dati Calendario...</span>
                    <span className="font-mono text-[10px] text-indigo-600">iCal / All</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleExportIcsQuick}
                    className="w-full text-left px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 flex items-center justify-between"
                  >
                    <span>Esporta iCalendar OTA</span>
                    <span className="font-mono text-[10px] text-emerald-600">.ics</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() =>
                      handleExportPlanningPdf(
                        calendarPeriod.year,
                        calendarPeriod.monthIndex,
                        rooms,
                        hasActiveFilter ? 'Filtri attivi applicati' : 'Tutte le camere'
                      )
                    }
                    className="w-full text-left px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 flex items-center justify-between"
                  >
                    <span>Esporta Planning PDF</span>
                    <span className="font-mono text-[10px] text-slate-400">.pdf</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleExportCsv}
                    className="w-full text-left px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 flex items-center justify-between"
                  >
                    <span>Esporta CSV (Excel)</span>
                    <span className="font-mono text-[10px] text-slate-400">.csv</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleExportJson}
                    className="w-full text-left px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 flex items-center justify-between"
                  >
                    <span>Esporta JSON</span>
                    <span className="font-mono text-[10px] text-slate-400">.json</span>
                  </button>
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpenNewBooking()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <PlusIcon className="w-3.5 h-3.5" />
            Nuova Prenotazione
          </button>
        </div>
      </header>

      {/* Shared Search & Status Filter Bar */}
      <div className="bg-white rounded-xl border border-slate-200 px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative w-full lg:max-w-xs">
          <SearchIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cerca ospite, camera o data..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 transition-all"
          />
        </div>

        <div
          role="group"
          aria-label="Filtra stato prenotazioni"
          className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200/80"
        >
          {[
            { id: 'all' as const, label: 'Tutte' },
            { id: 'checked-in' as const, label: 'Check-in' },
            { id: 'confirmed' as const, label: 'Confermate' },
            { id: 'pending' as const, label: 'In attesa' },
            { id: 'checked-out' as const, label: 'Check-out' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                statusFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-sm font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Active View: Monthly Room Availability Calendar or List Table */}
      {viewMode === 'calendar' ? (
        <BookingCalendar
          bookings={bookings}
          rooms={rooms}
          guests={guests}
          maintenanceTickets={maintenanceTickets}
          matchingBookingIds={matchingBookingIds}
          hasActiveFilter={hasActiveFilter}
          onSelectBooking={(booking) => setEditingBooking(booking)}
          onQuickCreateBooking={(roomId, checkIn, checkOut) =>
            onOpenNewBooking({ roomId, checkIn, checkOut })
          }
          onMoveBooking={handleMoveBooking}
          onQuickStatusChange={handleQuickStatusChange}
          onMonthChange={handleMonthChange}
          onExportPlanningPdf={handleExportPlanningPdf}
          onNotify={onNotify}
        />
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          {filteredBookings.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-sm font-medium text-slate-900">
                Nessuna prenotazione trovata
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Prova a cambiare filtro oppure crea una nuova prenotazione.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr className="text-xs font-semibold text-slate-600">
                    <th className="px-6 py-3">Ospite</th>
                    <th className="px-6 py-3">Camera</th>
                    <th className="px-6 py-3">Soggiorno</th>
                    <th className="px-6 py-3 text-right">Notti</th>
                    <th className="px-6 py-3 text-right">Totale</th>
                    <th className="px-6 py-3">Stato</th>
                    <th className="px-6 py-3 text-right">Azioni</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredBookings.map((booking) => {
                    const statusInfo = STATUS_META[booking.status];
                    const nights = calculateNights(booking.checkIn, booking.checkOut);
                    return (
                      <tr key={booking.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="px-6 py-3.5">
                          <div className="font-semibold text-slate-900">
                            {getGuestName(booking.guestId)}
                          </div>
                          <div className="text-xs text-slate-500 tabular-nums">
                            {booking.guestsCount}{' '}
                            {booking.guestsCount === 1 ? 'ospite' : 'ospiti'}
                          </div>
                        </td>
                        <td className="px-6 py-3.5 text-slate-700">
                          {getRoomName(booking.roomId)}
                        </td>
                        <td className="px-6 py-3.5 font-mono tabular-nums text-xs">
                          <div className="font-medium text-slate-900">
                            {booking.checkIn}
                          </div>
                          <div className="text-slate-500">
                            fino al {booking.checkOut}
                          </div>
                        </td>
                        <td className="px-6 py-3.5 text-right font-mono tabular-nums text-slate-600">
                          {nights}
                        </td>
                        <td className="px-6 py-3.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                          € {booking.totalPrice}
                        </td>
                        <td className="px-6 py-3.5">
                          <span className={`text-xs font-semibold ${statusInfo.textColor}`}>
                            {statusInfo.label}
                          </span>
                        </td>
                        <td className="px-6 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => setEditingBooking(booking)}
                            className="px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors whitespace-nowrap"
                          >
                            Modifica
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {editingBooking && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-booking-title"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md animate-modal-in overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 id="edit-booking-title" className="font-display text-lg font-bold text-slate-900">
                Modifica Prenotazione
              </h3>
              <button
                type="button"
                onClick={() => setEditingBooking(null)}
                aria-label="Chiudi finestra"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Ospite
                </label>
                <div className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-medium">
                  {getGuestName(editingBooking.guestId)}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Camera
                </label>
                <select
                  value={editingBooking.roomId}
                  onChange={(e) =>
                    setEditingBooking({ ...editingBooking, roomId: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                >
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.id} · {r.name} (€ {r.price}/notte)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Check-in
                  </label>
                  <input
                    type="date"
                    value={editingBooking.checkIn}
                    onChange={(e) =>
                      setEditingBooking({ ...editingBooking, checkIn: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Check-out
                  </label>
                  <input
                    type="date"
                    value={editingBooking.checkOut}
                    onChange={(e) =>
                      setEditingBooking({ ...editingBooking, checkOut: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Stato
                  </label>
                  <select
                    value={editingBooking.status}
                    onChange={(e) =>
                      setEditingBooking({
                        ...editingBooking,
                        status: e.target.value as BookingStatus,
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    {Object.entries(STATUS_META).map(([key, meta]) => (
                      <option key={key} value={key}>
                        {meta.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Totale (€)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editingBooking.totalPrice}
                    onChange={(e) =>
                      setEditingBooking({
                        ...editingBooking,
                        totalPrice: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingBooking(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors"
                >
                  Salva modifiche
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <CalendarExportModal
        isOpen={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        allBookings={bookings}
        filteredBookings={filteredBookings}
        rooms={rooms}
        guests={guests}
        activeYear={calendarPeriod.year}
        activeMonthIndex={calendarPeriod.monthIndex}
        activeMonthName={MONTH_NAMES_IT[calendarPeriod.monthIndex] ?? 'Mese'}
        propertyName={propertyName}
        propertyAddress={propertyAddress}
        onExportPlanningPdf={handleExportPlanningPdf}
        onNotify={onNotify}
      />
    </div>
  );
};

export default BookingList;
