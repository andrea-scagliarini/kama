import React, { useMemo, useState } from 'react';
import {
  buildICalendarString,
  calculateBookingNights,
  CalendarExportFormat,
  CalendarExportScope,
  downloadCalendarCsvFile,
  downloadCalendarJsonFile,
  downloadICalendarFile,
  filterBookingsForExport,
} from '../services/calendarExportService';
import { Booking, Guest, Room } from '../types';
import {
  CalendarIcon,
  CheckIcon,
  CloseIcon,
  CopyIcon,
  DownloadIcon,
  FileTextIcon,
} from './Icons';

interface CalendarExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  allBookings: Booking[];
  filteredBookings: Booking[];
  rooms: Room[];
  guests: Guest[];
  activeYear: number;
  activeMonthIndex: number;
  activeMonthName: string;
  propertyName: string;
  propertyAddress: string;
  onExportPlanningPdf: (
    year: number,
    monthIndex: number,
    visibleRooms: Room[],
    filterSummary: string
  ) => void;
  onNotify: (message: string) => void;
}

const FORMAT_CARDS: {
  id: CalendarExportFormat;
  title: string;
  ext: string;
  desc: string;
}[] = [
  {
    id: 'ics',
    title: 'iCalendar OTA / Calendari',
    ext: '.ics',
    desc: 'Standard RFC 5545 per Booking.com, Airbnb, Apple e Google Calendar',
  },
  {
    id: 'csv',
    title: 'Foglio di calcolo Excel',
    ext: '.csv',
    desc: 'Colonne strutturate con ADR, notti, camera e stato soggiorno',
  },
  {
    id: 'json',
    title: 'Feed JSON strutturato',
    ext: '.json',
    desc: 'Export tecnico completo per backup gestionali e integrazioni API',
  },
  {
    id: 'pdf',
    title: 'Planning Mensile PDF',
    ext: '.pdf',
    desc: 'Matrice visiva camere del mese selezionato + registro prenotazioni',
  },
];

const CalendarExportModal: React.FC<CalendarExportModalProps> = ({
  isOpen,
  onClose,
  allBookings,
  filteredBookings,
  rooms,
  guests,
  activeYear,
  activeMonthIndex,
  activeMonthName,
  propertyName,
  propertyAddress,
  onExportPlanningPdf,
  onNotify,
}) => {
  const [format, setFormat] = useState<CalendarExportFormat>('ics');
  const [scope, setScope] = useState<CalendarExportScope>('active-month');
  const [roomId, setRoomId] = useState<string>('all');
  const [includeCancelled, setIncludeCancelled] = useState(false);
  const [includeGuestDetails, setIncludeGuestDetails] = useState(true);
  const [rangeStart, setRangeStart] = useState('2026-12-01');
  const [rangeEnd, setRangeEnd] = useState('2026-12-31');
  const [copiedIcs, setCopiedIcs] = useState(false);

  const selectedBookings = useMemo(
    () =>
      filterBookingsForExport({
        allBookings,
        filteredBookings,
        scope,
        activeYear,
        activeMonthIndex,
        rangeStart,
        rangeEnd,
        roomId,
        includeCancelled,
      }),
    [
      allBookings,
      filteredBookings,
      scope,
      activeYear,
      activeMonthIndex,
      rangeStart,
      rangeEnd,
      roomId,
      includeCancelled,
    ]
  );

  const exportStats = useMemo(() => {
    const nights = selectedBookings.reduce(
      (sum, b) => sum + calculateBookingNights(b.checkIn, b.checkOut),
      0
    );
    const revenue = selectedBookings
      .filter((b) => b.status !== 'cancelled')
      .reduce((sum, b) => sum + b.totalPrice, 0);
    return {
      count: selectedBookings.length,
      nights,
      revenue,
    };
  }, [selectedBookings]);

  const icsPreview = useMemo(() => {
    if (format !== 'ics') return '';
    return buildICalendarString({
      bookings: selectedBookings,
      rooms,
      guests,
      propertyName,
      propertyAddress,
      roomId,
      includeCancelled,
      includeGuestDetails,
    });
  }, [
    format,
    selectedBookings,
    rooms,
    guests,
    propertyName,
    propertyAddress,
    roomId,
    includeCancelled,
    includeGuestDetails,
  ]);

  if (!isOpen) return null;

  const pad2 = (n: number) => String(n).padStart(2, '0');
  const fileSuffix =
    scope === 'active-month'
      ? `${activeYear}-${pad2(activeMonthIndex + 1)}`
      : scope === 'date-range'
        ? `${rangeStart}_${rangeEnd}`
        : scope === 'filtered'
          ? 'filtrate'
          : 'completo';

  const handleCopyIcs = async () => {
    try {
      await navigator.clipboard.writeText(icsPreview);
      setCopiedIcs(true);
      onNotify('Feed iCalendar (.ics) copiato negli appunti');
      setTimeout(() => setCopiedIcs(false), 2200);
    } catch {
      onNotify('Impossibile copiare automaticamente; usa il pulsante Scarica .ics');
    }
  };

  const handleDownload = () => {
    if (format === 'pdf') {
      const targetRooms =
        roomId === 'all' ? rooms : rooms.filter((r) => r.id === roomId);
      const roomLabel =
        roomId === 'all'
          ? 'Tutte le camere'
          : `Camera ${targetRooms[0]?.id ?? roomId} (${targetRooms[0]?.name ?? ''})`;
      onExportPlanningPdf(activeYear, activeMonthIndex, targetRooms, roomLabel);
      onClose();
      return;
    }

    if (selectedBookings.length === 0) {
      onNotify('Nessuna prenotazione trovata nel periodo selezionato');
      return;
    }

    if (format === 'ics') {
      const res = downloadICalendarFile(
        {
          bookings: selectedBookings,
          rooms,
          guests,
          propertyName,
          propertyAddress,
          roomId,
          includeCancelled,
          includeGuestDetails,
        },
        fileSuffix
      );
      onNotify(`Esportati ${res.count} soggiorni in formato iCalendar (${res.fileName})`);
      onClose();
      return;
    }

    if (format === 'csv') {
      const res = downloadCalendarCsvFile(
        selectedBookings,
        rooms,
        guests,
        fileSuffix
      );
      onNotify(`Esportate ${res.count} prenotazioni in CSV (${res.fileName})`);
      onClose();
      return;
    }

    const res = downloadCalendarJsonFile(
      selectedBookings,
      rooms,
      guests,
      propertyName,
      fileSuffix
    );
    onNotify(`Esportate ${res.count} prenotazioni in JSON (${res.fileName})`);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="calendar-export-modal-title"
    >
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-modal-in">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
              <CalendarIcon className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3
                id="calendar-export-modal-title"
                className="font-display text-lg font-bold text-slate-900 truncate"
              >
                Esporta Dati Calendario
              </h3>
              <p className="text-xs text-slate-500 truncate">
                Sincronizzazione iCal (.ics) per portali OTA, Excel, JSON o Planning PDF
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi finestra esportazione"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 overflow-y-auto">
          {/* Format Selection */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              1. Formato file
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {FORMAT_CARDS.map((card) => {
                const selected = format === card.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => setFormat(card.id)}
                    className={`text-left p-3.5 rounded-xl border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                      selected
                        ? 'border-indigo-600 bg-indigo-50/50 ring-1 ring-indigo-600/20'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {card.title}
                      </span>
                      <span
                        className={`font-mono text-xs font-semibold ${
                          selected ? 'text-indigo-700' : 'text-slate-400'
                        }`}
                      >
                        {card.ext}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                      {card.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scope & Room Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="cal-export-scope"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                2. Periodo da includere
              </label>
              <select
                id="cal-export-scope"
                value={scope}
                disabled={format === 'pdf'}
                onChange={(e) => setScope(e.target.value as CalendarExportScope)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-50 disabled:text-slate-500"
              >
                <option value="active-month">
                  Mese attivo ({activeMonthName} {activeYear})
                </option>
                <option value="all">Tutte le prenotazioni ({allBookings.length})</option>
                <option value="filtered">
                  Solo prenotazioni filtrate ({filteredBookings.length})
                </option>
                <option value="date-range">Intervallo date personalizzato</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="cal-export-room"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                3. Camera / Unità (utile per sync OTA)
              </label>
              <select
                id="cal-export-room"
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="all">Tutte le camere ({rooms.length})</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    Camera {r.id} · {r.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Custom Date Range */}
          {scope === 'date-range' && format !== 'pdf' && (
            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-lg bg-slate-50 border border-slate-200/80">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Data inizio
                </label>
                <input
                  type="date"
                  value={rangeStart}
                  onChange={(e) => setRangeStart(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Data fine
                </label>
                <input
                  type="date"
                  value={rangeEnd}
                  onChange={(e) => setRangeEnd(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* Privacy & Status Checkboxes */}
          {format !== 'pdf' && (
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5 text-xs text-slate-700">
              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeCancelled}
                  onChange={(e) => setIncludeCancelled(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Includi prenotazioni annullate</span>
              </label>

              {format === 'ics' && (
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeGuestDetails}
                    onChange={(e) => setIncludeGuestDetails(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Includi nome ospite e contatti negli eventi .ics</span>
                </label>
              )}
            </div>
          )}

          {/* Export Summary Strip */}
          <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
            <div>
              <div className="text-[11px] font-medium text-slate-500">
                Prenotazioni incluse
              </div>
              <div className="font-mono tabular-nums text-lg font-bold text-slate-900 mt-0.5">
                {exportStats.count}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-slate-500">
                Notti totali
              </div>
              <div className="font-mono tabular-nums text-lg font-bold text-slate-900 mt-0.5">
                {exportStats.nights}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-slate-500">
                Valore soggiorni
              </div>
              <div className="font-mono tabular-nums text-lg font-bold text-indigo-700 mt-0.5">
                € {exportStats.revenue.toLocaleString('it-IT')}
              </div>
            </div>
          </div>

          {/* Live .ics Preview */}
          {format === 'ics' && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <FileTextIcon className="w-3.5 h-3.5 text-slate-400" />
                  Anteprima feed iCalendar (RFC 5545)
                </span>
                <button
                  type="button"
                  onClick={handleCopyIcs}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 hover:text-indigo-800"
                >
                  {copiedIcs ? (
                    <>
                      <CheckIcon className="w-3.5 h-3.5" />
                      Copiato
                    </>
                  ) : (
                    <>
                      <CopyIcon className="w-3.5 h-3.5" />
                      Copia codice .ics
                    </>
                  )}
                </button>
              </div>
              <pre className="p-3 rounded-lg bg-slate-950 text-slate-200 font-mono text-[11px] leading-relaxed max-h-40 overflow-auto border border-slate-800">
                {icsPreview}
              </pre>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            {format === 'ics'
              ? 'Compatibile con Airbnb, Booking.com, Apple Calendar e Google Calendar'
              : format === 'pdf'
                ? `Genera planning visivo di ${activeMonthName} ${activeYear}`
                : 'File pronto per il download immediato'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-200/60 transition-colors"
            >
              Chiudi
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <DownloadIcon className="w-3.5 h-3.5" />
              Scarica {format.toUpperCase()}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CalendarExportModal;
