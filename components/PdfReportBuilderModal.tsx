import React, { useEffect, useMemo, useState } from 'react';
import {
  CHANNEL_REVENUE_SHARES,
  MONTHLY_METRICS_BY_YEAR,
} from '../constants';
import { exportConsolidatedCustomPdf } from '../services/pdfReportService';
import {
  Booking,
  BookingTaxRecord,
  Guest,
  GuestReview,
  LoyaltyConfig,
  LoyaltyTransaction,
  MaintenanceTicket,
  Room,
  TouristTaxConfig,
} from '../types';
import { CheckIcon, CloseIcon, FileTextIcon } from './Icons';

interface PdfReportBuilderModalProps {
  isOpen: boolean;
  onClose: () => void;
  propertyName?: string;
  initialYear?: '2026' | '2025';
  rooms: Room[];
  bookings: Booking[];
  guests?: Guest[];
  maintenanceTickets?: MaintenanceTicket[];
  reviews?: GuestReview[];
  taxConfig?: TouristTaxConfig;
  taxRecords?: Record<string, BookingTaxRecord>;
  loyaltyConfig?: LoyaltyConfig;
  loyaltyTransactions?: LoyaltyTransaction[];
  onNotify?: (message: string) => void;
}

type BuilderPeriod = 'all' | 'h1' | 'h2' | 'peak' | 'q4';

const PERIOD_LABELS: Record<BuilderPeriod, string> = {
  all: 'Anno completo (12 Mesi)',
  h1: '1° Semestre (Gen–Giu)',
  h2: '2° Semestre (Lug–Dic)',
  peak: 'Alta Stagione (Mag–Set)',
  q4: '4° Trimestre (Ott–Dic)',
};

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

const BOOKING_STATUS_LABELS: Record<Booking['status'], string> = {
  confirmed: 'Confermata',
  'checked-in': 'Check-in',
  'checked-out': 'Check-out',
  pending: 'In attesa',
  cancelled: 'Annullata',
};

const AVG_OTA_RATE = CHANNEL_REVENUE_SHARES.reduce(
  (acc, c) => acc + (c.sharePct / 100) * c.commissionRate,
  0
);

const calcNights = (checkIn: string, checkOut: string): number => {
  const s = new Date(checkIn).getTime();
  const e = new Date(checkOut).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return 1;
  return Math.max(1, Math.round((e - s) / (1000 * 60 * 60 * 24)));
};

const PdfReportBuilderModal: React.FC<PdfReportBuilderModalProps> = ({
  isOpen,
  onClose,
  propertyName = 'Villa Alba Marina B&B',
  initialYear = '2026',
  rooms,
  bookings,
  guests = [],
  maintenanceTickets = [],
  reviews = [],
  taxConfig,
  taxRecords = {},
  loyaltyConfig,
  loyaltyTransactions = [],
  onNotify,
}) => {
  const [reportTitle, setReportTitle] = useState(
    'Report Gestionale Consolidato'
  );
  const [selectedYear, setSelectedYear] = useState<'2026' | '2025'>(initialYear);
  const [period, setPeriod] = useState<BuilderPeriod>('all');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>(
    'portrait'
  );
  const [customNotes, setCustomNotes] = useState('');
  const [sections, setSections] = useState({
    kpis: true,
    monthlyFinancials: true,
    roomPerformance: true,
    bookingsRoster: true,
    maintenanceAndQuality: true,
    taxAndLoyalty: true,
  });

  useEffect(() => {
    if (isOpen) {
      setSelectedYear(initialYear);
    }
  }, [isOpen, initialYear]);

  const filteredMonthly = useMemo(() => {
    const raw = MONTHLY_METRICS_BY_YEAR[selectedYear];
    if (period === 'h1') return raw.filter((m) => m.monthIndex <= 5);
    if (period === 'h2') return raw.filter((m) => m.monthIndex >= 6);
    if (period === 'peak')
      return raw.filter((m) => m.monthIndex >= 4 && m.monthIndex <= 8);
    if (period === 'q4') return raw.filter((m) => m.monthIndex >= 9);
    return raw;
  }, [selectedYear, period]);

  const activeSectionsCount = useMemo(
    () => Object.values(sections).filter(Boolean).length,
    [sections]
  );

  if (!isOpen) return null;

  const toggleSection = (key: keyof typeof sections) => {
    setSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleGeneratePdf = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeSectionsCount === 0) {
      onNotify?.('Seleziona almeno una sezione da includere nel PDF');
      return;
    }

    const totalNightsSold = filteredMonthly.reduce((s, m) => s + m.nightsSold, 0);
    const totalAvailNights = filteredMonthly.reduce(
      (s, m) => s + m.totalAvailableNights,
      0
    );
    const totalGrossRevenue = filteredMonthly.reduce(
      (s, m) => s + m.estimatedRevenue,
      0
    );
    const totalOtaFees = Math.round(totalGrossRevenue * AVG_OTA_RATE);
    const totalNetRevenue = totalGrossRevenue - totalOtaFees;
    const avgOccupancyPct =
      totalAvailNights > 0 ? (totalNightsSold / totalAvailNights) * 100 : 0;
    const avgRevpar =
      totalAvailNights > 0 ? Math.round(totalGrossRevenue / totalAvailNights) : 0;
    const weightedAdr =
      totalNightsSold > 0 ? Math.round(totalGrossRevenue / totalNightsSold) : 0;

    const avgSentimentScore =
      reviews.length > 0
        ? Math.round(reviews.reduce((s, r) => s + r.score, 0) / reviews.length)
        : null;
    const openMaintenanceCount = maintenanceTickets.filter(
      (t) => t.status !== 'resolved'
    ).length;

    const activeBookings = bookings.filter((b) => b.status !== 'cancelled');
    const roomRows = rooms
      .map((room) => {
        const rb = activeBookings.filter((b) => b.roomId === room.id);
        const nights = rb.reduce(
          (sum, b) => sum + calcNights(b.checkIn, b.checkOut),
          0
        );
        const revenue = rb.reduce((sum, b) => sum + b.totalPrice, 0);
        return {
          id: room.id,
          name: room.name,
          typeLabel: ROOM_TYPE_LABELS[room.type],
          basePrice: room.price,
          bookingsCount: rb.length,
          nights,
          revenue,
          statusLabel: ROOM_STATUS_LABELS[room.status],
        };
      })
      .sort((a, b) => b.revenue - a.revenue);

    const bookingRows = bookings.map((b) => {
      const g = guests.find((item) => item.id === b.guestId);
      const r = rooms.find((item) => item.id === b.roomId);
      return {
        guestName: g ? `${g.firstName} ${g.lastName}` : `Ospite ${b.guestId}`,
        roomLabel: r ? `${r.id} · ${r.name}` : b.roomId,
        checkIn: b.checkIn,
        checkOut: b.checkOut,
        nights: calcNights(b.checkIn, b.checkOut),
        totalPrice: b.totalPrice,
        statusLabel: BOOKING_STATUS_LABELS[b.status],
      };
    });

    const rate = taxConfig?.ratePerPersonPerNight ?? 2.0;
    const maxNights = taxConfig?.maxChargeableNights ?? 6;
    let estimatedTaxTotal = 0;
    let collectedTaxTotal = 0;
    activeBookings.forEach((b) => {
      const nights = Math.min(calcNights(b.checkIn, b.checkOut), maxNights);
      const rec = taxRecords[b.id];
      const exempt = rec?.exemptGuests ?? 0;
      const taxableGuests = Math.max(0, b.guestsCount - exempt);
      const due = taxableGuests * nights * rate;
      estimatedTaxTotal += due;
      if (rec?.collected) {
        collectedTaxTotal += due;
      }
    });

    const enrolledGuestsCount = guests.filter(
      (g) => typeof g.loyaltyPoints === 'number' || g.loyaltyTier
    ).length;
    const totalPointsIssued = loyaltyTransactions
      .filter((t) => t.points > 0)
      .reduce((s, t) => s + t.points, 0);

    exportConsolidatedCustomPdf({
      reportTitle,
      propertyName,
      year: selectedYear,
      periodLabel: PERIOD_LABELS[period],
      orientation,
      customNotes,
      sections,
      kpis: {
        avgOccupancyPct,
        totalGrossRevenue,
        totalNetRevenue,
        avgRevpar,
        weightedAdr,
        totalNightsSold,
        avgSentimentScore,
        openMaintenanceCount,
      },
      monthlyRows: filteredMonthly.map((m) => {
        const otaFees = Math.round(m.estimatedRevenue * AVG_OTA_RATE);
        const revpar =
          m.totalAvailableNights > 0
            ? Math.round(m.estimatedRevenue / m.totalAvailableNights)
            : 0;
        const touristTax = Math.round(m.nightsSold * 1.85 * rate);
        return {
          fullMonth: m.fullMonth,
          nightsSold: m.nightsSold,
          occupancyRate: m.occupancyRate,
          adr: m.adr,
          revpar,
          grossRevenue: m.estimatedRevenue,
          otaFees,
          netRevenue: m.estimatedRevenue - otaFees,
          touristTax,
        };
      }),
      roomRows,
      bookingRows,
      maintenanceRows: maintenanceTickets.map((t) => ({
        roomId: t.roomId,
        title: t.title,
        priority: t.priority,
        status: t.status,
        estimatedCost: t.estimatedCost,
        reportedAt: t.reportedAt,
      })),
      reviewsSummary: {
        totalReviews: reviews.length,
        avgScore: avgSentimentScore,
        positiveCount: reviews.filter((r) => r.sentiment === 'positive').length,
        criticalCount: reviews.filter((r) => r.sentiment === 'negative').length,
      },
      taxAndLoyaltySummary: {
        municipality: taxConfig?.municipality ?? 'Polignano a Mare (BA)',
        declarationPeriod: taxConfig?.declarationPeriod ?? 'Dicembre 2026',
        estimatedTaxTotal,
        collectedTaxTotal,
        loyaltyProgramName:
          loyaltyConfig?.programName ?? 'Club Alba Marina Rewards',
        totalPointsIssued,
        enrolledGuestsCount: enrolledGuestsCount || guests.length,
      },
    });

    onNotify?.(`Report PDF personalizzato (${selectedYear}) generato e scaricato`);
    onClose();
  };

  const sectionItems: {
    key: keyof typeof sections;
    title: string;
    detail: string;
  }[] = [
    {
      key: 'kpis',
      title: 'Riepilogo KPI Principali',
      detail: 'Occupazione media, fatturato lordo/netto, RevPAR, ADR e qualità',
    },
    {
      key: 'monthlyFinancials',
      title: 'Dettaglio Economico Mensile',
      detail: `${filteredMonthly.length} mesi · Lordo, commissioni OTA, netto e tassa stimata`,
    },
    {
      key: 'roomPerformance',
      title: 'Performance per Camera',
      detail: `${rooms.length} camere · Tariffe, notti prenotate e incassi attivi`,
    },
    {
      key: 'bookingsRoster',
      title: 'Registro Soggiorni e Prenotazioni',
      detail: `${bookings.length} prenotazioni registrate con date e stato`,
    },
    {
      key: 'maintenanceAndQuality',
      title: 'Manutenzioni & Sentiment Ospiti',
      detail: `${maintenanceTickets.length} interventi tecnici · ${reviews.length} recensioni analizzate`,
    },
    {
      key: 'taxAndLoyalty',
      title: 'Tassa di Soggiorno & Programma Fedeltà',
      detail: 'Stima riscossione comunale e riepilogo punti programma fedeltà',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-builder-title"
    >
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden animate-modal-in">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h3
              id="pdf-builder-title"
              className="font-display text-lg font-bold text-slate-900"
            >
              Esportazione Report PDF Personalizzato
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Seleziona periodo, impaginazione e sezioni da includere nel documento A4
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi configuratore PDF"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleGeneratePdf} className="flex-1 overflow-y-auto p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Titolo Intestazione Report
              </label>
              <input
                type="text"
                required
                value={reportTitle}
                onChange={(e) => setReportTitle(e.target.value)}
                placeholder="Es. Report Trimestrale Direzione"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Anno di Riferimento
              </label>
              <div className="inline-flex w-full p-1 bg-slate-100 rounded-lg border border-slate-200/80">
                {(['2026', '2025'] as const).map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => setSelectedYear(yr)}
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      selectedYear === yr
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {yr}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Orientamento Pagina A4
              </label>
              <div className="inline-flex w-full p-1 bg-slate-100 rounded-lg border border-slate-200/80">
                {(
                  [
                    { id: 'portrait', label: 'Verticale' },
                    { id: 'landscape', label: 'Orizzontale' },
                  ] as const
                ).map((ori) => (
                  <button
                    key={ori.id}
                    type="button"
                    onClick={() => setOrientation(ori.id)}
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      orientation === ori.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {ori.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Periodo Finanziario Inclusivo
              </label>
              <select
                value={period}
                onChange={(e) => setPeriod(e.target.value as BuilderPeriod)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                {Object.entries(PERIOD_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-800">
                Sezioni del Documento ({activeSectionsCount}/6 selezionate)
              </span>
              <button
                type="button"
                onClick={() => {
                  const allSelected = activeSectionsCount === 6;
                  setSections({
                    kpis: !allSelected,
                    monthlyFinancials: !allSelected,
                    roomPerformance: !allSelected,
                    bookingsRoster: !allSelected,
                    maintenanceAndQuality: !allSelected,
                    taxAndLoyalty: !allSelected,
                  });
                }}
                className="text-xs font-semibold text-indigo-700 hover:text-indigo-800"
              >
                {activeSectionsCount === 6 ? 'Deseleziona tutte' : 'Seleziona tutte'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {sectionItems.map((item) => {
                const checked = sections[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => toggleSection(item.key)}
                    className={`text-left p-3 rounded-lg border transition-colors flex items-start gap-2.5 ${
                      checked
                        ? 'bg-indigo-50/50 border-indigo-300 text-slate-900'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                        checked
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'bg-white border-slate-300'
                      }`}
                    >
                      {checked && <CheckIcon className="w-3 h-3" />}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {item.detail}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Note / Osservazioni del Gestore (opzionale)
            </label>
            <textarea
              rows={2}
              value={customNotes}
              onChange={(e) => setCustomNotes(e.target.value)}
              placeholder="Aggiungi un commento riepilogativo da stampare in apertura del PDF..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 resize-none"
            />
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              Formato A4 · {orientation === 'portrait' ? 'Verticale' : 'Orizzontale'} ·{' '}
              {activeSectionsCount} sezioni
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
              >
                Annulla
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap"
              >
                <FileTextIcon className="w-3.5 h-3.5" />
                Genera e Scarica PDF
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

export default PdfReportBuilderModal;
