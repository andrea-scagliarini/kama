import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { exportTouristTaxPdf } from '../services/pdfReportService';
import {
  Booking,
  BookingTaxRecord,
  Guest,
  Room,
  TaxExemptionReason,
  TouristTaxConfig,
} from '../types';
import {
  CalculatorIcon,
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  FileTextIcon,
} from './Icons';

interface TouristTaxCalculatorProps {
  bookings: Booking[];
  guests: Guest[];
  rooms: Room[];
  taxConfig: TouristTaxConfig;
  onUpdateTaxConfig: (next: TouristTaxConfig) => void;
  taxRecords: Record<string, BookingTaxRecord>;
  onUpdateTaxRecord: (bookingId: string, record: BookingTaxRecord) => void;
  onNotify: (msg: string) => void;
}

interface MunicipalityPreset {
  id: string;
  label: string;
  municipality: string;
  rate: number;
  maxNights: number;
  minorAge: number;
}

const MUNICIPALITY_PRESETS: MunicipalityPreset[] = [
  {
    id: 'polignano',
    label: 'Polignano a Mare (€ 2,00 · max 6g)',
    municipality: 'Polignano a Mare (BA)',
    rate: 2.0,
    maxNights: 6,
    minorAge: 12,
  },
  {
    id: 'roma',
    label: 'Roma Capitale B&B (€ 6,00 · max 10g)',
    municipality: 'Roma Capitale',
    rate: 6.0,
    maxNights: 10,
    minorAge: 10,
  },
  {
    id: 'firenze',
    label: 'Firenze (€ 6,00 · max 7g)',
    municipality: 'Firenze',
    rate: 6.0,
    maxNights: 7,
    minorAge: 12,
  },
  {
    id: 'milano',
    label: 'Milano (€ 6,30 · max 14g)',
    municipality: 'Milano',
    rate: 6.3,
    maxNights: 14,
    minorAge: 18,
  },
  {
    id: 'rimini',
    label: 'Rimini (€ 2,50 · max 7g)',
    municipality: 'Rimini',
    rate: 2.5,
    maxNights: 7,
    minorAge: 14,
  },
  {
    id: 'venezia',
    label: 'Venezia (€ 4,00 · max 5g)',
    municipality: 'Venezia',
    rate: 4.0,
    maxNights: 5,
    minorAge: 10,
  },
];

const EXEMPTION_LABELS: Record<TaxExemptionReason, string> = {
  none: 'Nessuna',
  minors: 'Minori',
  disabled: 'Disabilità / Accomp.',
  resident: 'Residente',
  other: 'Altra esenzione',
};

const formatEur = (value: number) =>
  `€ ${new Intl.NumberFormat('it-IT', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)}`;

function diffNights(checkIn: string, checkOut: string): number {
  const s = new Date(checkIn).getTime();
  const e = new Date(checkOut).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return 1;
  return Math.max(1, Math.round((e - s) / (1000 * 60 * 60 * 24)));
}

const TouristTaxCalculator: React.FC<TouristTaxCalculatorProps> = ({
  bookings,
  guests,
  rooms,
  taxConfig,
  onUpdateTaxConfig,
  taxRecords,
  onUpdateTaxRecord,
  onNotify,
}) => {
  // Interactive Simulator State
  const [simNights, setSimNights] = useState<number>(4);
  const [simTotalGuests, setSimTotalGuests] = useState<number>(3);
  const [simExemptGuests, setSimExemptGuests] = useState<number>(1);
  const [simReason, setSimReason] = useState<TaxExemptionReason>('minors');
  const [copiedQuote, setCopiedQuote] = useState<boolean>(false);

  // Ledger filter
  const [collectionFilter, setCollectionFilter] = useState<
    'all' | 'pending' | 'collected'
  >('all');

  const safeSimExempt = Math.min(simExemptGuests, simTotalGuests);
  const simPayingGuests = Math.max(0, simTotalGuests - safeSimExempt);
  const simChargeableNights =
    taxConfig.maxChargeableNights > 0
      ? Math.min(simNights, taxConfig.maxChargeableNights)
      : simNights;
  const simTaxAmount =
    simChargeableNights * simPayingGuests * taxConfig.ratePerPersonPerNight;

  const bookingRows = useMemo(() => {
    return bookings
      .filter((b) => b.status !== 'cancelled')
      .map((b) => {
        const guest = guests.find((g) => g.id === b.guestId);
        const room = rooms.find((r) => r.id === b.roomId);
        const record: BookingTaxRecord = taxRecords[b.id] ?? {
          bookingId: b.id,
          exemptGuests: 0,
          exemptionReason: 'none',
          collected: b.status === 'checked-out',
        };
        const totalNights = diffNights(b.checkIn, b.checkOut);
        const chargeableNights =
          taxConfig.maxChargeableNights > 0
            ? Math.min(totalNights, taxConfig.maxChargeableNights)
            : totalNights;
        const clampedExempt = Math.min(
          Math.max(0, record.exemptGuests),
          b.guestsCount
        );
        const payingGuests = Math.max(0, b.guestsCount - clampedExempt);
        const taxAmount = Number(
          (
            chargeableNights *
            payingGuests *
            taxConfig.ratePerPersonPerNight
          ).toFixed(2)
        );
        const taxableOvernights = chargeableNights * payingGuests;
        const totalOvernights = totalNights * b.guestsCount;
        const exemptOvernights = Math.max(0, totalOvernights - taxableOvernights);

        return {
          booking: b,
          guestName: guest ? `${guest.firstName} ${guest.lastName}` : 'Ospite',
          roomLabel: room ? `${room.id} · ${room.name}` : b.roomId,
          roomId: b.roomId,
          totalNights,
          chargeableNights,
          totalGuests: b.guestsCount,
          exemptGuests: clampedExempt,
          payingGuests,
          exemptionReason:
            clampedExempt === 0 ? 'none' : record.exemptionReason,
          collected: taxAmount === 0 ? true : record.collected,
          taxAmount,
          taxableOvernights,
          exemptOvernights,
        };
      });
  }, [bookings, guests, rooms, taxRecords, taxConfig]);

  const filteredRows = useMemo(() => {
    if (collectionFilter === 'all') return bookingRows;
    if (collectionFilter === 'collected') {
      return bookingRows.filter((r) => r.collected);
    }
    return bookingRows.filter((r) => !r.collected);
  }, [bookingRows, collectionFilter]);

  const totals = useMemo(() => {
    let totalCalculated = 0;
    let totalCollected = 0;
    let totalPending = 0;
    let taxableOvernights = 0;
    let exemptOvernights = 0;

    for (const r of bookingRows) {
      totalCalculated += r.taxAmount;
      if (r.collected) {
        totalCollected += r.taxAmount;
      } else {
        totalPending += r.taxAmount;
      }
      taxableOvernights += r.taxableOvernights;
      exemptOvernights += r.exemptOvernights;
    }

    return {
      totalCalculated,
      totalCollected,
      totalPending,
      taxableOvernights,
      exemptOvernights,
    };
  }, [bookingRows]);

  const roomChartData = useMemo(() => {
    return rooms.map((room) => {
      const rowsForRoom = bookingRows.filter((r) => r.roomId === room.id);
      const incassata = rowsForRoom
        .filter((r) => r.collected)
        .reduce((acc, r) => acc + r.taxAmount, 0);
      const daIncassare = rowsForRoom
        .filter((r) => !r.collected)
        .reduce((acc, r) => acc + r.taxAmount, 0);

      return {
        name: `${room.id}`,
        fullName: `${room.id} · ${room.name}`,
        Incassata: Number(incassata.toFixed(2)),
        'Da incassare': Number(daIncassare.toFixed(2)),
      };
    });
  }, [rooms, bookingRows]);

  const handlePresetChange = (presetId: string) => {
    const preset = MUNICIPALITY_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    onUpdateTaxConfig({
      ...taxConfig,
      municipality: preset.municipality,
      ratePerPersonPerNight: preset.rate,
      maxChargeableNights: preset.maxNights,
      minorExemptionAge: preset.minorAge,
    });
    onNotify(`Parametri comunali caricati: ${preset.municipality}`);
  };

  const handleCopyQuoteNote = () => {
    const note = `Imposta di soggiorno (${taxConfig.municipality}): ${formatEur(taxConfig.ratePerPersonPerNight)} a persona per notte (fino a ${taxConfig.maxChargeableNights} notti consecutive; minori di ${taxConfig.minorExemptionAge} anni esenti). Per ${simTotalGuests} ospiti (${simPayingGuests} paganti) e ${simNights} notti (${simChargeableNights} imponibili): totale ${formatEur(simTaxAmount)} da saldare al check-in.`;
    navigator.clipboard.writeText(note).then(() => {
      setCopiedQuote(true);
      onNotify('Nota tassa di soggiorno copiata');
      setTimeout(() => setCopiedQuote(false), 2000);
    });
  };

  const handleExportCsv = () => {
    const headers = [
      'Comune',
      'Periodo',
      'Ospite',
      'Camera',
      'Check-in',
      'Check-out',
      'Notti totali',
      'Notti imponibili',
      'Ospiti totali',
      'Ospiti esenti',
      'Ospiti paganti',
      'Motivo esenzione',
      'Aliquota (EUR)',
      'Imposta dovuta (EUR)',
      'Stato riscossione',
    ];
    const rows = bookingRows.map((r) => [
      taxConfig.municipality,
      taxConfig.declarationPeriod,
      r.guestName,
      r.roomLabel,
      r.booking.checkIn,
      r.booking.checkOut,
      String(r.totalNights),
      String(r.chargeableNights),
      String(r.totalGuests),
      String(r.exemptGuests),
      String(r.payingGuests),
      EXEMPTION_LABELS[r.exemptionReason],
      taxConfig.ratePerPersonPerNight.toFixed(2),
      r.taxAmount.toFixed(2),
      r.collected ? 'Incassata' : 'Da incassare',
    ]);
    const csvContent =
      '\uFEFF' +
      [headers, ...rows]
        .map((row) =>
          row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(';')
        )
        .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `registro-tassa-soggiorno-${taxConfig.municipality
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    onNotify('Registro CSV tassa di soggiorno esportato');
  };

  const handleExportPdf = () => {
    exportTouristTaxPdf({
      municipality: taxConfig.municipality,
      periodLabel: taxConfig.declarationPeriod,
      ratePerNight: taxConfig.ratePerPersonPerNight,
      maxChargeableNights: taxConfig.maxChargeableNights,
      minorExemptionAge: taxConfig.minorExemptionAge,
      totalCalculatedTax: totals.totalCalculated,
      totalCollectedTax: totals.totalCollected,
      totalPendingTax: totals.totalPending,
      totalTaxableOvernights: totals.taxableOvernights,
      totalExemptOvernights: totals.exemptOvernights,
      rows: bookingRows.map((r) => ({
        guestName: r.guestName,
        roomLabel: r.roomLabel,
        checkIn: r.booking.checkIn,
        checkOut: r.booking.checkOut,
        totalNights: r.totalNights,
        chargeableNights: r.chargeableNights,
        payingGuests: r.payingGuests,
        exemptGuests: r.exemptGuests,
        exemptionLabel: EXEMPTION_LABELS[r.exemptionReason],
        taxAmount: r.taxAmount,
        collectedLabel: r.collected ? 'Incassata' : 'Da incassare',
      })),
    });
    onNotify('Prospetto PDF comunale generato');
  };

  return (
    <div className="space-y-6 animate-view-enter">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Calcolatore Tassa di Soggiorno
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Regole comunali, calcolo automatico per prenotazione con soglia notti ed esenzioni, e prospetti per il riversamento.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <DownloadIcon className="w-3.5 h-3.5" />
            <span>Esporta CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
          >
            <FileTextIcon className="w-3.5 h-3.5" />
            <span>Prospetto PDF Comune</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-sm">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Imposta Totale Calcolata
          </p>
          <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1.5">
            {formatEur(totals.totalCalculated)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Su {bookingRows.length} prenotazioni attive/concluse
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-sm">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Già Incassata
          </p>
          <p className="font-mono tabular-nums text-2xl font-bold text-emerald-700 mt-1.5">
            {formatEur(totals.totalCollected)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Pronta per dichiarazione {taxConfig.declarationPeriod}
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-sm">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Da Incassare al Check-in
          </p>
          <p className="font-mono tabular-nums text-2xl font-bold text-amber-700 mt-1.5">
            {formatEur(totals.totalPending)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Soggiorni confermati o in corso
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-sm">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Pernottamenti Imponibili
          </p>
          <p className="font-mono tabular-nums text-2xl font-bold text-indigo-700 mt-1.5">
            {totals.taxableOvernights}
          </p>
          <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            {totals.exemptOvernights} esenti o oltre soglia {taxConfig.maxChargeableNights}g
          </p>
        </div>
      </div>

      {/* Config + Simulator + Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Municipal Regulation Config */}
        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200/80 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Regolamento Comunale
              </h3>
              <p className="text-xs text-slate-500">
                Aliquota, soglia notti consecutive ed esenzioni attive
              </p>
            </div>
            <CalculatorIcon className="w-5 h-5 text-indigo-600 shrink-0" />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Carica tariffario rapido Comune italiano
            </label>
            <select
              value={
                MUNICIPALITY_PRESETS.find(
                  (p) => p.municipality === taxConfig.municipality
                )?.id ?? ''
              }
              onChange={(e) => handlePresetChange(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:border-indigo-500 focus:outline-none"
            >
              <option value="" disabled>
                Seleziona un Comune preset o personalizza sotto...
              </option>
              {MUNICIPALITY_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Comune / Ente
              </label>
              <input
                type="text"
                value={taxConfig.municipality}
                onChange={(e) =>
                  onUpdateTaxConfig({ ...taxConfig, municipality: e.target.value })
                }
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Periodo Dichiarazione
              </label>
              <input
                type="text"
                value={taxConfig.declarationPeriod}
                onChange={(e) =>
                  onUpdateTaxConfig({
                    ...taxConfig,
                    declarationPeriod: e.target.value,
                  })
                }
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Aliquota (€ / persona / notte)
              </label>
              <input
                type="number"
                step="0.10"
                min="0"
                max="20"
                value={taxConfig.ratePerPersonPerNight}
                onChange={(e) =>
                  onUpdateTaxConfig({
                    ...taxConfig,
                    ratePerPersonPerNight: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Max notti imponibili (0 = illimitate)
              </label>
              <input
                type="number"
                min="0"
                max="30"
                value={taxConfig.maxChargeableNights}
                onChange={(e) =>
                  onUpdateTaxConfig({
                    ...taxConfig,
                    maxChargeableNights: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700">
                Esenzione minori fino a (anni non compiuti)
              </span>
              <input
                type="number"
                min="0"
                max="21"
                value={taxConfig.minorExemptionAge}
                onChange={(e) =>
                  onUpdateTaxConfig({
                    ...taxConfig,
                    minorExemptionAge: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-16 px-2 py-1 text-right text-xs font-mono tabular-nums border border-slate-200 rounded-md"
              />
            </div>

            <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
              <span>Disabili non autosufficienti + 1 accompagnatore</span>
              <input
                type="checkbox"
                checked={taxConfig.exemptDisabledAndCompanion}
                onChange={(e) =>
                  onUpdateTaxConfig({
                    ...taxConfig,
                    exemptDisabledAndCompanion: e.target.checked,
                  })
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
            </label>

            <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
              <span>Residenti nel Comune di {taxConfig.municipality}</span>
              <input
                type="checkbox"
                checked={taxConfig.exemptResidents}
                onChange={(e) =>
                  onUpdateTaxConfig({
                    ...taxConfig,
                    exemptResidents: e.target.checked,
                  })
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
            </label>

            <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
              <span>Forze dell&apos;ordine e autisti gruppi turistici</span>
              <input
                type="checkbox"
                checked={taxConfig.exemptLawEnforcement}
                onChange={(e) =>
                  onUpdateTaxConfig({
                    ...taxConfig,
                    exemptLawEnforcement: e.target.checked,
                  })
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
            </label>
          </div>
        </div>

        {/* Right: Stay Simulator + Room Breakdown Chart */}
        <div className="lg:col-span-7 space-y-6">
          {/* Quick Stay Simulator */}
          <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Simulatore Rapido Preventivo
                </h3>
                <p className="text-xs text-slate-500">
                  Calcola istantaneamente l&apos;imposta per preventivi telefonici o diretti
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyQuoteNote}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
              >
                {copiedQuote ? (
                  <>
                    <CheckIcon className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Copiata</span>
                  </>
                ) : (
                  <>
                    <CopyIcon className="w-3.5 h-3.5" />
                    <span>Copia nota preventivo</span>
                  </>
                )}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Notti soggiorno
                </label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={simNights}
                  onChange={(e) => setSimNights(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Ospiti totali
                </label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={simTotalGuests}
                  onChange={(e) => {
                    const nextTotal = Math.max(1, Number(e.target.value) || 1);
                    setSimTotalGuests(nextTotal);
                    if (simExemptGuests > nextTotal) setSimExemptGuests(nextTotal);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Ospiti esenti
                </label>
                <input
                  type="number"
                  min={0}
                  max={simTotalGuests}
                  value={safeSimExempt}
                  onChange={(e) =>
                    setSimExemptGuests(
                      Math.min(simTotalGuests, Math.max(0, Number(e.target.value) || 0))
                    )
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Motivo esenzione
                </label>
                <select
                  value={simReason}
                  onChange={(e) => setSimReason(e.target.value as TaxExemptionReason)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:border-indigo-500 focus:outline-none"
                >
                  {(Object.keys(EXEMPTION_LABELS) as TaxExemptionReason[]).map(
                    (key) => (
                      <option key={key} value={key}>
                        {EXEMPTION_LABELS[key]}
                      </option>
                    )
                  )}
                </select>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                  Formula di calcolo applicata
                </div>
                <div className="font-mono tabular-nums text-xs sm:text-sm text-slate-200">
                  {simChargeableNights} notti imp.{' '}
                  {simNights > simChargeableNights && (
                    <span className="text-amber-300">
                      (su {simNights}, cap comunale)
                    </span>
                  )}{' '}
                  × {simPayingGuests} paganti × {formatEur(taxConfig.ratePerPersonPerNight)}
                </div>
              </div>
              <div className="text-left sm:text-right shrink-0">
                <div className="text-[11px] text-indigo-300 font-semibold">
                  Totale Imposta
                </div>
                <div className="font-mono tabular-nums text-2xl font-bold text-white">
                  {formatEur(simTaxAmount)}
                </div>
              </div>
            </div>
          </div>

          {/* Room Tax Distribution Chart */}
          <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Ripartizione Imposta per Camera
                </h3>
                <p className="text-xs text-slate-500">
                  Confronto tra quote già riscosse e quote da incassare al check-in
                </p>
              </div>
            </div>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={roomChartData}
                  margin={{ top: 6, right: 10, left: -12, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#e2e8f0"
                  />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 12, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `€${v}`}
                  />
                  <Tooltip
                    formatter={(value: number | string | undefined) => [
                      formatEur(Number(value ?? 0)),
                      '',
                    ]}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar
                    dataKey="Incassata"
                    stackId="tax"
                    fill="#059669"
                    radius={[0, 0, 0, 0]}
                  />
                  <Bar
                    dataKey="Da incassare"
                    stackId="tax"
                    fill="#d97706"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      {/* Live Booking Tax Ledger */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Registro Imposta sulle Prenotazioni
            </h3>
            <p className="text-xs text-slate-500">
              Regola il numero di ospiti esenti per ogni prenotazione e registra l&apos;avvenuto incasso.
            </p>
          </div>

          <div className="inline-flex bg-slate-100 p-1 rounded-lg text-xs font-semibold">
            {(
              [
                { id: 'all', label: `Tutte (${bookingRows.length})` },
                {
                  id: 'pending',
                  label: `Da incassare (${bookingRows.filter((r) => !r.collected).length})`,
                },
                {
                  id: 'collected',
                  label: `Incassate (${bookingRows.filter((r) => r.collected).length})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCollectionFilter(tab.id)}
                className={`px-3 py-1.5 rounded-md transition-colors ${
                  collectionFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Ospite &amp; Camera</th>
                <th className="py-3 px-4">Periodo</th>
                <th className="py-3 px-4 text-right">Notti (Imp.)</th>
                <th className="py-3 px-4 text-center">Esenti / Tot.</th>
                <th className="py-3 px-4">Motivo Esenzione</th>
                <th className="py-3 px-4 text-right">Imposta</th>
                <th className="py-3 px-4 text-right">Riscossione</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredRows.map((row) => {
                const currentRecord: BookingTaxRecord = taxRecords[row.booking.id] ?? {
                  bookingId: row.booking.id,
                  exemptGuests: row.exemptGuests,
                  exemptionReason: row.exemptionReason,
                  collected: row.collected,
                };

                return (
                  <tr key={row.booking.id} className="hover:bg-slate-50/80">
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900">
                        {row.guestName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {row.roomLabel}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {row.booking.checkIn} → {row.booking.checkOut}
                    </td>

                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                      <span>{row.totalNights}</span>
                      <span className="text-slate-400">
                        {' '}
                        ({row.chargeableNights} imp.)
                      </span>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="flex items-center justify-center gap-1.5 font-mono tabular-nums">
                        <button
                          type="button"
                          aria-label={`Riduci esenti per ${row.guestName}`}
                          disabled={row.exemptGuests <= 0}
                          onClick={() => {
                            const nextExempt = Math.max(0, row.exemptGuests - 1);
                            onUpdateTaxRecord(row.booking.id, {
                              ...currentRecord,
                              exemptGuests: nextExempt,
                              exemptionReason:
                                nextExempt === 0
                                  ? 'none'
                                  : currentRecord.exemptionReason === 'none'
                                  ? 'minors'
                                  : currentRecord.exemptionReason,
                            });
                          }}
                          className="w-6 h-6 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                        >
                          -
                        </button>
                        <span className="min-w-[44px] text-center font-semibold text-slate-900">
                          {row.exemptGuests} / {row.totalGuests}
                        </span>
                        <button
                          type="button"
                          aria-label={`Aumenta esenti per ${row.guestName}`}
                          disabled={row.exemptGuests >= row.totalGuests}
                          onClick={() => {
                            const nextExempt = Math.min(
                              row.totalGuests,
                              row.exemptGuests + 1
                            );
                            onUpdateTaxRecord(row.booking.id, {
                              ...currentRecord,
                              exemptGuests: nextExempt,
                              exemptionReason:
                                currentRecord.exemptionReason === 'none'
                                  ? 'minors'
                                  : currentRecord.exemptionReason,
                            });
                          }}
                          className="w-6 h-6 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                        >
                          +
                        </button>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <select
                        aria-label={`Motivo esenzione per ${row.guestName}`}
                        disabled={row.exemptGuests === 0}
                        value={row.exemptionReason}
                        onChange={(e) =>
                          onUpdateTaxRecord(row.booking.id, {
                            ...currentRecord,
                            exemptionReason: e.target.value as TaxExemptionReason,
                          })
                        }
                        className="px-2 py-1 text-xs border border-slate-200 rounded-md bg-white disabled:bg-slate-50 disabled:text-slate-400"
                      >
                        {(Object.keys(EXEMPTION_LABELS) as TaxExemptionReason[]).map(
                          (reason) => (
                            <option key={reason} value={reason}>
                              {EXEMPTION_LABELS[reason]}
                            </option>
                          )
                        )}
                      </select>
                    </td>

                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                      {formatEur(row.taxAmount)}
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          const nextCollected = !row.collected;
                          onUpdateTaxRecord(row.booking.id, {
                            ...currentRecord,
                            collected: nextCollected,
                          });
                          onNotify(
                            nextCollected
                              ? `Tassa segnata come incassata (${row.guestName})`
                              : `Tassa riportata da incassare (${row.guestName})`
                          );
                        }}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                          row.collected
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                        }`}
                      >
                        {row.collected ? 'Incassata' : 'Da incassare'}
                      </button>
                    </td>
                  </tr>
                );
              })}

              {filteredRows.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="py-8 text-center text-xs text-slate-500"
                  >
                    Nessuna prenotazione trovata per questo filtro.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default TouristTaxCalculator;
