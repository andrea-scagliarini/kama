import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CHANNEL_REVENUE_SHARES,
  MONTHLY_METRICS_BY_YEAR,
} from '../constants';
import { exportRevenueReportPdf } from '../services/pdfReportService';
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
import { DownloadIcon, FileTextIcon, SlidersIcon } from './Icons';
import PdfReportBuilderModal from './PdfReportBuilderModal';

interface RevenueReportProps {
  rooms: Room[];
  bookings?: Booking[];
  guests?: Guest[];
  maintenanceTickets: MaintenanceTicket[];
  reviews?: GuestReview[];
  taxConfig?: TouristTaxConfig;
  taxRecords?: Record<string, BookingTaxRecord>;
  loyaltyConfig?: LoyaltyConfig;
  loyaltyTransactions?: LoyaltyTransaction[];
  propertyName?: string;
  onNotify: (message: string) => void;
}

type ReportYear = '2026' | '2025';
type QuarterFilter = 'all' | 'q1' | 'q2' | 'q3' | 'q4';
type MainChartMode = 'comparison' | 'cumulative' | 'unit-economics';

const AVG_OTA_COMMISSION_RATE = CHANNEL_REVENUE_SHARES.reduce(
  (acc, c) => acc + (c.sharePct / 100) * c.commissionRate,
  0
);

const TOURIST_TAX_PER_NIGHT = 2.5;
const AVG_GUESTS_PER_ROOM = 1.85;

const formatCurrency = (val: number): string =>
  new Intl.NumberFormat('it-IT', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(val);

interface FinancialRow {
  month: string;
  fullMonth: string;
  monthIndex: number;
  nightsSold: number;
  totalAvailableNights: number;
  adr: number;
  revpar: number;
  grossRevenue: number;
  prevYearRevenue: number;
  otaFees: number;
  netRevenue: number;
  touristTax: number;
  yoyGrowthPct: number;
  cumGrossRevenue: number;
  cumNetRevenue: number;
  cumOtaFees: number;
}

const RevenueComparisonTooltip: React.FC<{
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: FinancialRow }>;
}> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-lg text-xs min-w-[230px]">
      <div className="font-semibold text-slate-900 mb-2 pb-1.5 border-b border-slate-100 flex items-center justify-between">
        <span>{row.fullMonth}</span>
        <span className="font-mono tabular-nums text-slate-500">
          RevPAR {formatCurrency(row.revpar)}
        </span>
      </div>
      <div className="space-y-1.5">
        <div className="flex justify-between gap-4">
          <span className="text-slate-600">Entrate lorde</span>
          <span className="font-mono tabular-nums font-semibold text-indigo-700">
            {formatCurrency(row.grossRevenue)}
          </span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-slate-500">Anno precedente</span>
          <span className="font-mono tabular-nums text-slate-700">
            {formatCurrency(row.prevYearRevenue)}
          </span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-slate-500">Commissioni OTA</span>
          <span className="font-mono tabular-nums text-amber-700">
            -{formatCurrency(row.otaFees)}
          </span>
        </div>
        <div className="flex justify-between gap-4 pt-1 border-t border-slate-100">
          <span className="text-slate-700 font-medium">Entrate nette</span>
          <span className="font-mono tabular-nums font-semibold text-emerald-700">
            {formatCurrency(row.netRevenue)}
          </span>
        </div>
      </div>
    </div>
  );
};

const CumulativeTooltip: React.FC<{
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: FinancialRow }>;
}> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-lg text-xs min-w-[225px]">
      <div className="font-semibold text-slate-900 mb-2 pb-1.5 border-b border-slate-100">
        Cumulativo fino a {row.fullMonth}
      </div>
      <div className="space-y-1.5">
        <div className="flex justify-between gap-4">
          <span className="text-slate-600">Lordo cumulato</span>
          <span className="font-mono tabular-nums font-semibold text-indigo-700">
            {formatCurrency(row.cumGrossRevenue)}
          </span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-slate-600">Netto cumulato</span>
          <span className="font-mono tabular-nums font-semibold text-emerald-700">
            {formatCurrency(row.cumNetRevenue)}
          </span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-slate-500">OTA accumulate</span>
          <span className="font-mono tabular-nums text-amber-700">
            -{formatCurrency(row.cumOtaFees)}
          </span>
        </div>
      </div>
    </div>
  );
};

const UnitEconomicsTooltip: React.FC<{
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: FinancialRow }>;
}> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-lg text-xs min-w-[215px]">
      <div className="font-semibold text-slate-900 mb-2 pb-1.5 border-b border-slate-100">
        {row.fullMonth} · {row.nightsSold} notti
      </div>
      <div className="space-y-1.5">
        <div className="flex justify-between gap-4">
          <span className="text-slate-600">Tariffa ADR</span>
          <span className="font-mono tabular-nums font-semibold text-indigo-700">
            {formatCurrency(row.adr)}
          </span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-slate-600">RevPAR</span>
          <span className="font-mono tabular-nums font-semibold text-emerald-700">
            {formatCurrency(row.revpar)}
          </span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-slate-500">Tassa soggiorno</span>
          <span className="font-mono tabular-nums text-slate-700">
            {formatCurrency(row.touristTax)}
          </span>
        </div>
      </div>
    </div>
  );
};

const RevenueReport: React.FC<RevenueReportProps> = ({
  rooms,
  bookings = [],
  guests = [],
  maintenanceTickets,
  reviews = [],
  taxConfig,
  taxRecords,
  loyaltyConfig,
  loyaltyTransactions,
  propertyName,
  onNotify,
}) => {
  const [selectedYear, setSelectedYear] = useState<ReportYear>('2026');
  const [quarterFilter, setQuarterFilter] = useState<QuarterFilter>('all');
  const [chartMode, setChartMode] = useState<MainChartMode>('comparison');
  const [pdfBuilderOpen, setPdfBuilderOpen] = useState<boolean>(false);
  const [selectedChannel, setSelectedChannel] = useState<string | null>(null);

  const financialRows = useMemo<FinancialRow[]>(() => {
    const currentYearData = MONTHLY_METRICS_BY_YEAR[selectedYear];
    const prevYearData = MONTHLY_METRICS_BY_YEAR['2025'];

    const filtered = currentYearData.filter((m) => {
      if (quarterFilter === 'q1') return m.monthIndex >= 1 && m.monthIndex <= 3;
      if (quarterFilter === 'q2') return m.monthIndex >= 4 && m.monthIndex <= 6;
      if (quarterFilter === 'q3') return m.monthIndex >= 7 && m.monthIndex <= 9;
      if (quarterFilter === 'q4') return m.monthIndex >= 10 && m.monthIndex <= 12;
      return true;
    });

    let runningGross = 0;
    let runningNet = 0;
    let runningOta = 0;

    return filtered.map((m) => {
      const prevMatch = prevYearData.find((p) => p.monthIndex === m.monthIndex);
      const prevRev =
        selectedYear === '2026'
          ? prevMatch?.estimatedRevenue ?? m.estimatedRevenue
          : Math.round(m.estimatedRevenue * 0.9);
      const gross = m.estimatedRevenue;
      const otaFees = Math.round(gross * AVG_OTA_COMMISSION_RATE);
      const net = gross - otaFees;
      const revpar =
        m.totalAvailableNights > 0
          ? Math.round(gross / m.totalAvailableNights)
          : 0;
      const touristTax = Math.round(
        m.nightsSold * AVG_GUESTS_PER_ROOM * TOURIST_TAX_PER_NIGHT
      );
      const yoyGrowthPct =
        prevRev > 0 ? Math.round(((gross - prevRev) / prevRev) * 1000) / 10 : 0;

      runningGross += gross;
      runningNet += net;
      runningOta += otaFees;

      return {
        month: m.month,
        fullMonth: m.fullMonth,
        monthIndex: m.monthIndex,
        nightsSold: m.nightsSold,
        totalAvailableNights: m.totalAvailableNights,
        adr: m.adr,
        revpar,
        grossRevenue: gross,
        prevYearRevenue: prevRev,
        otaFees,
        netRevenue: net,
        touristTax,
        yoyGrowthPct,
        cumGrossRevenue: runningGross,
        cumNetRevenue: runningNet,
        cumOtaFees: runningOta,
      };
    });
  }, [selectedYear, quarterFilter]);

  const totals = useMemo(() => {
    const totalGross = financialRows.reduce((a, r) => a + r.grossRevenue, 0);
    const totalPrev = financialRows.reduce((a, r) => a + r.prevYearRevenue, 0);
    const totalOta = financialRows.reduce((a, r) => a + r.otaFees, 0);
    const totalNet = financialRows.reduce((a, r) => a + r.netRevenue, 0);
    const totalNights = financialRows.reduce((a, r) => a + r.nightsSold, 0);
    const totalAvailable = financialRows.reduce(
      (a, r) => a + r.totalAvailableNights,
      0
    );
    const totalTouristTax = financialRows.reduce((a, r) => a + r.touristTax, 0);
    const maintenanceCost = maintenanceTickets.reduce(
      (a, t) => a + t.estimatedCost,
      0
    );
    const operatingMargin = Math.max(0, totalNet - maintenanceCost);
    const avgRevpar = totalAvailable > 0 ? Math.round(totalGross / totalAvailable) : 0;
    const avgAdr = totalNights > 0 ? Math.round(totalGross / totalNights) : 0;
    const yoyTotalPct =
      totalPrev > 0 ? ((totalGross - totalPrev) / totalPrev) * 100 : 0;

    return {
      totalGross,
      totalPrev,
      totalOta,
      totalNet,
      totalNights,
      totalTouristTax,
      maintenanceCost,
      operatingMargin,
      avgRevpar,
      avgAdr,
      yoyTotalPct,
    };
  }, [financialRows, maintenanceTickets]);

  const channelBreakdown = useMemo(() => {
    return CHANNEL_REVENUE_SHARES.map((ch) => {
      const gross = Math.round(totals.totalGross * (ch.sharePct / 100));
      const fees = Math.round(gross * ch.commissionRate);
      return {
        ...ch,
        gross,
        fees,
        net: gross - fees,
      };
    });
  }, [totals.totalGross]);

  const marginCompositionChartData = useMemo(
    () => [
      { label: 'Lordo', value: totals.totalGross, fill: '#4f46e5' },
      { label: 'Comm. OTA', value: totals.totalOta, fill: '#f59e0b' },
      { label: 'Manutenzioni', value: totals.maintenanceCost, fill: '#e11d48' },
      { label: 'Margine Netto', value: totals.operatingMargin, fill: '#059669' },
    ],
    [totals]
  );

  const roomRevenueChartData = useMemo(() => {
    const active = bookings.filter((b) => b.status !== 'cancelled');
    return rooms
      .map((room) => {
        const roomBookings = active.filter((b) => b.roomId === room.id);
        const bookedRevenue = roomBookings.reduce((s, b) => s + b.totalPrice, 0);
        return {
          id: room.id,
          name: room.name,
          revenue: bookedRevenue,
          bookingsCount: roomBookings.length,
          basePrice: room.price,
        };
      })
      .sort((a, b) => b.revenue - a.revenue);
  }, [rooms, bookings]);

  const activeChannelHighlight = useMemo(
    () =>
      selectedChannel
        ? channelBreakdown.find((c) => c.channel === selectedChannel) ?? null
        : null,
    [channelBreakdown, selectedChannel]
  );

  const handleExportCsv = () => {
    const headers = [
      'Anno',
      'Mese',
      'Notti Vendute',
      'ADR (EUR)',
      'RevPAR (EUR)',
      'Fatturato Lordo (EUR)',
      'Commissioni OTA (EUR)',
      'Entrate Nette (EUR)',
      'Tassa Soggiorno (EUR)',
      'Var YoY (%)',
    ];
    const rows = financialRows.map((r) => [
      selectedYear,
      r.fullMonth,
      r.nightsSold,
      r.adr,
      r.revpar,
      r.grossRevenue,
      r.otaFees,
      r.netRevenue,
      r.touristTax,
      r.yoyGrowthPct,
    ]);
    const csv = '\uFEFF' + [headers, ...rows].map((row) => row.join(';')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `report-entrate-${selectedYear}-${quarterFilter}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify(`Report entrate ${selectedYear} esportato in CSV`);
  };

  const QUARTER_LABELS: Record<QuarterFilter, string> = {
    all: 'Anno completo',
    q1: 'Q1 (Gen-Mar)',
    q2: 'Q2 (Apr-Giu)',
    q3: 'Q3 (Lug-Set)',
    q4: 'Q4 (Ott-Dic)',
  };

  const handleExportPdf = () => {
    exportRevenueReportPdf({
      year: selectedYear,
      quarterLabel: QUARTER_LABELS[quarterFilter],
      roomsCount: rooms.length,
      totalGross: totals.totalGross,
      totalNet: totals.totalNet,
      totalOta: totals.totalOta,
      avgRevpar: totals.avgRevpar,
      avgAdr: totals.avgAdr,
      totalNights: totals.totalNights,
      totalTouristTax: totals.totalTouristTax,
      maintenanceCost: totals.maintenanceCost,
      yoyTotalPct: totals.yoyTotalPct,
      rows: financialRows,
      channels: channelBreakdown,
    });
    onNotify(`Rendiconto ${selectedYear} esportato in PDF`);
  };

  return (
    <div className="space-y-6 animate-view-enter">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Report Entrate Grafico
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Rendiconto economico interattivo, andamento cumulato, incidenza OTA, margine netto e performance per camera
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Anno report"
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200/80"
          >
            {(['2026', '2025'] as const).map((y) => (
              <button
                key={y}
                type="button"
                onClick={() => setSelectedYear(y)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  selectedYear === y
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {y}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label="Filtra trimestre"
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200/80"
          >
            {[
              { id: 'all' as const, label: 'Anno' },
              { id: 'q1' as const, label: 'Q1' },
              { id: 'q2' as const, label: 'Q2' },
              { id: 'q3' as const, label: 'Q3' },
              { id: 'q4' as const, label: 'Q4' },
            ].map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() => setQuarterFilter(q.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  quarterFilter === q.id
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {q.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <DownloadIcon className="w-3.5 h-3.5" />
            Esporta CSV
          </button>

          <button
            type="button"
            onClick={() => setPdfBuilderOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 transition-colors whitespace-nowrap shrink-0"
          >
            <SlidersIcon className="w-3.5 h-3.5" />
            Personalizza PDF
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <FileTextIcon className="w-3.5 h-3.5" />
            Esporta PDF
          </button>
        </div>
      </header>

      {/* Financial KPI Strip */}
      <section aria-label="Indicatori finanziari" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500 mb-2">Fatturato Lordo</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatCurrency(totals.totalGross)}
          </div>
          <div className="text-xs font-medium text-emerald-700 mt-1 font-mono tabular-nums">
            +{totals.yoyTotalPct.toFixed(1).replace('.', ',')}% vs anno prec.
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500 mb-2">Margine Operativo Netto</div>
          <div className="text-2xl font-bold text-indigo-700 font-mono tabular-nums">
            {formatCurrency(totals.operatingMargin)}
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            Post OTA ({formatCurrency(totals.totalOta)}) e manut. ({formatCurrency(totals.maintenanceCost)})
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500 mb-2">RevPAR Medio</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatCurrency(totals.avgRevpar)}
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            ADR {formatCurrency(totals.avgAdr)} · {totals.totalNights} notti vendute
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500 mb-2">Imposta di Soggiorno</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatCurrency(totals.totalTouristTax)}
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            Quota netta OTA: {formatCurrency(totals.totalNet)}
          </div>
        </div>
      </section>

      {/* Primary Interactive Revenue Chart + Channel Mix */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <article className="xl:col-span-2 bg-white p-6 rounded-xl border border-slate-200 flex flex-col">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                {chartMode === 'comparison'
                  ? 'Confronto Entrate Lorde, Anno Precedente e Netto'
                  : chartMode === 'cumulative'
                    ? 'Crescita Cumulativa Ricavi nel Periodo'
                    : 'Andamento ADR, RevPAR e Tassa di Soggiorno'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {chartMode === 'comparison'
                  ? `Andamento mensile del fatturato ${selectedYear} rispetto al periodo comparativo`
                  : chartMode === 'cumulative'
                    ? 'Accumulo progressivo di ricavi lordi, netto reale e commissioni OTA'
                    : 'Rendimenti medi per camera disponibile e per notte venduta'}
              </p>
            </div>

            <div
              role="group"
              aria-label="Modalità grafico entrate"
              className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200/80"
            >
              {[
                { id: 'comparison' as const, label: 'Confronto' },
                { id: 'cumulative' as const, label: 'Cumulato' },
                { id: 'unit-economics' as const, label: 'ADR / RevPAR' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setChartMode(m.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    chartMode === m.id
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              {chartMode === 'comparison' ? (
                <ComposedChart
                  data={financialRows}
                  margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis
                    dataKey="month"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748b', fontSize: 12 }}
                    dy={8}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748b', fontSize: 12 }}
                    tickFormatter={(v: number) =>
                      v >= 1000 ? `€${(v / 1000).toFixed(0)}k` : `€${v}`
                    }
                  />
                  <Tooltip content={<RevenueComparisonTooltip />} />
                  <Bar
                    dataKey="prevYearRevenue"
                    name="Anno precedente"
                    fill="#cbd5e1"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={22}
                  />
                  <Bar
                    dataKey="grossRevenue"
                    name="Entrate lorde"
                    fill="#4f46e5"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={22}
                  />
                  <Line
                    type="monotone"
                    dataKey="netRevenue"
                    name="Entrate nette"
                    stroke="#059669"
                    strokeWidth={2.5}
                    dot={{ r: 3, fill: '#059669' }}
                    activeDot={{ r: 5, fill: '#059669', stroke: '#ffffff', strokeWidth: 2 }}
                  />
                </ComposedChart>
              ) : chartMode === 'cumulative' ? (
                <AreaChart
                  data={financialRows}
                  margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="cumGrossGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.01} />
                    </linearGradient>
                    <linearGradient id="cumNetGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#059669" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#059669" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis
                    dataKey="month"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748b', fontSize: 12 }}
                    dy={8}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748b', fontSize: 12 }}
                    tickFormatter={(v: number) =>
                      v >= 1000 ? `€${(v / 1000).toFixed(0)}k` : `€${v}`
                    }
                  />
                  <Tooltip content={<CumulativeTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="cumGrossRevenue"
                    stroke="#4f46e5"
                    strokeWidth={2.5}
                    fill="url(#cumGrossGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="cumNetRevenue"
                    stroke="#059669"
                    strokeWidth={2.2}
                    fill="url(#cumNetGrad)"
                  />
                </AreaChart>
              ) : (
                <ComposedChart
                  data={financialRows}
                  margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis
                    dataKey="month"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748b', fontSize: 12 }}
                    dy={8}
                  />
                  <YAxis
                    yAxisId="rate"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748b', fontSize: 12 }}
                    tickFormatter={(v: number) => `€${v}`}
                  />
                  <YAxis
                    yAxisId="tax"
                    orientation="right"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#d97706', fontSize: 11 }}
                    tickFormatter={(v: number) => `€${v}`}
                  />
                  <Tooltip content={<UnitEconomicsTooltip />} />
                  <Bar
                    yAxisId="tax"
                    dataKey="touristTax"
                    name="Tassa Soggiorno"
                    fill="#fde68a"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={24}
                  />
                  <Line
                    yAxisId="rate"
                    type="monotone"
                    dataKey="adr"
                    name="ADR"
                    stroke="#4f46e5"
                    strokeWidth={2.5}
                    dot={{ r: 3, fill: '#4f46e5' }}
                  />
                  <Line
                    yAxisId="rate"
                    type="monotone"
                    dataKey="revpar"
                    name="RevPAR"
                    stroke="#059669"
                    strokeWidth={2.5}
                    dot={{ r: 3, fill: '#059669' }}
                  />
                </ComposedChart>
              )}
            </ResponsiveContainer>
          </div>

          <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-5 text-xs text-slate-600">
            {chartMode === 'comparison' && (
              <>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-sm bg-indigo-600 inline-block" aria-hidden="true" />
                  <span>Entrate lorde {selectedYear}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-sm bg-slate-300 inline-block" aria-hidden="true" />
                  <span>Anno precedente</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-0.5 bg-emerald-600 inline-block" aria-hidden="true" />
                  <span>Entrate nette (post OTA)</span>
                </div>
              </>
            )}
            {chartMode === 'cumulative' && (
              <>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-0.5 bg-indigo-600 inline-block" aria-hidden="true" />
                  <span>Lordo cumulato</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-0.5 bg-emerald-600 inline-block" aria-hidden="true" />
                  <span>Netto cumulato (post OTA)</span>
                </div>
              </>
            )}
            {chartMode === 'unit-economics' && (
              <>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-0.5 bg-indigo-600 inline-block" aria-hidden="true" />
                  <span>Tariffa media ADR</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-0.5 bg-emerald-600 inline-block" aria-hidden="true" />
                  <span>RevPAR</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-300 inline-block" aria-hidden="true" />
                  <span>Tassa di soggiorno</span>
                </div>
              </>
            )}
          </div>
        </article>

        <article className="bg-white p-6 rounded-xl border border-slate-200 flex flex-col justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Provenienza Entrate per Canale
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Clicca su un canale per analizzare netto e commissioni
            </p>
          </div>

          <div className="h-[185px] w-full my-2">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={channelBreakdown}
                  dataKey="sharePct"
                  nameKey="channel"
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={72}
                  paddingAngle={4}
                  onClick={(_data, index) => {
                    const clicked = channelBreakdown[index];
                    if (!clicked) return;
                    setSelectedChannel((prev) =>
                      prev === clicked.channel ? null : clicked.channel
                    );
                  }}
                >
                  {channelBreakdown.map((entry) => (
                    <Cell
                      key={entry.channel}
                      fill={entry.color}
                      opacity={
                        selectedChannel && selectedChannel !== entry.channel ? 0.35 : 1
                      }
                      className="cursor-pointer"
                    />
                  ))}
                </Pie>
                <Tooltip formatter={(value) => [`${value}%`, 'Quota']} />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="space-y-1.5 pt-3 border-t border-slate-100">
            {channelBreakdown.map((ch) => {
              const isSelected = selectedChannel === ch.channel;
              return (
                <button
                  key={ch.channel}
                  type="button"
                  onClick={() =>
                    setSelectedChannel((prev) =>
                      prev === ch.channel ? null : ch.channel
                    )
                  }
                  className={`w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-xs transition-colors ${
                    isSelected ? 'bg-indigo-50/80' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm inline-block shrink-0"
                      style={{ backgroundColor: ch.color }}
                      aria-hidden="true"
                    />
                    <span className="text-slate-700 font-medium truncate">
                      {ch.channel}
                    </span>
                  </div>
                  <div className="font-mono tabular-nums text-right shrink-0">
                    <span className="font-semibold text-slate-900">
                      {formatCurrency(ch.gross)}
                    </span>
                    <span className="text-slate-400 ml-1.5">({ch.sharePct}%)</span>
                  </div>
                </button>
              );
            })}
          </div>

          {activeChannelHighlight && (
            <div className="mt-3 pt-3 border-t border-slate-100 text-xs flex items-center justify-between text-slate-600">
              <span>
                Netto {activeChannelHighlight.channel}:
              </span>
              <span className="font-mono tabular-nums font-semibold text-emerald-700">
                {formatCurrency(activeChannelHighlight.net)} (-
                {formatCurrency(activeChannelHighlight.fees)} OTA)
              </span>
            </div>
          )}
        </article>
      </section>

      {/* Secondary Graphical Breakdown: Margin Waterfall & Room Revenue Contribution */}
      <section aria-label="Composizione marginalità e camere" className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <article className="bg-white p-6 rounded-xl border border-slate-200 flex flex-col">
          <div className="flex items-start justify-between gap-3 mb-5">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Composizione Marginalità Economica
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Dal fatturato lordo al margine operativo al netto di OTA e manutenzioni
              </p>
            </div>
            <span className="font-mono tabular-nums text-xs font-semibold text-emerald-700">
              {totals.totalGross > 0
                ? `${Math.round((totals.operatingMargin / totals.totalGross) * 100)}% margine`
                : '0%'}
            </span>
          </div>

          <div className="h-[235px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={marginCompositionChartData}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#475569', fontSize: 12 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  tickFormatter={(v: number) =>
                    v >= 1000 ? `€${(v / 1000).toFixed(0)}k` : `€${v}`
                  }
                />
                <Tooltip
                  cursor={{ fill: '#f8fafc' }}
                  formatter={(value: number) => [formatCurrency(value), 'Importo']}
                />
                <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={54}>
                  {marginCompositionChartData.map((entry) => (
                    <Cell key={entry.label} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="bg-white p-6 rounded-xl border border-slate-200 flex flex-col">
          <div className="flex items-start justify-between gap-3 mb-5">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Incasso Prenotazioni per Camera
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Contributo reale delle prenotazioni attive per singola unità
              </p>
            </div>
            <span className="font-mono tabular-nums text-xs font-semibold text-indigo-700">
              {formatCurrency(roomRevenueChartData.reduce((s, r) => s + r.revenue, 0))}
            </span>
          </div>

          <div className="h-[235px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={roomRevenueChartData}
                layout="vertical"
                margin={{ top: 4, right: 18, left: 8, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f1f5f9" />
                <XAxis
                  type="number"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  tickFormatter={(v: number) => `€${v}`}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={108}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#334155', fontSize: 12 }}
                />
                <Tooltip
                  cursor={{ fill: '#f8fafc' }}
                  formatter={(value: number) => [formatCurrency(value), 'Incasso']}
                />
                <Bar
                  dataKey="revenue"
                  fill="#4f46e5"
                  radius={[0, 6, 6, 0]}
                  barSize={24}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>
      </section>

      {/* Detailed Monthly Accounting Table */}
      <section aria-label="Tabella contabile mensile" className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Dettaglio Mensile Entrate {selectedYear}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Valori arrotondati all&apos;euro con calcolo RevPAR e tassa di soggiorno stimata
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr className="text-xs font-semibold text-slate-600">
                <th className="px-6 py-3">Mese</th>
                <th className="px-6 py-3 text-right">Notti</th>
                <th className="px-6 py-3 text-right">ADR</th>
                <th className="px-6 py-3 text-right">RevPAR</th>
                <th className="px-6 py-3 text-right">Lordo</th>
                <th className="px-6 py-3 text-right">Comm. OTA</th>
                <th className="px-6 py-3 text-right">Netto</th>
                <th className="px-6 py-3 text-right">Tassa Sogg.</th>
                <th className="px-6 py-3 text-right">YoY</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {financialRows.map((row) => (
                <tr key={row.month} className="hover:bg-slate-50/80 transition-colors">
                  <td className="px-6 py-3 font-medium text-slate-900">
                    {row.fullMonth}
                  </td>
                  <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-600">
                    {row.nightsSold}
                  </td>
                  <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-700">
                    {formatCurrency(row.adr)}
                  </td>
                  <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-700">
                    {formatCurrency(row.revpar)}
                  </td>
                  <td className="px-6 py-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {formatCurrency(row.grossRevenue)}
                  </td>
                  <td className="px-6 py-3 text-right font-mono tabular-nums text-amber-700">
                    -{formatCurrency(row.otaFees)}
                  </td>
                  <td className="px-6 py-3 text-right font-mono tabular-nums font-semibold text-indigo-700">
                    {formatCurrency(row.netRevenue)}
                  </td>
                  <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-600">
                    {formatCurrency(row.touristTax)}
                  </td>
                  <td
                    className={`px-6 py-3 text-right font-mono tabular-nums text-xs font-semibold ${
                      row.yoyGrowthPct >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {row.yoyGrowthPct >= 0 ? `+${row.yoyGrowthPct}%` : `${row.yoyGrowthPct}%`}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-50 border-t border-slate-200 text-sm font-semibold text-slate-900">
              <tr>
                <td className="px-6 py-3.5">Totale periodo</td>
                <td className="px-6 py-3.5 text-right font-mono tabular-nums">
                  {totals.totalNights}
                </td>
                <td className="px-6 py-3.5 text-right font-mono tabular-nums">
                  {formatCurrency(totals.avgAdr)}
                </td>
                <td className="px-6 py-3.5 text-right font-mono tabular-nums">
                  {formatCurrency(totals.avgRevpar)}
                </td>
                <td className="px-6 py-3.5 text-right font-mono tabular-nums">
                  {formatCurrency(totals.totalGross)}
                </td>
                <td className="px-6 py-3.5 text-right font-mono tabular-nums text-amber-700">
                  -{formatCurrency(totals.totalOta)}
                </td>
                <td className="px-6 py-3.5 text-right font-mono tabular-nums text-indigo-700">
                  {formatCurrency(totals.totalNet)}
                </td>
                <td className="px-6 py-3.5 text-right font-mono tabular-nums">
                  {formatCurrency(totals.totalTouristTax)}
                </td>
                <td className="px-6 py-3.5 text-right font-mono tabular-nums text-emerald-700">
                  +{totals.yoyTotalPct.toFixed(1)}%
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <PdfReportBuilderModal
        isOpen={pdfBuilderOpen}
        onClose={() => setPdfBuilderOpen(false)}
        propertyName={propertyName}
        initialYear={selectedYear}
        rooms={rooms}
        bookings={bookings}
        guests={guests}
        maintenanceTickets={maintenanceTickets}
        reviews={reviews}
        taxConfig={taxConfig}
        taxRecords={taxRecords}
        loyaltyConfig={loyaltyConfig}
        loyaltyTransactions={loyaltyTransactions}
        onNotify={onNotify}
      />
    </div>
  );
};

export default RevenueReport;
