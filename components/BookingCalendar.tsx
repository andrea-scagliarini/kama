import React, { useEffect, useMemo, useState } from 'react';
import { Booking, BookingStatus, Guest, MaintenanceTicket, Room } from '../types';
import {
  CalendarIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  FileTextIcon,
  ListIcon,
  PlusIcon,
} from './Icons';

interface BookingCalendarProps {
  bookings: Booking[];
  rooms: Room[];
  guests: Guest[];
  maintenanceTickets?: MaintenanceTicket[];
  matchingBookingIds: Set<string>;
  hasActiveFilter: boolean;
  onSelectBooking: (booking: Booking) => void;
  onQuickCreateBooking: (
    roomId: string,
    checkInDate: string,
    checkOutDate?: string
  ) => void;
  onMoveBooking?: (
    booking: Booking,
    targetRoomId: string,
    newCheckIn: string,
    newCheckOut: string
  ) => void;
  onQuickStatusChange?: (booking: Booking, nextStatus: BookingStatus) => void;
  onMonthChange?: (year: number, monthIndex: number) => void;
  onExportPlanningPdf?: (
    year: number,
    monthIndex: number,
    visibleRooms: Room[],
    filterSummary: string
  ) => void;
  onNotify?: (message: string) => void;
}

type CalendarViewType = 'timeline' | 'month-grid';
type RoomFilterType = 'all' | 'compact' | 'premium' | 'free-today';
type TimelineZoomType = 'month' | '14days';

const MONTH_NAMES = [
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

const WEEKDAY_SHORT = ['D', 'L', 'M', 'M', 'G', 'V', 'S'];
const MON_FIRST_HEADERS = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

const STAY_BAR_STYLES: Record<
  BookingStatus,
  { bg: string; hover: string; label: string; dot: string }
> = {
  'checked-in': {
    bg: 'bg-indigo-600 text-white',
    hover: 'hover:bg-indigo-700',
    label: 'Check-in',
    dot: 'bg-indigo-600',
  },
  confirmed: {
    bg: 'bg-emerald-700 text-white',
    hover: 'hover:bg-emerald-800',
    label: 'Confermata',
    dot: 'bg-emerald-700',
  },
  pending: {
    bg: 'bg-amber-600 text-white',
    hover: 'hover:bg-amber-700',
    label: 'In attesa',
    dot: 'bg-amber-600',
  },
  'checked-out': {
    bg: 'bg-slate-600 text-white',
    hover: 'hover:bg-slate-700',
    label: 'Check-out',
    dot: 'bg-slate-600',
  },
  cancelled: {
    bg: 'bg-rose-700 text-white',
    hover: 'hover:bg-rose-800',
    label: 'Annullata',
    dot: 'bg-rose-700',
  },
};

const pad2 = (n: number): string => String(n).padStart(2, '0');

const toDateString = (year: number, monthIndex: number, day: number): string =>
  `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;

const addDaysToDateStr = (dateStr: string, daysToAdd: number): string => {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + daysToAdd);
  return toDateString(dt.getFullYear(), dt.getMonth(), dt.getDate());
};

const diffDays = (startStr: string, endStr: string): number => {
  const [sy, sm, sd] = startStr.split('-').map(Number);
  const [ey, em, ed] = endStr.split('-').map(Number);
  const startMs = new Date(sy, sm - 1, sd).getTime();
  const endMs = new Date(ey, em - 1, ed).getTime();
  return Math.max(1, Math.round((endMs - startMs) / (1000 * 60 * 60 * 24)));
};

const ROOM_FILTER_LABELS: Record<RoomFilterType, string> = {
  all: 'Tutte le camere',
  compact: 'Singole & Doppie',
  premium: 'Suite & Family',
  'free-today': 'Libere nella data attiva',
};

const BookingCalendar: React.FC<BookingCalendarProps> = ({
  bookings,
  rooms,
  guests,
  maintenanceTickets = [],
  matchingBookingIds,
  hasActiveFilter,
  onSelectBooking,
  onQuickCreateBooking,
  onMoveBooking,
  onQuickStatusChange,
  onMonthChange,
  onExportPlanningPdf,
  onNotify,
}) => {
  const [calendarMode, setCalendarMode] = useState<CalendarViewType>('timeline');
  const [currentYear, setCurrentYear] = useState(2026);
  const [currentMonth, setCurrentMonth] = useState(11); // 11 = Dicembre
  const [roomFilter, setRoomFilter] = useState<RoomFilterType>('all');
  const [timelineZoom, setTimelineZoom] = useState<TimelineZoomType>('month');
  const [zoomStartDay, setZoomStartDay] = useState(1);
  const [hoveredBooking, setHoveredBooking] = useState<Booking | null>(null);
  const [inspectedBookingId, setInspectedBookingId] = useState<string | null>(null);
  const [selectedDayStr, setSelectedDayStr] = useState<string>('2026-12-05');

  // Drag-to-select date range on Timeline
  const [dragSelection, setDragSelection] = useState<{
    roomId: string;
    anchorDay: number;
    currentDay: number;
  } | null>(null);

  // Drag-and-drop booking rescheduling
  const [draggingBookingId, setDraggingBookingId] = useState<string | null>(null);
  const [dropPreview, setDropPreview] = useState<{
    roomId: string;
    startDay: number;
    nights: number;
    valid: boolean;
  } | null>(null);

  const todayStr = useMemo(() => {
    const now = new Date();
    return toDateString(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  const daysInMonth = useMemo(
    () => new Date(currentYear, currentMonth + 1, 0).getDate(),
    [currentYear, currentMonth]
  );

  useEffect(() => {
    onMonthChange?.(currentYear, currentMonth);
  }, [currentYear, currentMonth, onMonthChange]);

  useEffect(() => {
    setZoomStartDay((prev) => Math.min(prev, Math.max(1, daysInMonth - 13)));
  }, [daysInMonth]);

  const days = useMemo(() => {
    return Array.from({ length: daysInMonth }, (_, idx) => {
      const dayNum = idx + 1;
      const dateObj = new Date(currentYear, currentMonth, dayNum);
      const dayOfWeek = dateObj.getDay();
      const dateStr = toDateString(currentYear, currentMonth, dayNum);
      return {
        dayNum,
        dateStr,
        weekdayInitial: WEEKDAY_SHORT[dayOfWeek],
        isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
        isToday: dateStr === todayStr,
      };
    });
  }, [currentYear, currentMonth, daysInMonth, todayStr]);

  const visibleDays = useMemo(() => {
    if (timelineZoom === 'month') return days;
    const clampedStart = Math.max(1, Math.min(zoomStartDay, Math.max(1, daysInMonth - 13)));
    const endDay = Math.min(daysInMonth, clampedStart + 13);
    return days.filter((d) => d.dayNum >= clampedStart && d.dayNum <= endDay);
  }, [days, timelineZoom, zoomStartDay, daysInMonth]);

  const visibleStartDayNum = visibleDays[0]?.dayNum ?? 1;
  const visibleEndDayNum = visibleDays[visibleDays.length - 1]?.dayNum ?? daysInMonth;

  const monthStartStr = toDateString(currentYear, currentMonth, 1);
  const monthEndExclusiveStr = addDaysToDateStr(
    toDateString(currentYear, currentMonth, daysInMonth),
    1
  );

  const activeBookings = useMemo(
    () => bookings.filter((b) => b.status !== 'cancelled'),
    [bookings]
  );

  const getGuest = (guestId: string) => guests.find((g) => g.id === guestId);

  const hasOverlap = (
    roomId: string,
    checkIn: string,
    checkOut: string,
    ignoreBookingId?: string
  ): boolean => {
    return activeBookings.some(
      (b) =>
        b.id !== ignoreBookingId &&
        b.roomId === roomId &&
        b.checkIn < checkOut &&
        b.checkOut > checkIn
    );
  };

  // Global mouseup handler to finalize drag-to-select range
  useEffect(() => {
    if (!dragSelection) return;
    const handleWindowMouseUp = () => {
      const minDay = Math.min(dragSelection.anchorDay, dragSelection.currentDay);
      const maxDay = Math.max(dragSelection.anchorDay, dragSelection.currentDay);
      const startStr = toDateString(currentYear, currentMonth, minDay);
      const endStr = addDaysToDateStr(
        toDateString(currentYear, currentMonth, maxDay),
        1
      );

      // Single click vs dragged multi-day selection
      if (minDay === maxDay) {
        const nextDayStr = addDaysToDateStr(startStr, 2);
        const preferredOut = !hasOverlap(dragSelection.roomId, startStr, nextDayStr)
          ? nextDayStr
          : endStr;
        onQuickCreateBooking(dragSelection.roomId, startStr, preferredOut);
      } else if (!hasOverlap(dragSelection.roomId, startStr, endStr)) {
        onQuickCreateBooking(dragSelection.roomId, startStr, endStr);
      } else {
        onNotify?.('Intervallo non valido: alcune date sono già occupate');
      }
      setDragSelection(null);
    };

    window.addEventListener('mouseup', handleWindowMouseUp);
    return () => window.removeEventListener('mouseup', handleWindowMouseUp);
  });

  const openMaintenanceByRoom = useMemo(() => {
    const counts = new Map<string, number>();
    maintenanceTickets.forEach((t) => {
      if (t.status !== 'resolved' && t.roomId !== 'common') {
        counts.set(t.roomId, (counts.get(t.roomId) ?? 0) + 1);
      }
    });
    return counts;
  }, [maintenanceTickets]);

  const filteredRooms = useMemo(() => {
    if (roomFilter === 'compact') {
      return rooms.filter((r) => r.type === 'single' || r.type === 'double');
    }
    if (roomFilter === 'premium') {
      return rooms.filter((r) => r.type === 'suite' || r.type === 'family');
    }
    if (roomFilter === 'free-today') {
      return rooms.filter(
        (room) =>
          !activeBookings.some(
            (b) =>
              b.roomId === room.id &&
              selectedDayStr >= b.checkIn &&
              selectedDayStr < b.checkOut
          )
      );
    }
    return rooms;
  }, [rooms, roomFilter, activeBookings, selectedDayStr]);

  const getRoomBookingsForWindow = (roomId: string) => {
    const windowStartStr = toDateString(currentYear, currentMonth, visibleStartDayNum);
    const windowEndExclusiveStr = addDaysToDateStr(
      toDateString(currentYear, currentMonth, visibleEndDayNum),
      1
    );

    return activeBookings
      .filter((b) => {
        if (b.roomId !== roomId) return false;
        return b.checkIn < windowEndExclusiveStr && b.checkOut > windowStartStr;
      })
      .map((booking) => {
        const clippedLeft = booking.checkIn < windowStartStr;
        const clippedRight = booking.checkOut > windowEndExclusiveStr;

        const actualStartDay = clippedLeft
          ? visibleStartDayNum
          : Number(booking.checkIn.split('-')[2]);

        const actualEndDayExclusive = clippedRight
          ? visibleEndDayNum + 1
          : Number(booking.checkOut.split('-')[2]);

        const startCol = Math.max(1, actualStartDay - visibleStartDayNum + 1);
        const spanDays = Math.max(1, actualEndDayExclusive - actualStartDay);
        const totalNights = diffDays(booking.checkIn, booking.checkOut);

        return {
          booking,
          startDayNum: actualStartDay,
          endDayExclusive: actualStartDay + spanDays,
          startCol,
          endCol: startCol + spanDays,
          spanDays,
          totalNights,
          clippedLeft,
          clippedRight,
        };
      });
  };

  const dailyAvailability = useMemo(() => {
    return visibleDays.map((day) => {
      const occupiedCount = filteredRooms.filter((room) =>
        activeBookings.some(
          (b) =>
            b.roomId === room.id &&
            day.dateStr >= b.checkIn &&
            day.dateStr < b.checkOut
        )
      ).length;
      return Math.max(0, filteredRooms.length - occupiedCount);
    });
  }, [visibleDays, filteredRooms, activeBookings]);

  const monthlyStats = useMemo(() => {
    const totalRoomNights = filteredRooms.length * daysInMonth;
    const occupiedRoomNights = days.reduce((sum, day) => {
      const occ = filteredRooms.filter((room) =>
        activeBookings.some(
          (b) =>
            b.roomId === room.id &&
            day.dateStr >= b.checkIn &&
            day.dateStr < b.checkOut
        )
      ).length;
      return sum + occ;
    }, 0);
    const freeRoomNights = Math.max(0, totalRoomNights - occupiedRoomNights);
    const occupancyPct =
      totalRoomNights > 0
        ? Math.round((occupiedRoomNights / totalRoomNights) * 100)
        : 0;
    return {
      totalRoomNights,
      occupiedRoomNights,
      freeRoomNights,
      occupancyPct,
    };
  }, [filteredRooms, days, daysInMonth, activeBookings]);

  // 7-column Mon-Sun calendar cells for "Griglia Mensile"
  const monthGridCells = useMemo(() => {
    const firstDayOfMonth = new Date(currentYear, currentMonth, 1).getDay();
    const leadingEmpty = (firstDayOfMonth + 6) % 7; // Mon = 0 .. Sun = 6
    const cells: ({
      dayNum: number;
      dateStr: string;
      checkIns: Booking[];
      checkOuts: Booking[];
      inHouseCount: number;
      freeCount: number;
    } | null)[] = Array.from({ length: leadingEmpty }, () => null);

    days.forEach((d) => {
      const checkIns = activeBookings.filter((b) => b.checkIn === d.dateStr);
      const checkOuts = activeBookings.filter((b) => b.checkOut === d.dateStr);
      const occupiedRooms = rooms.filter((room) =>
        activeBookings.some(
          (b) =>
            b.roomId === room.id &&
            d.dateStr >= b.checkIn &&
            d.dateStr < b.checkOut
        )
      );
      cells.push({
        dayNum: d.dayNum,
        dateStr: d.dateStr,
        checkIns,
        checkOuts,
        inHouseCount: occupiedRooms.length,
        freeCount: Math.max(0, rooms.length - occupiedRooms.length),
      });
    });

    while (cells.length % 7 !== 0) {
      cells.push(null);
    }
    return cells;
  }, [currentYear, currentMonth, days, activeBookings, rooms]);

  const selectedDayAgenda = useMemo(() => {
    const checkIns = activeBookings.filter((b) => b.checkIn === selectedDayStr);
    const checkOuts = activeBookings.filter((b) => b.checkOut === selectedDayStr);
    const inHouse = activeBookings.filter(
      (b) => b.checkIn < selectedDayStr && b.checkOut > selectedDayStr
    );
    const freeRooms = rooms.filter(
      (room) =>
        !activeBookings.some(
          (b) =>
            b.roomId === room.id &&
            selectedDayStr >= b.checkIn &&
            selectedDayStr < b.checkOut
        )
    );
    return { checkIns, checkOuts, inHouse, freeRooms };
  }, [activeBookings, rooms, selectedDayStr]);

  const handlePrevMonth = () => {
    const nextMonth = currentMonth === 0 ? 11 : currentMonth - 1;
    const nextYear = currentMonth === 0 ? currentYear - 1 : currentYear;
    setCurrentYear(nextYear);
    setCurrentMonth(nextMonth);
    setSelectedDayStr(toDateString(nextYear, nextMonth, 1));
  };

  const handleNextMonth = () => {
    const nextMonth = currentMonth === 11 ? 0 : currentMonth + 1;
    const nextYear = currentMonth === 11 ? currentYear + 1 : currentYear;
    setCurrentYear(nextYear);
    setCurrentMonth(nextMonth);
    setSelectedDayStr(toDateString(nextYear, nextMonth, 1));
  };

  const handleGoToday = () => {
    const now = new Date();
    setCurrentYear(now.getFullYear());
    setCurrentMonth(now.getMonth());
    setSelectedDayStr(
      toDateString(now.getFullYear(), now.getMonth(), now.getDate())
    );
  };

  const handleCellDragOver = (
    e: React.DragEvent<HTMLButtonElement>,
    roomId: string,
    dayNum: number
  ) => {
    if (!draggingBookingId || !onMoveBooking) return;
    e.preventDefault();
    const dragged = activeBookings.find((b) => b.id === draggingBookingId);
    if (!dragged) return;
    const nights = diffDays(dragged.checkIn, dragged.checkOut);
    const newCheckIn = toDateString(currentYear, currentMonth, dayNum);
    const newCheckOut = addDaysToDateStr(newCheckIn, nights);
    const valid = !hasOverlap(roomId, newCheckIn, newCheckOut, dragged.id);
    setDropPreview({ roomId, startDay: dayNum, nights, valid });
  };

  const handleCellDrop = (
    e: React.DragEvent<HTMLButtonElement>,
    roomId: string,
    dayNum: number
  ) => {
    e.preventDefault();
    const bookingId = e.dataTransfer.getData('text/plain') || draggingBookingId;
    setDraggingBookingId(null);
    setDropPreview(null);
    if (!bookingId || !onMoveBooking) return;

    const dragged = activeBookings.find((b) => b.id === bookingId);
    if (!dragged) return;
    const nights = diffDays(dragged.checkIn, dragged.checkOut);
    const newCheckIn = toDateString(currentYear, currentMonth, dayNum);
    const newCheckOut = addDaysToDateStr(newCheckIn, nights);

    if (hasOverlap(roomId, newCheckIn, newCheckOut, dragged.id)) {
      onNotify?.('Spostamento annullato: le date selezionate sono già occupate');
      return;
    }

    onMoveBooking(dragged, roomId, newCheckIn, newCheckOut);
  };

  const handleAdjustStayNights = (booking: Booking, delta: -1 | 1) => {
    if (!onMoveBooking) return;
    const currentNights = diffDays(booking.checkIn, booking.checkOut);
    const nextNights = currentNights + delta;
    if (nextNights < 1) {
      onNotify?.('La durata minima di un soggiorno è 1 notte');
      return;
    }
    const newCheckOut = addDaysToDateStr(booking.checkIn, nextNights);
    if (
      delta > 0 &&
      hasOverlap(booking.roomId, booking.checkIn, newCheckOut, booking.id)
    ) {
      onNotify?.(
        'Impossibile estendere: la camera risulta già occupata nella notte successiva'
      );
      return;
    }
    onMoveBooking(booking, booking.roomId, booking.checkIn, newCheckOut);
  };

  const inspectedBooking = useMemo(
    () =>
      inspectedBookingId
        ? bookings.find((b) => b.id === inspectedBookingId) ?? null
        : null,
    [bookings, inspectedBookingId]
  );

  const activeInspectorBooking = hoveredBooking ?? inspectedBooking;
  const inspectorGuest = activeInspectorBooking
    ? getGuest(activeInspectorBooking.guestId)
    : undefined;
  const inspectorRoom = activeInspectorBooking
    ? rooms.find((r) => r.id === activeInspectorBooking.roomId)
    : undefined;

  const dragSummary = useMemo(() => {
    if (!dragSelection) return null;
    const minDay = Math.min(dragSelection.anchorDay, dragSelection.currentDay);
    const maxDay = Math.max(dragSelection.anchorDay, dragSelection.currentDay);
    const startStr = toDateString(currentYear, currentMonth, minDay);
    const endStr = addDaysToDateStr(
      toDateString(currentYear, currentMonth, maxDay),
      1
    );
    const nights = maxDay - minDay + 1;
    const room = rooms.find((r) => r.id === dragSelection.roomId);
    return {
      roomName: room ? `${room.id} · ${room.name}` : dragSelection.roomId,
      startStr,
      endStr,
      nights,
      estimatedPrice: nights * (room?.price ?? 80),
      valid: !hasOverlap(dragSelection.roomId, startStr, endStr),
    };
  }, [dragSelection, currentYear, currentMonth, rooms, activeBookings]);

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      {/* Calendar Header Toolbar */}
      <div className="px-6 py-4 border-b border-slate-200 space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label="Mese precedente"
                className="p-1.5 rounded-md text-slate-600 hover:text-slate-900 hover:bg-white transition-colors"
              >
                <ChevronLeftIcon className="w-4 h-4" />
              </button>
              <div className="flex items-center px-1.5 gap-1">
                <select
                  aria-label="Seleziona mese"
                  value={currentMonth}
                  onChange={(e) => {
                    const m = Number(e.target.value);
                    setCurrentMonth(m);
                    setSelectedDayStr(toDateString(currentYear, m, 1));
                  }}
                  className="bg-transparent text-sm font-display font-bold text-slate-900 focus:outline-none cursor-pointer py-0.5"
                >
                  {MONTH_NAMES.map((name, idx) => (
                    <option key={name} value={idx}>
                      {name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Seleziona anno"
                  value={currentYear}
                  onChange={(e) => {
                    const y = Number(e.target.value);
                    setCurrentYear(y);
                    setSelectedDayStr(toDateString(y, currentMonth, 1));
                  }}
                  className="bg-transparent text-sm font-mono font-bold text-slate-800 focus:outline-none cursor-pointer py-0.5"
                >
                  {[2025, 2026, 2027].map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={handleNextMonth}
                aria-label="Mese successivo"
                className="p-1.5 rounded-md text-slate-600 hover:text-slate-900 hover:bg-white transition-colors"
              >
                <ChevronRightIcon className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleGoToday}
              className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              Oggi
            </button>

            {/* Sub-mode switcher: Timeline vs Monthly Grid */}
            <div
              role="group"
              aria-label="Tipo calendario"
              className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200/80"
            >
              <button
                type="button"
                onClick={() => setCalendarMode('timeline')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  calendarMode === 'timeline'
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ListIcon className="w-3.5 h-3.5" />
                Timeline Camere
              </button>
              <button
                type="button"
                onClick={() => setCalendarMode('month-grid')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  calendarMode === 'month-grid'
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <CalendarIcon className="w-3.5 h-3.5" />
                Griglia Mensile
              </button>
            </div>

            <span className="text-xs text-slate-500 font-mono tabular-nums">
              Occupazione: <strong className="text-slate-900">{monthlyStats.occupancyPct}%</strong> ·{' '}
              {monthlyStats.occupiedRoomNights}/{monthlyStats.totalRoomNights} notti
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Legend */}
            <div className="flex flex-wrap items-center gap-3.5 text-xs text-slate-600">
              {(['checked-in', 'confirmed', 'pending', 'checked-out'] as BookingStatus[]).map(
                (st) => (
                  <div key={st} className="flex items-center gap-1.5">
                    <span
                      className={`w-2.5 h-2.5 rounded-sm inline-block ${STAY_BAR_STYLES[st].dot}`}
                      aria-hidden="true"
                    />
                    <span>{STAY_BAR_STYLES[st].label}</span>
                  </div>
                )
              )}
            </div>

            {onExportPlanningPdf && (
              <button
                type="button"
                onClick={() =>
                  onExportPlanningPdf(
                    currentYear,
                    currentMonth,
                    filteredRooms,
                    ROOM_FILTER_LABELS[roomFilter]
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <FileTextIcon className="w-3.5 h-3.5" />
                Esporta Planning PDF
              </button>
            )}
          </div>
        </div>

        {/* Secondary Interactive Toolbar: Room Filter & Timeline Zoom Window */}
        <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Filtra tipologia camere"
            className="inline-flex flex-wrap items-center gap-1 p-0.5 bg-slate-100 rounded-lg border border-slate-200/80"
          >
            {(
              [
                { id: 'all', label: `Tutte (${rooms.length})` },
                { id: 'compact', label: 'Singole & Doppie' },
                { id: 'premium', label: 'Suite & Family' },
                { id: 'free-today', label: 'Libere nella data' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setRoomFilter(f.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  roomFilter === f.id
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {calendarMode === 'timeline' && (
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Ampiezza timeline"
                className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200/80"
              >
                <button
                  type="button"
                  onClick={() => setTimelineZoom('month')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    timelineZoom === 'month'
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Mese intero ({daysInMonth}g)
                </button>
                <button
                  type="button"
                  onClick={() => setTimelineZoom('14days')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    timelineZoom === '14days'
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Zoom 14 giorni
                </button>
              </div>

              {timelineZoom === '14days' && (
                <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-1.5 py-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setZoomStartDay((d) => Math.max(1, d - 7))}
                    disabled={visibleStartDayNum <= 1}
                    aria-label="Sposta finestra indietro di 7 giorni"
                    className="p-1 text-slate-600 hover:text-slate-900 disabled:opacity-35"
                  >
                    <ChevronLeftIcon className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-700 px-1">
                    {pad2(visibleStartDayNum)}–{pad2(visibleEndDayNum)} {MONTH_NAMES[currentMonth].slice(0, 3)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setZoomStartDay((d) => Math.min(Math.max(1, daysInMonth - 13), d + 7))
                    }
                    disabled={visibleEndDayNum >= daysInMonth}
                    aria-label="Sposta finestra avanti di 7 giorni"
                    className="p-1 text-slate-600 hover:text-slate-900 disabled:opacity-35"
                  >
                    <ChevronRightIcon className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {calendarMode === 'timeline' ? (
        /* Scrollable Interactive Timeline Matrix */
        <div className="overflow-x-auto select-none">
          <div className={timelineZoom === '14days' ? 'min-w-[780px]' : 'min-w-[1060px]'}>
            {/* Days Header Row */}
            <div className="flex border-b border-slate-200 bg-slate-50">
              <div className="w-56 shrink-0 sticky left-0 z-20 bg-slate-50 border-r border-slate-200 px-4 py-2.5 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600">Camera</span>
                <span className="text-[11px] font-mono text-slate-500">Notti/mese</span>
              </div>

              <div
                className="flex-1 grid"
                style={{
                  gridTemplateColumns: `repeat(${visibleDays.length}, minmax(28px, 1fr))`,
                }}
              >
                {visibleDays.map((day) => (
                  <div
                    key={day.dateStr}
                    className={`py-2 text-center border-r border-slate-200/70 last:border-r-0 ${
                      day.isToday
                        ? 'bg-indigo-50 text-indigo-700'
                        : day.isWeekend
                          ? 'bg-slate-100/70 text-slate-600'
                          : 'text-slate-500'
                    }`}
                  >
                    <div className="text-[10px] font-medium leading-none mb-1">
                      {day.weekdayInitial}
                    </div>
                    <div
                      className={`text-xs font-mono tabular-nums leading-none ${
                        day.isToday ? 'font-bold text-indigo-700' : 'font-semibold text-slate-800'
                      }`}
                    >
                      {pad2(day.dayNum)}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Room Rows */}
            {filteredRooms.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Nessuna camera corrisponde al filtro selezionato.{' '}
                <button
                  type="button"
                  onClick={() => setRoomFilter('all')}
                  className="font-semibold text-indigo-700 hover:underline"
                >
                  Mostra tutte le camere
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {filteredRooms.map((room) => {
                  const roomStays = getRoomBookingsForWindow(room.id);
                  const nightsBookedInMonth = activeBookings
                    .filter(
                      (b) =>
                        b.roomId === room.id &&
                        b.checkIn < monthEndExclusiveStr &&
                        b.checkOut > monthStartStr
                    )
                    .reduce((acc, b) => {
                      const s = b.checkIn < monthStartStr ? 1 : Number(b.checkIn.split('-')[2]);
                      const e =
                        b.checkOut > monthEndExclusiveStr
                          ? daysInMonth + 1
                          : Number(b.checkOut.split('-')[2]);
                      return acc + Math.max(0, e - s);
                    }, 0);
                  const openMaint = openMaintenanceByRoom.get(room.id) ?? 0;
                  const isMaintState = room.status === 'maintenance';

                  return (
                    <div key={room.id} className="flex group/row">
                      {/* Sticky Room Info Cell */}
                      <div className="w-56 shrink-0 sticky left-0 z-20 bg-white group-hover/row:bg-slate-50/90 transition-colors border-r border-slate-200 px-4 py-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {room.id} · {room.name}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-500 flex items-center gap-1.5 flex-wrap">
                            <span>€ {room.price}/notte</span>
                            {(openMaint > 0 || isMaintState) && (
                              <>
                                <span aria-hidden="true" className="text-slate-300">·</span>
                                <span className="font-sans font-semibold text-amber-700">
                                  {isMaintState
                                    ? 'Manutenzione'
                                    : `${openMaint} ticket`}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                        <span className="font-mono tabular-nums text-xs font-semibold text-slate-700 shrink-0">
                          {nightsBookedInMonth}/{daysInMonth}
                        </span>
                      </div>

                      {/* Timeline Track */}
                      <div className="flex-1 relative">
                        {/* Interactive Day Cells Grid */}
                        <div
                          className="grid h-full min-h-[56px]"
                          style={{
                            gridTemplateColumns: `repeat(${visibleDays.length}, minmax(28px, 1fr))`,
                          }}
                        >
                          {visibleDays.map((day) => {
                            const isOccupied = roomStays.some(
                              (s) =>
                                day.dayNum >= s.startDayNum &&
                                day.dayNum < s.endDayExclusive
                            );
                            const isSelectedInDrag =
                              dragSelection?.roomId === room.id &&
                              day.dayNum >=
                                Math.min(dragSelection.anchorDay, dragSelection.currentDay) &&
                              day.dayNum <=
                                Math.max(dragSelection.anchorDay, dragSelection.currentDay);

                            const isDropHighlighted =
                              dropPreview?.roomId === room.id &&
                              day.dayNum >= dropPreview.startDay &&
                              day.dayNum < dropPreview.startDay + dropPreview.nights;

                            return (
                              <button
                                key={day.dateStr}
                                type="button"
                                onMouseDown={() => {
                                  if (isOccupied) return;
                                  setDragSelection({
                                    roomId: room.id,
                                    anchorDay: day.dayNum,
                                    currentDay: day.dayNum,
                                  });
                                }}
                                onMouseEnter={() => {
                                  if (dragSelection && dragSelection.roomId === room.id) {
                                    setDragSelection({
                                      ...dragSelection,
                                      currentDay: day.dayNum,
                                    });
                                  }
                                }}
                                onDragOver={(e) => handleCellDragOver(e, room.id, day.dayNum)}
                                onDrop={(e) => handleCellDrop(e, room.id, day.dayNum)}
                                title={
                                  isOccupied
                                    ? `${room.name} occupata il ${day.dateStr}`
                                    : `Trascina o clicca per prenotare ${room.name} dal ${day.dateStr}`
                                }
                                aria-label={
                                  isOccupied
                                    ? `${room.name} occupata il ${day.dateStr}`
                                    : `Nuova prenotazione per ${room.name} dal ${day.dateStr}`
                                }
                                className={`h-full border-r border-slate-100 last:border-r-0 transition-colors relative ${
                                  isDropHighlighted
                                    ? dropPreview?.valid
                                      ? 'bg-emerald-100/90'
                                      : 'bg-rose-100/90'
                                    : isSelectedInDrag
                                      ? dragSummary?.valid
                                        ? 'bg-indigo-100/95'
                                        : 'bg-rose-100/90'
                                      : day.isToday
                                        ? 'bg-indigo-50/35'
                                        : day.isWeekend
                                          ? 'bg-slate-50/60'
                                          : 'bg-white'
                                } ${
                                  isOccupied
                                    ? 'cursor-default'
                                    : 'hover:bg-indigo-50/90 cursor-crosshair group/cell'
                                }`}
                              >
                                {!isOccupied && !isSelectedInDrag && (
                                  <span
                                    className="opacity-0 group-hover/cell:opacity-100 text-indigo-600 text-xs font-semibold transition-opacity"
                                    aria-hidden="true"
                                  >
                                    +
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>

                        {/* Multi-Day Draggable Stay Bars Overlay */}
                        <div
                          className="absolute inset-0 grid items-center pointer-events-none px-0.5"
                          style={{
                            gridTemplateColumns: `repeat(${visibleDays.length}, minmax(28px, 1fr))`,
                          }}
                        >
                          {roomStays.map((stay) => {
                            const guest = getGuest(stay.booking.guestId);
                            const guestLabel = guest
                              ? stay.spanDays >= 4
                                ? `${guest.firstName} ${guest.lastName}`
                                : guest.lastName
                              : 'Ospite';
                            const style = STAY_BAR_STYLES[stay.booking.status];
                            const isDimmed =
                              hasActiveFilter && !matchingBookingIds.has(stay.booking.id);
                            const isInspected = inspectedBookingId === stay.booking.id;

                            return (
                              <button
                                key={stay.booking.id}
                                type="button"
                                draggable={Boolean(onMoveBooking)}
                                onDragStart={(e) => {
                                  setDraggingBookingId(stay.booking.id);
                                  e.dataTransfer.setData('text/plain', stay.booking.id);
                                  e.dataTransfer.effectAllowed = 'move';
                                }}
                                onDragEnd={() => {
                                  setDraggingBookingId(null);
                                  setDropPreview(null);
                                }}
                                onClick={() => setInspectedBookingId(stay.booking.id)}
                                onDoubleClick={() => onSelectBooking(stay.booking)}
                                onMouseEnter={() => setHoveredBooking(stay.booking)}
                                onMouseLeave={() => setHoveredBooking(null)}
                                onFocus={() => setHoveredBooking(stay.booking)}
                                onBlur={() => setHoveredBooking(null)}
                                style={{
                                  gridColumn: `${stay.startCol} / ${stay.endCol}`,
                                }}
                                className={`pointer-events-auto h-8 mx-0.5 px-2.5 flex items-center justify-between gap-2 text-xs font-semibold shadow-xs transition-all duration-150 overflow-hidden cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
                                  style.bg
                                } ${style.hover} ${
                                  stay.clippedLeft ? 'rounded-l-none ml-0' : 'rounded-l-md'
                                } ${
                                  stay.clippedRight ? 'rounded-r-none mr-0' : 'rounded-r-md'
                                } ${isDimmed ? 'opacity-30' : 'opacity-100'} ${
                                  isInspected ? 'ring-2 ring-slate-900 ring-offset-1' : ''
                                }`}
                              >
                                <span className="truncate">{guestLabel}</span>
                                {stay.spanDays >= 3 && (
                                  <span className="font-mono tabular-nums text-[10px] opacity-90 shrink-0">
                                    {stay.totalNights}n
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Daily Availability Summary Footer */}
            <div className="flex border-t border-slate-200 bg-slate-50/90">
              <div className="w-56 shrink-0 sticky left-0 z-20 bg-slate-50 border-r border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700">
                Camere disponibili
              </div>
              <div
                className="flex-1 grid"
                style={{
                  gridTemplateColumns: `repeat(${visibleDays.length}, minmax(28px, 1fr))`,
                }}
              >
                {dailyAvailability.map((freeCount, idx) => (
                  <div
                    key={visibleDays[idx].dateStr}
                    className={`py-2.5 text-center font-mono tabular-nums text-[11px] font-semibold border-r border-slate-200/70 last:border-r-0 ${
                      freeCount === 0
                        ? 'bg-rose-50 text-rose-700'
                        : freeCount === 1
                          ? 'bg-amber-50/80 text-amber-700'
                          : 'text-emerald-700'
                    }`}
                  >
                    {freeCount}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Classic Interactive 7-Column Monthly Grid + Daily Agenda Panel */
        <div className="grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-slate-200">
          <div className="xl:col-span-8 p-5">
            <div className="grid grid-cols-7 gap-1.5 mb-2 text-center text-[11px] font-semibold text-slate-500">
              {MON_FIRST_HEADERS.map((h) => (
                <div key={h} className="py-1">
                  {h}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {monthGridCells.map((cell, idx) => {
                if (!cell) {
                  return (
                    <div
                      key={`empty-${idx}`}
                      className="min-h-[84px] rounded-lg bg-slate-50/60 border border-slate-100"
                    />
                  );
                }

                const isSelected = selectedDayStr === cell.dateStr;
                const isToday = todayStr === cell.dateStr;

                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => setSelectedDayStr(cell.dateStr)}
                    className={`min-h-[84px] p-2 rounded-lg border text-left flex flex-col justify-between transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                      isSelected
                        ? 'bg-indigo-50/80 border-indigo-500 shadow-xs'
                        : isToday
                          ? 'bg-indigo-50/30 border-indigo-200 hover:border-indigo-300'
                          : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/60'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className={`font-mono tabular-nums text-xs font-bold ${
                          isSelected || isToday ? 'text-indigo-700' : 'text-slate-800'
                        }`}
                      >
                        {pad2(cell.dayNum)}
                      </span>
                      <span
                        className={`font-mono tabular-nums text-[10px] font-semibold ${
                          cell.freeCount === 0
                            ? 'text-rose-700'
                            : cell.freeCount <= 1
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {cell.freeCount}/{rooms.length} lib.
                      </span>
                    </div>

                    <div className="space-y-0.5 w-full mt-1">
                      {cell.checkIns.slice(0, 2).map((b) => {
                        const g = getGuest(b.guestId);
                        return (
                          <div
                            key={`in-${b.id}`}
                            className="text-[10px] font-semibold text-emerald-800 bg-emerald-100/80 rounded px-1 py-0.5 truncate"
                          >
                            IN · {g?.lastName ?? b.roomId}
                          </div>
                        );
                      })}
                      {cell.checkOuts.slice(0, 1).map((b) => {
                        const g = getGuest(b.guestId);
                        return (
                          <div
                            key={`out-${b.id}`}
                            className="text-[10px] font-medium text-slate-700 bg-slate-100 rounded px-1 py-0.5 truncate"
                          >
                            OUT · {g?.lastName ?? b.roomId}
                          </div>
                        );
                      })}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Day Interactive Agenda */}
          <aside className="xl:col-span-4 p-5 bg-slate-50/50 space-y-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div>
                <h4 className="font-display text-sm font-bold text-slate-900">
                  Agenda del <span className="font-mono">{selectedDayStr}</span>
                </h4>
                <p className="text-xs text-slate-500">
                  {selectedDayAgenda.freeRooms.length} camere libere ·{' '}
                  {selectedDayAgenda.inHouse.length} soggiorni in corso
                </p>
              </div>
              {selectedDayAgenda.freeRooms.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onQuickCreateBooking(
                      selectedDayAgenda.freeRooms[0].id,
                      selectedDayStr,
                      addDaysToDateStr(selectedDayStr, 2)
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  <PlusIcon className="w-3 h-3" />
                  Prenota
                </button>
              )}
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <div className="font-semibold text-emerald-800 mb-1.5">
                  Arrivi previsti ({selectedDayAgenda.checkIns.length})
                </div>
                {selectedDayAgenda.checkIns.length === 0 ? (
                  <p className="text-slate-400">Nessun arrivo previsto per questa data.</p>
                ) : (
                  <div className="space-y-2">
                    {selectedDayAgenda.checkIns.map((b) => {
                      const g = getGuest(b.guestId);
                      const r = rooms.find((rm) => rm.id === b.roomId);
                      return (
                        <div
                          key={b.id}
                          className="p-2.5 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">
                              {g ? `${g.firstName} ${g.lastName}` : 'Ospite'}
                            </div>
                            <div className="text-slate-500">
                              {r ? `${r.id} · ${r.name}` : b.roomId} · € {b.totalPrice}
                            </div>
                          </div>
                          {onQuickStatusChange && b.status !== 'checked-in' ? (
                            <button
                              type="button"
                              onClick={() => onQuickStatusChange(b, 'checked-in')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-md shrink-0"
                            >
                              <CheckIcon className="w-3 h-3" />
                              Check-in
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onSelectBooking(b)}
                              className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 rounded-md shrink-0"
                            >
                              Dettagli
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <div className="font-semibold text-slate-700 mb-1.5">
                  Partenze previste ({selectedDayAgenda.checkOuts.length})
                </div>
                {selectedDayAgenda.checkOuts.length === 0 ? (
                  <p className="text-slate-400">Nessun check-out previsto.</p>
                ) : (
                  <div className="space-y-2">
                    {selectedDayAgenda.checkOuts.map((b) => {
                      const g = getGuest(b.guestId);
                      const r = rooms.find((rm) => rm.id === b.roomId);
                      return (
                        <div
                          key={b.id}
                          className="p-2.5 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">
                              {g ? `${g.firstName} ${g.lastName}` : 'Ospite'}
                            </div>
                            <div className="text-slate-500">
                              {r ? `${r.id} · ${r.name}` : b.roomId}
                            </div>
                          </div>
                          {onQuickStatusChange && b.status === 'checked-in' ? (
                            <button
                              type="button"
                              onClick={() => onQuickStatusChange(b, 'checked-out')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md shrink-0"
                            >
                              <CheckIcon className="w-3 h-3" />
                              Check-out
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onSelectBooking(b)}
                              className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 rounded-md shrink-0"
                            >
                              Dettagli
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <div className="font-semibold text-slate-700 mb-1.5">
                  Camere libere il {selectedDayStr} ({selectedDayAgenda.freeRooms.length})
                </div>
                {selectedDayAgenda.freeRooms.length === 0 ? (
                  <p className="text-rose-700 font-medium">Struttura al completo.</p>
                ) : (
                  <div className="space-y-1.5">
                    {selectedDayAgenda.freeRooms.map((r) => (
                      <div
                        key={r.id}
                        className="px-2.5 py-2 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-2"
                      >
                        <span className="font-medium text-slate-800 truncate">
                          {r.id} · {r.name} (€ {r.price})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onQuickCreateBooking(
                              r.id,
                              selectedDayStr,
                              addDaysToDateStr(selectedDayStr, 2)
                            )
                          }
                          className="text-[11px] font-semibold text-indigo-700 hover:text-indigo-800 shrink-0"
                        >
                          + Prenota
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Live Interactive Inspector & Action Bar */}
      <div className="px-6 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 text-xs min-h-[48px]">
        {dragSummary ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-800">
            <span className="font-semibold text-indigo-700">
              Selezione intervallo: {dragSummary.roomName}
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="font-mono tabular-nums">
              {dragSummary.startStr} → {dragSummary.endStr} ({dragSummary.nights}{' '}
              {dragSummary.nights === 1 ? 'notte' : 'notti'})
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="font-mono tabular-nums font-semibold">
              Stima € {dragSummary.estimatedPrice}
            </span>
            {!dragSummary.valid && (
              <span className="font-semibold text-rose-700">
                (Conflitto con soggiorno esistente)
              </span>
            )}
          </div>
        ) : activeInspectorBooking ? (
          <>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-700">
              <span className="font-semibold text-slate-900">
                {inspectorGuest
                  ? `${inspectorGuest.firstName} ${inspectorGuest.lastName}`
                  : 'Ospite'}
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>
                Camera {inspectorRoom?.id} {inspectorRoom?.name}
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="font-mono tabular-nums">
                {activeInspectorBooking.checkIn} → {activeInspectorBooking.checkOut} (
                {diffDays(
                  activeInspectorBooking.checkIn,
                  activeInspectorBooking.checkOut
                )}{' '}
                notti)
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="font-mono tabular-nums font-semibold text-indigo-700">
                € {activeInspectorBooking.totalPrice}
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="font-semibold">
                {STAY_BAR_STYLES[activeInspectorBooking.status].label}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onMoveBooking && (
                <div className="inline-flex items-center rounded-md border border-slate-200 bg-white overflow-hidden">
                  <button
                    type="button"
                    onClick={() => handleAdjustStayNights(activeInspectorBooking, -1)}
                    title="Riduci durata di 1 notte"
                    className="px-2 py-1 text-xs font-mono font-semibold text-slate-700 hover:bg-slate-100 border-r border-slate-200 transition-colors"
                  >
                    -1n
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAdjustStayNights(activeInspectorBooking, 1)}
                    title="Estendi durata di 1 notte"
                    className="px-2 py-1 text-xs font-mono font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                  >
                    +1n
                  </button>
                </div>
              )}
              {onQuickStatusChange &&
                (activeInspectorBooking.status === 'confirmed' ||
                  activeInspectorBooking.status === 'pending') && (
                  <button
                    type="button"
                    onClick={() =>
                      onQuickStatusChange(activeInspectorBooking, 'checked-in')
                    }
                    className="px-2.5 py-1 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-md transition-colors whitespace-nowrap"
                  >
                    Check-in rapido
                  </button>
                )}
              {onQuickStatusChange &&
                activeInspectorBooking.status === 'checked-in' && (
                  <button
                    type="button"
                    onClick={() =>
                      onQuickStatusChange(activeInspectorBooking, 'checked-out')
                    }
                    className="px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md transition-colors whitespace-nowrap"
                  >
                    Check-out rapido
                  </button>
                )}
              <button
                type="button"
                onClick={() => onSelectBooking(activeInspectorBooking)}
                className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap"
              >
                Modifica soggiorno
              </button>
            </div>
          </>
        ) : (
          <span className="text-slate-500">
            Trascina su più giorni liberi per prenotare, trascina una barra soggiorno per spostarla, oppure clicca su un soggiorno per regolarne la durata (±1n).
          </span>
        )}
      </div>
    </div>
  );
};

export default BookingCalendar;
