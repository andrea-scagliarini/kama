import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AnalyticsPeriodFilter,
  computeAdvancedAnalytics,
  exportAdvancedAnalyticsCsv,
} from '../services/advancedAnalyticsService';
import { exportAdvancedAnalyticsPdf } from '../services/pdfReportService';
import {
  Booking,
  Guest,
  GuestReview,
  MaintenanceTicket,
  Room,
} from '../types';
import {
  DownloadIcon,
  SlidersIcon,
  SparklesIcon,
  TrendingUpIcon,
} from './Icons';

interface AdvancedAnalyticsDashboardProps {
  rooms: Room[];
  bookings: Booking[];
  guests: Guest[];
  reviews: GuestReview[];
  maintenanceTickets: MaintenanceTicket[];
  propertyName: string;
  defaultOtaCommissionPct: number;
  onNavigateTab: (tab: string) => void;
  onNotify: (message: string) => void;
}

const PERIOD_OPTIONS: { id: AnalyticsPeriodFilter; label: string }[] = [
  { id: 'full', label: 'Anno intero' },
  { id: 'h1', label: '1° Sem.' },
  { id: 'h2', label: '2° Sem.' },
  { id: 'q1', label: 'Q1' },
  { id: 'q2', label: 'Q2' },
  { id: 'q3', label: 'Q3' },
  { id: 'q4', label: 'Q4' },
];

const ROOM_TYPE_OPTIONS: { id: 'all' | Room['type']; label: string }[] = [
  { id: 'all', label: 'Tutte le tipologie' },
  { id: 'single', label: 'Singola' },
  { id: 'double', label: 'Doppia' },
  { id: 'suite', label: 'Suite' },
  { id: 'family', label: 'Family' },
];

const AdvancedAnalyticsDashboard: React.FC<AdvancedAnalyticsDashboardProps> = ({
  rooms,
  bookings,
  guests,
  reviews,
  maintenanceTickets,
  propertyName,
  defaultOtaCommissionPct,
  onNavigateTab,
  onNotify,
}) => {
  const [year, setYear] = useState<'2025' | '2026'>('2026');
  const [period, setPeriod] = useState<AnalyticsPeriodFilter>('full');
  const [roomTypeFilter, setRoomTypeFilter] = useState<'all' | Room['type']>('all');
  const [otaCommissionPct, setOtaCommissionPct] = useState<number>(
    defaultOtaCommissionPct
  );
  const [directSharePct, setDirectSharePct] = useState<number>(35);

  const analytics = useMemo(
    () =>
      computeAdvancedAnalytics({
        year,
        period,
        roomTypeFilter,
        otaCommissionPct,
        directSharePct,
        rooms,
        bookings,
        guests,
        reviews,
        maintenanceTickets,
      }),
    [
      year,
      period,
      roomTypeFilter,
      otaCommissionPct,
      directSharePct,
      rooms,
      bookings,
      guests,
      reviews,
      maintenanceTickets,
    ]
  );

  // What-if comparison: baseline 100% OTA vs current direct share
  const fullOtaFeesBaseline = Math.round(
    analytics.totalGrossRevenue * (otaCommissionPct / 100)
  );
  const directBookingSavingsEur = Math.max(
    0,
    fullOtaFeesBaseline - analytics.totalOtaFees
  );

  const handleExportPdf = () => {
    exportAdvancedAnalyticsPdf({
      propertyName,
      year: analytics.year,
      periodLabel: analytics.periodLabel,
      roomTypeLabel:
        ROOM_TYPE_OPTIONS.find((r) => r.id === roomTypeFilter)?.label ??
        'Tutte le tipologie',
      otaCommissionPct,
      directSharePct,
      avgOccupancyPct: analytics.avgOccupancyPct,
      occupancyYoyDeltaPts: analytics.occupancyYoyDeltaPts,
      weightedAdr: analytics.weightedAdr,
      avgRevpar: analytics.avgRevpar,
      revparYoyDeltaPct: analytics.revparYoyDeltaPct,
      totalGrossRevenue: analytics.totalGrossRevenue,
      totalNetYield: analytics.totalNetYield,
      alosNights: analytics.alosNights,
      repeatGuestRatePct: analytics.repeatGuestRatePct,
      avgSentimentScore: analytics.avgSentimentScore,
      monthlySeries: analytics.monthlySeries,
      roomProfitability: analytics.roomProfitability,
    });
    onNotify(`Report Analitica Avanzata ${analytics.year} esportato in PDF`);
  };

  const handleExportCsv = () => {
    exportAdvancedAnalyticsCsv(analytics);
    onNotify(`Serie mensile Analitica Avanzata ${analytics.year} esportata in CSV`);
  };

  return (
    <div className="space-y-6 animate-view-enter">
      {/* Header */}
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Dashboard Analitica Avanzata
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Analisi RevPAR, ADR, resa netta per unità, durata media soggiorni (ALOS) e sensibilità commissioni OTA
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigateTab('occupancy-forecast')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors whitespace-nowrap"
          >
            <SparklesIcon className="w-3.5 h-3.5" />
            Previsione AI
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <DownloadIcon className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap"
          >
            <DownloadIcon className="w-3.5 h-3.5" />
            Esporta Report PDF
          </button>
        </div>
      </header>

      {/* Filter Bar */}
      <section className="bg-white rounded-xl border border-slate-200 px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {/* Year toggle */}
          <div
            role="group"
            aria-label="Seleziona anno"
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200/80"
          >
            {(['2025', '2026'] as const).map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => setYear(yr)}
                className={`px-3 py-1.5 text-xs font-mono font-medium rounded-md transition-colors ${
                  year === yr
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {yr}
              </button>
            ))}
          </div>

          {/* Period toggle */}
          <div
            role="group"
            aria-label="Seleziona periodo"
            className="inline-flex flex-wrap items-center p-1 bg-slate-100 rounded-lg border border-slate-200/80"
          >
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  period === opt.id
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Room Type Selector */}
        <div className="flex items-center gap-2">
          <label
            htmlFor="adv-room-type"
            className="text-xs font-medium text-slate-500 whitespace-nowrap"
          >
            Segmento camere:
          </label>
          <select
            id="adv-room-type"
            value={roomTypeFilter}
            onChange={(e) =>
              setRoomTypeFilter(e.target.value as 'all' | Room['type'])
            }
            className="px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:border-indigo-500 focus:outline-none"
          >
            {ROOM_TYPE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Executive KPI Strip (5 Metrics) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="text-xs font-medium text-slate-500">RevPAR Medio</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1.5">
            € {analytics.avgRevpar}
          </div>
          <div className="text-xs mt-1.5 font-mono tabular-nums">
            <span
              className={
                analytics.revparYoyDeltaPct >= 0
                  ? 'font-semibold text-emerald-700'
                  : 'font-semibold text-rose-700'
              }
            >
              {analytics.revparYoyDeltaPct >= 0 ? '+' : ''}
              {analytics.revparYoyDeltaPct}% YoY
            </span>
            <span className="text-slate-400"> · vs € {analytics.prevAvgRevpar}</span>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="text-xs font-medium text-slate-500">ADR Ponderato</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1.5">
            € {analytics.weightedAdr}
          </div>
          <div className="text-xs text-slate-500 mt-1.5 font-mono tabular-nums">
            Occupazione {analytics.avgOccupancyPct}% (
            {analytics.occupancyYoyDeltaPts >= 0 ? '+' : ''}
            {analytics.occupancyYoyDeltaPts} pt)
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="text-xs font-medium text-slate-500">
            Resa Netta (Net Yield)
          </div>
          <div className="font-mono tabular-nums text-2xl font-bold text-indigo-700 mt-1.5">
            € {analytics.totalNetYield.toLocaleString('it-IT')}
          </div>
          <div className="text-xs text-slate-500 mt-1.5 font-mono tabular-nums">
            TrevPAR € {analytics.trevpar}/notte disp.
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="text-xs font-medium text-slate-500">
            Durata Media (ALOS)
          </div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1.5">
            {analytics.alosNights} notti
          </div>
          <div className="text-xs text-slate-500 mt-1.5 font-mono tabular-nums">
            {analytics.totalNightsSold} notti vendute nel periodo
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="text-xs font-medium text-slate-500">
            Ritorno Ospiti &amp; Qualità
          </div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1.5">
            {analytics.repeatGuestRatePct}%
          </div>
          <div className="text-xs text-slate-500 mt-1.5 font-mono tabular-nums">
            Sentiment:{' '}
            {analytics.avgSentimentScore !== null
              ? `${analytics.avgSentimentScore}/100`
              : 'N/D'}
          </div>
        </div>
      </div>

      {/* Primary Synchronized Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Chart 1: RevPAR & ADR vs Occupancy */}
        <section className="xl:col-span-7 bg-white rounded-xl border border-slate-200 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                RevPAR, ADR e Occupazione ({analytics.year})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Correlazione mensile tra ricavo per camera disponibile (€) e tasso di riempimento (%)
              </p>
            </div>
            <div className="flex items-center gap-3.5 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-indigo-600" />
                RevPAR (€)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-0.5 bg-slate-900" />
                ADR (€)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-0.5 bg-emerald-600" />
                Occup. (%)
              </span>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={analytics.monthlySeries}
                syncId="advanced-analytics-sync"
                margin={{ top: 8, right: 8, left: -6, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={{ stroke: '#e2e8f0' }}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="eur"
                  tickFormatter={(v) => `€${v}`}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  width={48}
                />
                <YAxis
                  yAxisId="pct"
                  orientation="right"
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fontSize: 11, fill: '#059669' }}
                  axisLine={false}
                  tickLine={false}
                  width={40}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: 'none',
                    borderRadius: '10px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                  formatter={(value: unknown, name: string) => {
                    if (name === 'revpar') return [`€ ${value}`, 'RevPAR'];
                    if (name === 'adr') return [`€ ${value}`, 'ADR'];
                    if (name === 'occupancyRate') return [`${value}%`, 'Occupazione'];
                    return [String(value), name];
                  }}
                />
                <Bar
                  yAxisId="eur"
                  dataKey="revpar"
                  fill="#4f46e5"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={28}
                />
                <Line
                  yAxisId="eur"
                  type="monotone"
                  dataKey="adr"
                  stroke="#0f172a"
                  strokeWidth={2}
                  dot={{ r: 3, fill: '#0f172a' }}
                />
                <Line
                  yAxisId="pct"
                  type="monotone"
                  dataKey="occupancyRate"
                  stroke="#059669"
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: '#059669' }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Chart 2: YoY Revenue & Net Yield Comparison */}
        <section className="xl:col-span-5 bg-white rounded-xl border border-slate-200 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Ricavo Lordo vs Netto &amp; Anno Precedente
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Impatto commissioni OTA ({otaCommissionPct}% sul {100 - directSharePct}% intermediato)
              </p>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={analytics.monthlySeries}
                syncId="advanced-analytics-sync"
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={{ stroke: '#e2e8f0' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => `€${Math.round(v / 1000)}k`}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  width={44}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: 'none',
                    borderRadius: '10px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                  formatter={(value: unknown, name: string) => {
                    const eur = `€ ${Number(value).toLocaleString('it-IT')}`;
                    if (name === 'grossRevenue') return [eur, 'Ricavo Lordo'];
                    if (name === 'netRevenue') return [eur, 'Ricavo Netto OTA'];
                    if (name === 'prevYearGrossRevenue') return [eur, 'Lordo Anno Prec.'];
                    return [eur, name];
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="grossRevenue"
                  stroke="#4f46e5"
                  fill="#e0e7ff"
                  fillOpacity={0.65}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="netRevenue"
                  stroke="#059669"
                  fill="#d1fae5"
                  fillOpacity={0.55}
                  strokeWidth={2}
                />
                <Line
                  type="monotone"
                  dataKey="prevYearGrossRevenue"
                  stroke="#94a3b8"
                  strokeDasharray="4 4"
                  strokeWidth={1.8}
                  dot={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* What-If Direct Booking Simulator + ALOS & Channel Quality */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Interactive Sensitivity Simulator */}
        <section className="xl:col-span-5 bg-white rounded-xl border border-slate-200 p-6 space-y-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
                <SlidersIcon className="w-4 h-4 text-indigo-600" />
                Simulatore Margine Diretto vs OTA
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Simula l&apos;impatto di prenotazioni dirette e commissioni portali sulla resa netta
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('ai-api-config')}
              className="text-xs font-semibold text-indigo-700 hover:text-indigo-800 shrink-0"
            >
              Imposta default →
            </button>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-medium text-slate-700">
                  Quota Prenotazioni Dirette (0% comm.)
                </span>
                <span className="font-mono tabular-nums font-bold text-indigo-700">
                  {directSharePct}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={directSharePct}
                onChange={(e) => setDirectSharePct(Number(e.target.value))}
                className="w-full accent-indigo-600 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-medium text-slate-700">
                  Commissione Media OTA (Booking / Airbnb)
                </span>
                <span className="font-mono tabular-nums font-bold text-slate-900">
                  {otaCommissionPct}%
                </span>
              </div>
              <input
                type="range"
                min={5}
                max={25}
                step={0.5}
                value={otaCommissionPct}
                onChange={(e) => setOtaCommissionPct(Number(e.target.value))}
                className="w-full accent-slate-800 cursor-pointer"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-2 border-t border-slate-100">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/70">
              <div className="text-[11px] text-slate-500">Comm. OTA Stimate</div>
              <div className="font-mono tabular-nums text-sm font-bold text-rose-700 mt-0.5">
                -€ {analytics.totalOtaFees.toLocaleString('it-IT')}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/70">
              <div className="text-[11px] text-slate-500">Manutenzioni</div>
              <div className="font-mono tabular-nums text-sm font-bold text-slate-800 mt-0.5">
                -€ {analytics.totalMaintenanceCost.toLocaleString('it-IT')}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200/80">
              <div className="text-[11px] text-emerald-800 font-medium">
                Risparmio Diretto
              </div>
              <div className="font-mono tabular-nums text-sm font-bold text-emerald-700 mt-0.5">
                +€ {directBookingSavingsEur.toLocaleString('it-IT')}
              </div>
            </div>
          </div>
        </section>

        {/* ALOS Stay Length Distribution */}
        <section className="xl:col-span-4 bg-white rounded-xl border border-slate-200 p-6">
          <div className="mb-4">
            <h3 className="font-display text-base font-bold text-slate-900">
              Distribuzione Durata Soggiorni
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Ripartizione prenotazioni attive per fasce di notti (ALOS {analytics.alosNights} gg)
            </p>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={analytics.stayLengthBuckets}
                margin={{ top: 6, right: 6, left: -18, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={{ stroke: '#e2e8f0' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: 'none',
                    borderRadius: '10px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                  formatter={(value: unknown, name: string) =>
                    name === 'bookingsCount'
                      ? [`${value} soggiorni`, 'Prenotazioni']
                      : [String(value), name]
                  }
                />
                <Bar
                  dataKey="bookingsCount"
                  fill="#0f172a"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={36}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Channel Quality Mix */}
        <section className="xl:col-span-3 bg-white rounded-xl border border-slate-200 p-6 flex flex-col justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Qualità per Canale
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Rating medio e sentiment recensioni verificate
            </p>
          </div>

          <div className="divide-y divide-slate-100 mt-4 flex-1">
            {analytics.channelMix.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Nessuna recensione per il segmento selezionato
              </p>
            ) : (
              analytics.channelMix.map((ch) => (
                <div
                  key={ch.source}
                  className="py-3 flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {ch.source}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                      {ch.reviewsCount}{' '}
                      {ch.reviewsCount === 1 ? 'recensione' : 'recensioni'} ·{' '}
                      {ch.avgRating}/5
                    </div>
                  </div>
                  <div className="text-right">
                    <span
                      className={`font-mono tabular-nums text-sm font-bold ${
                        ch.avgSentiment >= 75
                          ? 'text-emerald-700'
                          : ch.avgSentiment >= 55
                            ? 'text-amber-700'
                            : 'text-rose-700'
                      }`}
                    >
                      {ch.avgSentiment}/100
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Room Unit Profitability Matrix */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <TrendingUpIcon className="w-4 h-4 text-indigo-600" />
              Matrice Redditività e Qualità per Camera
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Contributo netto reale per unità dedotte commissioni OTA e costi di manutenzione registrati
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500">
            {analytics.roomProfitability.length} unità analizzate
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr className="text-xs font-semibold text-slate-600">
                <th className="px-6 py-3">Camera</th>
                <th className="px-6 py-3 text-right">Prenotazioni</th>
                <th className="px-6 py-3 text-right">Notti</th>
                <th className="px-6 py-3 text-right">ADR Realizzato</th>
                <th className="px-6 py-3 text-right">Ricavo Lordo</th>
                <th className="px-6 py-3 text-right">OTA + Manut.</th>
                <th className="px-6 py-3 text-right">Contributo Netto</th>
                <th className="px-6 py-3 text-right">Quota / Sentiment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {analytics.roomProfitability.map((row) => (
                <tr key={row.roomId} className="hover:bg-slate-50/70">
                  <td className="px-6 py-3.5">
                    <div className="font-semibold text-slate-900">
                      {row.roomId} · {row.roomName}
                    </div>
                    <div className="text-xs text-slate-500">
                      {row.typeLabel} · Base € {row.basePrice}/notte
                    </div>
                  </td>
                  <td className="px-6 py-3.5 text-right font-mono tabular-nums text-slate-700">
                    {row.bookingsCount}
                  </td>
                  <td className="px-6 py-3.5 text-right font-mono tabular-nums text-slate-700">
                    {row.nightsSold}
                  </td>
                  <td className="px-6 py-3.5 text-right font-mono tabular-nums text-slate-900">
                    € {row.realizedAdr}
                  </td>
                  <td className="px-6 py-3.5 text-right font-mono tabular-nums font-medium text-slate-900">
                    € {row.grossRevenue.toLocaleString('it-IT')}
                  </td>
                  <td className="px-6 py-3.5 text-right font-mono tabular-nums text-xs text-rose-700">
                    -€ {(row.estimatedOtaFees + row.maintenanceCost).toLocaleString('it-IT')}
                  </td>
                  <td className="px-6 py-3.5 text-right font-mono tabular-nums font-bold text-indigo-700">
                    € {row.netContribution.toLocaleString('it-IT')}
                  </td>
                  <td className="px-6 py-3.5 text-right font-mono tabular-nums text-xs">
                    <span className="font-semibold text-slate-800">
                      {row.revenueSharePct}%
                    </span>
                    <span className="text-slate-300 mx-1.5">·</span>
                    <span
                      className={
                        row.avgSentiment === null
                          ? 'text-slate-400'
                          : row.avgSentiment >= 75
                            ? 'font-semibold text-emerald-700'
                            : 'font-semibold text-amber-700'
                      }
                    >
                      {row.avgSentiment !== null ? `${row.avgSentiment}/100` : 'N/D'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

export default AdvancedAnalyticsDashboard;
