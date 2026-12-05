import React, { useMemo, useState } from 'react';
import {
  Area,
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
import { MONTHLY_METRICS_BY_YEAR } from '../constants';
import { calculateBookingNights } from '../services/calendarExportService';
import {
  fetchOccupancyForecast,
  OccupancyForecastSnapshot,
} from '../services/geminiService';
import { exportOccupancyForecastPdf } from '../services/pdfReportService';
import {
  AIOccupancyForecastReport,
  Booking,
  ForecastHorizon,
  ForecastScenario,
  GuestReview,
  Room,
} from '../types';
import {
  CalendarIcon,
  DownloadIcon,
  SlidersIcon,
  SparklesIcon,
  TrendingUpIcon,
} from './Icons';

interface OccupancyForecastAIProps {
  rooms: Room[];
  bookings: Booking[];
  reviews: GuestReview[];
  propertyName: string;
  propertyAddress: string;
  cachedReport: AIOccupancyForecastReport | null;
  onSaveReport: (report: AIOccupancyForecastReport) => void;
  onApplyRoomPrice: (updates: { roomId: string; price: number }[]) => void;
  onNavigateTab: (tab: string) => void;
  onNotify: (message: string) => void;
}

const HORIZON_OPTIONS: { id: ForecastHorizon; label: string; short: string }[] = [
  { id: '30d', label: '30 giorni', short: '30 gg' },
  { id: '60d', label: '60 giorni', short: '60 gg' },
  { id: '90d', label: '90 giorni', short: 'Trimestre' },
  { id: '6m', label: '6 mesi', short: 'Semestre' },
];

const SCENARIO_OPTIONS: { id: ForecastScenario; label: string; hint: string }[] = [
  { id: 'conservative', label: 'Conservativo', hint: 'Cauto (-10%)' },
  { id: 'realistic', label: 'Realistico', hint: 'Base trend' },
  { id: 'optimistic', label: 'Ottimistico', hint: 'Alta domanda (+10%)' },
];

const DEMAND_META: Record<
  'low' | 'medium' | 'high' | 'peak',
  { label: string; textClass: string }
> = {
  low: { label: 'Domanda bassa', textClass: 'text-amber-700' },
  medium: { label: 'Domanda stabile', textClass: 'text-slate-600' },
  high: { label: 'Alta domanda', textClass: 'text-indigo-700' },
  peak: { label: 'Picco stagionale', textClass: 'text-emerald-700' },
};

const QUICK_EVENT_PROMPTS = [
  'Ponti invernali e festività natalizie a Polignano a Mare',
  'Eventi enogastronomici primavera + apertura stagione mare',
  'Ristrutturazione camera per 5 giorni + focus weekend coppie',
];

const OccupancyForecastAI: React.FC<OccupancyForecastAIProps> = ({
  rooms,
  bookings,
  reviews,
  propertyName,
  propertyAddress,
  cachedReport,
  onSaveReport,
  onApplyRoomPrice,
  onNavigateTab,
  onNotify,
}) => {
  const [horizon, setHorizon] = useState<ForecastHorizon>(
    cachedReport?.horizon ?? '90d'
  );
  const [scenario, setScenario] = useState<ForecastScenario>(
    cachedReport?.scenario ?? 'realistic'
  );
  const [localEventsContext, setLocalEventsContext] = useState<string>(
    cachedReport?.localEventsContext ?? ''
  );
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const baselineStats = useMemo(() => {
    const activeBookings = bookings.filter((b) => b.status !== 'cancelled');
    const onTheBooksNights = activeBookings.reduce(
      (sum, b) => sum + calculateBookingNights(b.checkIn, b.checkOut),
      0
    );
    const onTheBooksRevenue = activeBookings.reduce(
      (sum, b) => sum + b.totalPrice,
      0
    );
    const avgBasePrice =
      rooms.length > 0
        ? Math.round(rooms.reduce((sum, r) => sum + r.price, 0) / rooms.length)
        : 0;
    const maintenanceRoomsCount = rooms.filter(
      (r) => r.status === 'maintenance'
    ).length;
    const avgSentiment =
      reviews.length > 0
        ? Math.round(
            reviews.reduce((sum, r) => sum + r.score, 0) / reviews.length
          )
        : null;

    const historical2026 = MONTHLY_METRICS_BY_YEAR['2026'] ?? [];
    const avgHistoricalOcc =
      historical2026.length > 0
        ? Math.round(
            historical2026.reduce((sum, m) => sum + m.occupancyRate, 0) /
              historical2026.length
          )
        : 0;

    return {
      activeBookingsCount: activeBookings.length,
      onTheBooksNights,
      onTheBooksRevenue,
      avgBasePrice,
      maintenanceRoomsCount,
      avgSentiment,
      avgHistoricalOcc,
      historical2026,
    };
  }, [rooms, bookings, reviews]);

  const buildSnapshot = (): OccupancyForecastSnapshot => {
    const activeBookings = bookings.filter((b) => b.status !== 'cancelled');
    return {
      propertyName,
      propertyAddress,
      referenceDate: new Date().toISOString().slice(0, 10),
      roomsCount: rooms.length,
      averageRoomBasePriceEur: baselineStats.avgBasePrice,
      currentOnTheBooksBookingsCount: baselineStats.activeBookingsCount,
      currentOnTheBooksNights: baselineStats.onTheBooksNights,
      currentOnTheBooksRevenueEur: baselineStats.onTheBooksRevenue,
      maintenanceRoomsCount: baselineStats.maintenanceRoomsCount,
      avgSentimentScore: baselineStats.avgSentiment,
      historicalMonthlyTrend: baselineStats.historical2026.map((m) => ({
        month: m.month,
        occupancyRate: m.occupancyRate,
        prevYearOccupancyRate: m.prevYearOccupancyRate,
        adr: m.adr,
        revenueEur: m.confirmedRevenue + m.estimatedRevenue,
      })),
      roomsBreakdown: rooms.map((r) => {
        const roomBookings = activeBookings.filter((b) => b.roomId === r.id);
        return {
          id: r.id,
          name: r.name,
          type: r.type,
          priceEur: r.price,
          status: r.status,
          bookedNightsOnTheBooks: roomBookings.reduce(
            (sum, b) => sum + calculateBookingNights(b.checkIn, b.checkOut),
            0
          ),
          bookingsCount: roomBookings.length,
        };
      }),
      upcomingBookingsSummary: activeBookings.slice(0, 20).map((b) => ({
        roomId: b.roomId,
        checkIn: b.checkIn,
        checkOut: b.checkOut,
        totalPrice: b.totalPrice,
        status: b.status,
      })),
    };
  };

  const handleGenerateForecast = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const snapshot = buildSnapshot();
      const apiResult = await fetchOccupancyForecast({
        horizon,
        scenario,
        localEventsContext: localEventsContext.trim() || undefined,
        snapshot,
      });

      const generatedAt = new Date().toLocaleString('it-IT', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

      const normalizedPeriods = (apiResult.periods ?? []).map((p) => {
        const predicted = Math.min(100, Math.max(0, Math.round(Number(p.predictedOccupancyPct) || 0)));
        const minOcc = Math.min(predicted, Math.max(0, Math.round(Number(p.minOccupancyPct) || Math.max(0, predicted - 8))));
        const maxOcc = Math.max(predicted, Math.min(100, Math.round(Number(p.maxOccupancyPct) || Math.min(100, predicted + 8))));
        const demandLevel = (['low', 'medium', 'high', 'peak'].includes(p.demandLevel)
          ? p.demandLevel
          : 'medium') as 'low' | 'medium' | 'high' | 'peak';

        return {
          label: p.label || 'Periodo',
          predictedOccupancyPct: predicted,
          minOccupancyPct: minOcc,
          maxOccupancyPct: maxOcc,
          historicalOccupancyPct: Math.min(100, Math.max(0, Math.round(Number(p.historicalOccupancyPct) || 0))),
          projectedRevenueEur: Math.max(0, Math.round(Number(p.projectedRevenueEur) || 0)),
          projectedAdrEur: Math.max(0, Math.round(Number(p.projectedAdrEur) || baselineStats.avgBasePrice)),
          demandLevel,
          recommendedPriceDeltaPct: Math.round(Number(p.recommendedPriceDeltaPct) || 0),
          note: p.note || '',
        };
      });

      const report: AIOccupancyForecastReport = {
        generatedAt,
        horizon,
        scenario,
        localEventsContext: localEventsContext.trim(),
        headline: apiResult.headline || 'Previsione Occupazione AI',
        summary: apiResult.summary || '',
        avgPredictedOccupancyPct: Math.min(
          100,
          Math.max(0, Math.round(Number(apiResult.avgPredictedOccupancyPct) || 0))
        ),
        projectedTotalRevenueEur: Math.max(
          0,
          Math.round(Number(apiResult.projectedTotalRevenueEur) || 0)
        ),
        projectedAvgAdrEur: Math.max(
          0,
          Math.round(Number(apiResult.projectedAvgAdrEur) || baselineStats.avgBasePrice)
        ),
        confidenceLevel: (['alta', 'media', 'prudente'].includes(apiResult.confidenceLevel)
          ? apiResult.confidenceLevel
          : 'media') as 'alta' | 'media' | 'prudente',
        keyDrivers: Array.isArray(apiResult.keyDrivers) ? apiResult.keyDrivers : [],
        gapDatesAlerts: Array.isArray(apiResult.gapDatesAlerts)
          ? apiResult.gapDatesAlerts
          : [],
        periods: normalizedPeriods,
        roomForecasts: Array.isArray(apiResult.roomForecasts)
          ? apiResult.roomForecasts
          : [],
        strategicActions: Array.isArray(apiResult.strategicActions)
          ? apiResult.strategicActions
          : [],
      };

      onSaveReport(report);
      onNotify('Previsione occupazione AI aggiornata');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Errore imprevisto durante la generazione della previsione AI.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleExportPdf = () => {
    if (!cachedReport) return;
    const hLabel =
      HORIZON_OPTIONS.find((h) => h.id === cachedReport.horizon)?.label ??
      cachedReport.horizon;
    const sLabel =
      SCENARIO_OPTIONS.find((s) => s.id === cachedReport.scenario)?.label ??
      cachedReport.scenario;

    exportOccupancyForecastPdf({
      propertyName,
      horizonLabel: hLabel,
      scenarioLabel: sLabel,
      generatedAt: cachedReport.generatedAt,
      headline: cachedReport.headline,
      summary: cachedReport.summary,
      avgPredictedOccupancyPct: cachedReport.avgPredictedOccupancyPct,
      projectedTotalRevenueEur: cachedReport.projectedTotalRevenueEur,
      projectedAvgAdrEur: cachedReport.projectedAvgAdrEur,
      confidenceLevel: cachedReport.confidenceLevel,
      keyDrivers: cachedReport.keyDrivers,
      periods: cachedReport.periods,
      roomForecasts: cachedReport.roomForecasts,
      gapDatesAlerts: cachedReport.gapDatesAlerts,
    });
    onNotify('Report Previsione Occupazione AI esportato in PDF');
  };

  const chartData = useMemo(() => {
    if (!cachedReport) return [];
    return cachedReport.periods.map((p) => ({
      ...p,
      bandRange: [p.minOccupancyPct, p.maxOccupancyPct] as [number, number],
    }));
  }, [cachedReport]);

  const handleApplyAllSuggestedRates = () => {
    if (!cachedReport || cachedReport.roomForecasts.length === 0) return;
    const updates = cachedReport.roomForecasts
      .filter((rf) => rooms.some((r) => r.id === rf.roomId) && rf.suggestedRateEur > 0)
      .map((rf) => ({
        roomId: rf.roomId,
        price: Math.round(rf.suggestedRateEur),
      }));
    if (updates.length > 0) {
      onApplyRoomPrice(updates);
    }
  };

  return (
    <div className="space-y-6 animate-view-enter">
      {/* Header */}
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Previsione Occupazione AI
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Modello predittivo basato su prenotazioni on-the-books, storico 2026 e stagionalità locale
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {cachedReport && (
            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <DownloadIcon className="w-3.5 h-3.5" />
              Esporta Previsione PDF
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={handleGenerateForecast}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <SparklesIcon className="w-3.5 h-3.5" />
            {loading
              ? 'Elaborazione previsione...'
              : cachedReport
                ? 'Rigenera Previsione AI'
                : 'Genera Previsione AI'}
          </button>
        </div>
      </header>

      {/* Parameter Control Panel */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          {/* Horizon */}
          <div className="lg:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Orizzonte previsionale
            </label>
            <div
              role="group"
              aria-label="Orizzonte temporale previsione"
              className="inline-flex w-full items-center p-1 bg-slate-100 rounded-lg border border-slate-200/80"
            >
              {HORIZON_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setHorizon(opt.id)}
                  className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    horizon === opt.id
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Scenario */}
          <div className="lg:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Scenario di domanda
            </label>
            <div
              role="group"
              aria-label="Scenario di domanda"
              className="inline-flex w-full items-center p-1 bg-slate-100 rounded-lg border border-slate-200/80"
            >
              {SCENARIO_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScenario(opt.id)}
                  className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    scenario === opt.id
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Context Input */}
          <div className="lg:col-span-4">
            <label
              htmlFor="forecast-events-context"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Eventi locali o vincoli operativi (opzionale)
            </label>
            <input
              id="forecast-events-context"
              type="text"
              value={localEventsContext}
              onChange={(e) => setLocalEventsContext(e.target.value)}
              placeholder="Es. Ponte festivo, fiera locale, lavori camera..."
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
        </div>

        {/* Quick Context Presets & Baseline Grounding */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-400 font-medium">Spunti rapidi:</span>
            {QUICK_EVENT_PROMPTS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setLocalEventsContext(preset)}
                className="text-slate-600 hover:text-indigo-700 underline underline-offset-2 decoration-slate-300 hover:decoration-indigo-400 transition-colors"
              >
                {preset}
              </button>
            ))}
          </div>
          <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
            Base dati: {rooms.length} camere · {baselineStats.activeBookingsCount} soggiorni attivi ({baselineStats.onTheBooksNights} notti)
          </span>
        </div>
      </section>

      {/* Error State (transparent, never faked) */}
      {errorMsg && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div>
            <p className="text-sm font-semibold text-rose-900">
              Impossibile completare la previsione AI
            </p>
            <p className="text-xs text-rose-700 mt-0.5">{errorMsg}</p>
          </div>
          <button
            type="button"
            onClick={handleGenerateForecast}
            className="px-3.5 py-2 text-xs font-semibold text-rose-800 bg-white border border-rose-200 rounded-lg hover:bg-rose-100/60 transition-colors shrink-0"
          >
            Riprova
          </button>
        </div>
      )}

      {/* Grounded Baseline Overview before first run */}
      {!cachedReport && !loading && (
        <section className="bg-white rounded-xl border border-slate-200 p-8">
          <div className="max-w-2xl mx-auto text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center mx-auto">
              <TrendingUpIcon className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-display text-xl font-bold text-slate-900">
                Pronto a simulare l&apos;occupazione futura
              </h3>
              <p className="text-sm text-slate-500 mt-1.5 leading-relaxed">
                L&apos;analisi incrocia le <span className="font-semibold text-slate-700">{baselineStats.activeBookingsCount} prenotazioni</span> già in calendario, la media storica <span className="font-mono tabular-nums font-semibold text-slate-700">{baselineStats.avgHistoricalOcc}%</span> del 2026 e la tariffa base media di <span className="font-mono tabular-nums font-semibold text-slate-700">€ {baselineStats.avgBasePrice}/notte</span> per stimare occupazione, fascia di confidenza, finestre scoperte e ADR ideale per singola camera.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-2 text-left">
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80">
                <div className="text-[11px] font-medium text-slate-500">On-the-books</div>
                <div className="font-mono tabular-nums text-lg font-bold text-slate-900 mt-0.5">
                  € {baselineStats.onTheBooksRevenue.toLocaleString('it-IT')}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {baselineStats.onTheBooksNights} notti confermate
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80">
                <div className="text-[11px] font-medium text-slate-500">Media Storica 2026</div>
                <div className="font-mono tabular-nums text-lg font-bold text-slate-900 mt-0.5">
                  {baselineStats.avgHistoricalOcc}%
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Su 12 mesi consuntivi
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80">
                <div className="text-[11px] font-medium text-slate-500">ADR Base Camere</div>
                <div className="font-mono tabular-nums text-lg font-bold text-slate-900 mt-0.5">
                  € {baselineStats.avgBasePrice}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {rooms.length} unità attive
                </div>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={handleGenerateForecast}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors"
              >
                <SparklesIcon className="w-4 h-4" />
                Avvia Previsione Occupazione AI
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Loading State */}
      {loading && (
        <section className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-3">
          <div className="w-10 h-10 rounded-full border-2 border-indigo-200 border-t-indigo-600 animate-spin mx-auto" />
          <p className="font-display text-base font-bold text-slate-900">
            Elaborazione serie storica e curva di domanda in corso...
          </p>
          <p className="text-xs text-slate-500">
            Calcolo intervalli di confidenza, ricavi stimati e suggerimenti tariffari per camera
          </p>
        </section>
      )}

      {/* Forecast Results */}
      {cachedReport && !loading && (
        <>
          {/* KPI Summary Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <div className="text-xs font-medium text-slate-500">
                Occupazione Media Prevista
              </div>
              <div className="font-mono tabular-nums text-3xl font-bold text-slate-900 mt-1.5">
                {cachedReport.avgPredictedOccupancyPct}%
              </div>
              <div className="text-xs text-slate-500 mt-1.5">
                Affidabilità modello:{' '}
                <span className="font-semibold text-indigo-700 capitalize">
                  {cachedReport.confidenceLevel}
                </span>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <div className="text-xs font-medium text-slate-500">
                Fatturato Stimato Orizzonte
              </div>
              <div className="font-mono tabular-nums text-3xl font-bold text-slate-900 mt-1.5">
                € {cachedReport.projectedTotalRevenueEur.toLocaleString('it-IT')}
              </div>
              <div className="text-xs text-slate-500 mt-1.5">
                Scenario{' '}
                {SCENARIO_OPTIONS.find((s) => s.id === cachedReport.scenario)?.label ??
                  cachedReport.scenario}{' '}
                ·{' '}
                {HORIZON_OPTIONS.find((h) => h.id === cachedReport.horizon)?.label ??
                  cachedReport.horizon}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <div className="text-xs font-medium text-slate-500">
                ADR Medio Consigliato
              </div>
              <div className="font-mono tabular-nums text-3xl font-bold text-slate-900 mt-1.5">
                € {cachedReport.projectedAvgAdrEur}
              </div>
              <div className="text-xs text-slate-500 mt-1.5 font-mono tabular-nums">
                Base attuale: € {baselineStats.avgBasePrice}/notte
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <div className="text-xs font-medium text-slate-500">
                Finestre Gap da Presidiare
              </div>
              <div className="font-mono tabular-nums text-3xl font-bold text-amber-700 mt-1.5">
                {cachedReport.gapDatesAlerts.length}
              </div>
              <div className="text-xs text-slate-500 mt-1.5">
                Aggiornato: {cachedReport.generatedAt}
              </div>
            </div>
          </div>

          {/* Executive Brief & Key Drivers */}
          <section className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  {cachedReport.headline}
                </h3>
                <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                  {cachedReport.summary}
                </p>
              </div>
            </div>

            {cachedReport.keyDrivers.length > 0 && (
              <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {cachedReport.keyDrivers.map((driver, idx) => (
                  <div
                    key={idx}
                    className="text-xs text-slate-700 bg-slate-50 rounded-lg px-3.5 py-2.5 border border-slate-200/70"
                  >
                    <span className="font-mono text-[10px] font-semibold text-indigo-600 mr-1.5">
                      0{idx + 1}
                    </span>
                    {driver}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Charts Grid */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* Occupancy Curve + Confidence Band vs Historical */}
            <section className="xl:col-span-7 bg-white rounded-xl border border-slate-200 p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Curva Occupazione Prevista vs Storico
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Linea prevista con banda min–max di confidenza e riferimento storico (%)
                  </p>
                </div>
                <div className="flex items-center gap-4 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-indigo-600" />
                    Prevista
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-indigo-100 border border-indigo-300" />
                    Range min–max
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-0.5 bg-slate-400" />
                    Storico
                  </span>
                </div>
              </div>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={chartData}
                    syncId="ai-occupancy-forecast"
                    margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={{ stroke: '#e2e8f0' }}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tickFormatter={(v) => `${v}%`}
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
                      formatter={(value: unknown, name: string) => {
                        if (name === 'bandRange' && Array.isArray(value)) {
                          return [`${value[0]}% – ${value[1]}%`, 'Intervallo confidenza'];
                        }
                        if (name === 'predictedOccupancyPct') {
                          return [`${value}%`, 'Occupazione prevista'];
                        }
                        if (name === 'historicalOccupancyPct') {
                          return [`${value}%`, 'Media storica'];
                        }
                        return [String(value), name];
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="bandRange"
                      fill="#e0e7ff"
                      stroke="none"
                      fillOpacity={0.7}
                      isAnimationActive={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="historicalOccupancyPct"
                      stroke="#94a3b8"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      dot={{ r: 3, fill: '#94a3b8' }}
                    />
                    <Line
                      type="monotone"
                      dataKey="predictedOccupancyPct"
                      stroke="#4f46e5"
                      strokeWidth={3}
                      dot={{ r: 4, fill: '#4f46e5', stroke: '#ffffff', strokeWidth: 2 }}
                      activeDot={{ r: 6 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* Projected Revenue BarChart */}
            <section className="xl:col-span-5 bg-white rounded-xl border border-slate-200 p-6">
              <div className="mb-5">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Fatturato Stimato per Periodo
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ricavi lordi proiettati (€) con tariffazione dinamica consigliata
                </p>
              </div>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={chartData}
                    syncId="ai-occupancy-forecast"
                    margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={{ stroke: '#e2e8f0' }}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={(v) => `€${v}`}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                      width={52}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: 'none',
                        borderRadius: '10px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                      formatter={(value: unknown) => [
                        `€ ${Number(value).toLocaleString('it-IT')}`,
                        'Fatturato stimato',
                      ]}
                    />
                    <Bar
                      dataKey="projectedRevenueEur"
                      fill="#4f46e5"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={42}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Period Breakdown Table */}
          <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Dettaglio Previsione e Leve Tariffarie
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Andamento atteso per sotto-periodo con variazione tariffaria consigliata
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr className="text-xs font-semibold text-slate-600">
                    <th className="px-6 py-3">Periodo</th>
                    <th className="px-6 py-3 text-right">Occupazione</th>
                    <th className="px-6 py-3 text-right">Intervallo</th>
                    <th className="px-6 py-3 text-right">Storico</th>
                    <th className="px-6 py-3 text-right">ADR Prev.</th>
                    <th className="px-6 py-3 text-right">Ricavi Stimati</th>
                    <th className="px-6 py-3">Domanda &amp; Tariffa</th>
                    <th className="px-6 py-3">Nota Operativa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {cachedReport.periods.map((period, index) => {
                    const demand = DEMAND_META[period.demandLevel] ?? DEMAND_META.medium;
                    const deltaSign = period.recommendedPriceDeltaPct > 0 ? '+' : '';
                    return (
                      <tr key={`${period.label}-${index}`} className="hover:bg-slate-50/70">
                        <td className="px-6 py-3.5 font-semibold text-slate-900 whitespace-nowrap">
                          {period.label}
                        </td>
                        <td className="px-6 py-3.5 text-right font-mono tabular-nums font-bold text-indigo-700">
                          {period.predictedOccupancyPct}%
                        </td>
                        <td className="px-6 py-3.5 text-right font-mono tabular-nums text-xs text-slate-500">
                          {period.minOccupancyPct}%–{period.maxOccupancyPct}%
                        </td>
                        <td className="px-6 py-3.5 text-right font-mono tabular-nums text-slate-600">
                          {period.historicalOccupancyPct}%
                        </td>
                        <td className="px-6 py-3.5 text-right font-mono tabular-nums text-slate-900">
                          € {period.projectedAdrEur}
                        </td>
                        <td className="px-6 py-3.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                          € {period.projectedRevenueEur.toLocaleString('it-IT')}
                        </td>
                        <td className="px-6 py-3.5 text-xs whitespace-nowrap">
                          <span className={`font-semibold ${demand.textClass}`}>
                            {demand.label}
                          </span>
                          <span className="text-slate-300 mx-1.5">·</span>
                          <span
                            className={`font-mono font-semibold ${
                              period.recommendedPriceDeltaPct > 0
                                ? 'text-emerald-700'
                                : period.recommendedPriceDeltaPct < 0
                                  ? 'text-amber-700'
                                  : 'text-slate-600'
                            }`}
                          >
                            {deltaSign}
                            {period.recommendedPriceDeltaPct}%
                          </span>
                        </td>
                        <td className="px-6 py-3.5 text-xs text-slate-600 max-w-xs">
                          {period.note}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Room Forecasts + Gap Alerts / Strategic Actions */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* Room-level Forecast & Rate Application */}
            <section className="xl:col-span-7 bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Domanda e Tariffa Consigliata per Camera
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Applica le tariffe suggerite direttamente al listino camere
                  </p>
                </div>
                {cachedReport.roomForecasts.length > 0 && (
                  <button
                    type="button"
                    onClick={handleApplyAllSuggestedRates}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <SlidersIcon className="w-3.5 h-3.5" />
                    Applica tutte le tariffe
                  </button>
                )}
              </div>

              <div className="divide-y divide-slate-100">
                {cachedReport.roomForecasts.map((rf) => {
                  const diff = Math.round(rf.suggestedRateEur - rf.currentPriceEur);
                  return (
                    <div
                      key={rf.roomId}
                      className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                          <span className="font-mono text-xs text-slate-500">
                            {rf.roomId}
                          </span>
                          <span>{rf.roomName}</span>
                          <span className="text-slate-300">·</span>
                          <span className="font-mono text-xs text-indigo-700">
                            {rf.projectedOccupancyPct}% occ.
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                          {rf.recommendation}
                        </p>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right font-mono tabular-nums">
                          <div className="text-xs text-slate-400 line-through">
                            € {rf.currentPriceEur}
                          </div>
                          <div className="text-sm font-bold text-slate-900">
                            € {Math.round(rf.suggestedRateEur)}/notte
                            {diff !== 0 && (
                              <span
                                className={`ml-1 text-[11px] font-semibold ${
                                  diff > 0 ? 'text-emerald-700' : 'text-amber-700'
                                }`}
                              >
                                ({diff > 0 ? '+' : ''}
                                {diff}€)
                              </span>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            onApplyRoomPrice([
                              {
                                roomId: rf.roomId,
                                price: Math.round(rf.suggestedRateEur),
                              },
                            ])
                          }
                          className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:border-indigo-300 hover:text-indigo-700 rounded-lg transition-colors whitespace-nowrap"
                        >
                          Applica
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Gap Dates Alerts & Strategic Actions */}
            <section className="xl:col-span-5 space-y-5">
              <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Finestre di Bassa Occupazione
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('bookings')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-800"
                  >
                    <CalendarIcon className="w-3.5 h-3.5" />
                    Apri Calendario
                  </button>
                </div>

                <div className="divide-y divide-slate-100">
                  {cachedReport.gapDatesAlerts.map((alert, idx) => (
                    <div key={idx} className="py-3 first:pt-0 last:pb-0 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900">
                          {alert.windowLabel}
                        </span>
                        <span className="font-mono tabular-nums font-bold text-amber-700">
                          {alert.expectedOccupancyPct}% attesa
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">{alert.reason}</p>
                      <p className="text-xs font-medium text-indigo-700">
                        Leva consigliata: {alert.suggestedPromo}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {cachedReport.strategicActions.length > 0 && (
                <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3.5">
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Azioni Operative Consigliate
                  </h3>
                  <div className="divide-y divide-slate-100">
                    {cachedReport.strategicActions.map((act, idx) => (
                      <div key={idx} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900">
                            {act.title}
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-emerald-700 shrink-0">
                            {act.impactLabel}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 leading-relaxed">
                          {act.detail}
                        </p>
                        <div>
                          <button
                            type="button"
                            onClick={() => onNavigateTab(act.targetTab || 'pricing')}
                            className="text-xs font-semibold text-indigo-700 hover:text-indigo-800"
                          >
                            Vai alla sezione →
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
};

export default OccupancyForecastAI;
