import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { MONTHLY_METRICS_BY_YEAR } from '../constants';
import {
  fetchExecutiveInsights,
  PropertyInsightSnapshot,
} from '../services/geminiService';
import { computeGuestLoyaltyProfiles } from '../services/loyaltyService';
import { exportAiInsightsPdf } from '../services/pdfReportService';
import {
  AIExecutiveInsightReport,
  AutomatedTask,
  Booking,
  Guest,
  GuestReview,
  InsightFocus,
  LoyaltyConfig,
  LoyaltyTransaction,
  MaintenanceTicket,
  PropertyDocument,
  Room,
} from '../types';
import {
  DownloadIcon,
  FileTextIcon,
  SparklesIcon,
  TrendingUpIcon,
} from './Icons';

interface AIInsightsDashboardProps {
  rooms: Room[];
  bookings: Booking[];
  guests: Guest[];
  maintenanceTickets: MaintenanceTicket[];
  reviews: GuestReview[];
  automatedTasks: AutomatedTask[];
  documents: PropertyDocument[];
  loyaltyConfig: LoyaltyConfig;
  loyaltyTransactions: LoyaltyTransaction[];
  cachedReport: AIExecutiveInsightReport | null;
  onSaveReport: (report: AIExecutiveInsightReport) => void;
  onNavigateTab: (tab: string) => void;
  onNotify?: (message: string) => void;
}

const FOCUS_OPTIONS: { id: InsightFocus; label: string }[] = [
  { id: 'general', label: 'Panoramica Generale' },
  { id: 'revenue', label: 'Ricavi & Tariffe' },
  { id: 'quality', label: 'Qualità & Ospiti' },
  { id: 'operations', label: 'Operatività & Documenti' },
];

const QUICK_QUESTIONS: string[] = [
  'Quali camere hanno margine di incremento tariffario a dicembre?',
  'Quali criticità operative o recensioni richiedono intervento immediato?',
  'Come convertire più ospiti OTA in prenotazioni dirette con il programma fedeltà?',
];

const IMPACT_LABELS: Record<'high' | 'medium' | 'low', string> = {
  high: 'Impatto Alto',
  medium: 'Impatto Medio',
  low: 'Impatto Basso',
};

const CATEGORY_LABELS: Record<'revenue' | 'operations' | 'quality' | 'loyalty', string> = {
  revenue: 'Ricavi',
  operations: 'Operatività',
  quality: 'Qualità',
  loyalty: 'Fedeltà',
};

const ALLOWED_TABS = new Set([
  'pricing',
  'revenue-report',
  'bookings',
  'maintenance',
  'sentiment',
  'automation',
  'loyalty',
  'documents',
  'remote-checkin',
  'tourist-tax',
]);

const formatCurrency = (value: number): string =>
  new Intl.NumberFormat('it-IT', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(value);

const AIInsightsDashboard: React.FC<AIInsightsDashboardProps> = ({
  rooms,
  bookings,
  guests,
  maintenanceTickets,
  reviews,
  automatedTasks,
  documents,
  loyaltyConfig,
  loyaltyTransactions,
  cachedReport,
  onSaveReport,
  onNavigateTab,
  onNotify,
}) => {
  const [focus, setFocus] = useState<InsightFocus>(cachedReport?.focus ?? 'general');
  const [customQuestion, setCustomQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loyaltyProfiles = useMemo(
    () =>
      computeGuestLoyaltyProfiles(
        guests,
        bookings,
        loyaltyConfig,
        loyaltyTransactions
      ),
    [guests, bookings, loyaltyConfig, loyaltyTransactions]
  );

  const metrics = useMemo(() => {
    const activeBookings = bookings.filter((b) => b.status !== 'cancelled');
    const pendingBookings = bookings.filter((b) => b.status === 'pending');
    const activeRevenue = activeBookings.reduce((sum, b) => sum + b.totalPrice, 0);
    const avgBasePrice =
      rooms.length > 0
        ? Math.round(rooms.reduce((sum, r) => sum + r.price, 0) / rooms.length)
        : 0;
    const decData = MONTHLY_METRICS_BY_YEAR['2026'].find((m) => m.monthIndex === 12);
    const decOccupancy = decData?.occupancyRate ?? 74;

    const avgSentiment =
      reviews.length > 0
        ? Math.round(reviews.reduce((sum, r) => sum + r.score, 0) / reviews.length)
        : 0;
    const unrepliedReviews = reviews.filter((r) => !r.replied).length;
    const negativeReviews = reviews.filter((r) => r.sentiment === 'negative').length;

    const openMaintenance = maintenanceTickets.filter((t) => t.status !== 'resolved');
    const urgentMaintenance = openMaintenance.filter(
      (t) => t.priority === 'urgent' || t.priority === 'high'
    );
    const pendingTasks = automatedTasks.filter((t) => t.status === 'pending').length;

    const pendingDocs = documents.filter((d) => d.status === 'pending').length;
    const expiringDocs = documents.filter((d) => d.status === 'expiring').length;
    const vipLoyaltyCount = loyaltyProfiles.filter(
      (p) => p.tier.id === 'gold' || p.tier.id === 'platinum'
    ).length;

    const roomBreakdown = rooms.map((room) => {
      const roomBookings = activeBookings.filter((b) => b.roomId === room.id);
      const revenue = roomBookings.reduce((sum, b) => sum + b.totalPrice, 0);
      const potentialTarget = Math.round(room.price * 22); // 22 notti target (~71% occ.)
      return {
        id: room.id,
        name: room.name,
        status: room.status,
        priceEur: room.price,
        bookingsCount: roomBookings.length,
        revenueEur: revenue,
        potentialEur: Math.max(revenue, potentialTarget),
      };
    });

    const snapshot: PropertyInsightSnapshot = {
      roomsCount: rooms.length,
      occupiedRooms: rooms.filter((r) => r.status === 'occupied').length,
      availableRooms: rooms.filter((r) => r.status === 'available').length,
      cleaningOrMaintenanceRooms: rooms.filter(
        (r) => r.status === 'cleaning' || r.status === 'maintenance'
      ).length,
      activeBookingsCount: activeBookings.length,
      pendingBookingsCount: pendingBookings.length,
      activeBookingsRevenueEur: activeRevenue,
      averageRoomBasePriceEur: avgBasePrice,
      decemberOccupancyPct: decOccupancy,
      avgSentimentScore: avgSentiment,
      unrepliedReviewsCount: unrepliedReviews,
      negativeReviewsCount: negativeReviews,
      openMaintenanceCount: openMaintenance.length,
      urgentMaintenanceCount: urgentMaintenance.length,
      pendingTasksCount: pendingTasks,
      pendingDocumentsCount: pendingDocs,
      expiringDocumentsCount: expiringDocs,
      vipLoyaltyGuestsCount: vipLoyaltyCount,
      roomBreakdown: roomBreakdown.map(
        ({ id, name, status, priceEur, bookingsCount, revenueEur }) => ({
          id,
          name,
          status,
          priceEur,
          bookingsCount,
          revenueEur,
        })
      ),
    };

    return {
      activeBookingsCount: activeBookings.length,
      pendingBookingsCount: pendingBookings.length,
      activeRevenue,
      avgBasePrice,
      decOccupancy,
      avgSentiment,
      unrepliedReviews,
      negativeReviews,
      openMaintenanceCount: openMaintenance.length,
      urgentMaintenanceCount: urgentMaintenance.length,
      pendingTasks,
      pendingDocs,
      expiringDocs,
      vipLoyaltyCount,
      roomBreakdown,
      snapshot,
    };
  }, [
    rooms,
    bookings,
    reviews,
    maintenanceTickets,
    automatedTasks,
    documents,
    loyaltyProfiles,
  ]);

  const topicBreakdown = useMemo(() => {
    const map = new Map<string, { positive: number; neutral: number; negative: number }>();
    reviews.forEach((rev) => {
      rev.topics.forEach((t) => {
        const current = map.get(t.topic) ?? { positive: 0, neutral: 0, negative: 0 };
        current[t.sentiment] += 1;
        map.set(t.topic, current);
      });
    });

    return Array.from(map.entries())
      .map(([topic, counts]) => {
        const total = counts.positive + counts.neutral + counts.negative;
        const score =
          total > 0
            ? Math.round(
                ((counts.positive * 100 + counts.neutral * 65 + counts.negative * 25) /
                  total)
              )
            : 80;
        return {
          topic,
          score,
          mentions: total,
        };
      })
      .sort((a, b) => b.score - a.score);
  }, [reviews]);

  const handleGenerateInsights = async (questionOverride?: string) => {
    const q = (questionOverride ?? customQuestion).trim();
    setLoading(true);
    setErrorMessage(null);
    try {
      const result = await fetchExecutiveInsights(
        focus,
        metrics.snapshot,
        q || undefined
      );
      const report: AIExecutiveInsightReport = {
        generatedAt: new Date().toLocaleTimeString('it-IT', {
          hour: '2-digit',
          minute: '2-digit',
        }),
        focus,
        headline: result.headline,
        executiveSummary: result.executiveSummary,
        opportunities: Array.isArray(result.opportunities) ? result.opportunities : [],
        riskAlerts: Array.isArray(result.riskAlerts) ? result.riskAlerts : [],
        recommendations: (Array.isArray(result.recommendations)
          ? result.recommendations
          : []
        ).map((rec, idx) => ({
          ...rec,
          id: rec.id || `rec-${idx + 1}`,
          targetTab: ALLOWED_TABS.has(rec.targetTab) ? rec.targetTab : 'dashboard',
        })),
      };
      onSaveReport(report);
      onNotify?.('Analisi AI Insight aggiornata sui dati reali');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Errore imprevisto durante la generazione degli insight AI.';
      setErrorMessage(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleExportPdf = () => {
    if (!cachedReport) return;
    const focusLabel =
      FOCUS_OPTIONS.find((opt) => opt.id === cachedReport.focus)?.label ??
      'Panoramica Generale';
    exportAiInsightsPdf({
      headline: cachedReport.headline,
      executiveSummary: cachedReport.executiveSummary,
      focusLabel,
      activeRevenue: metrics.activeRevenue,
      avgAdr: metrics.avgBasePrice,
      avgSentiment: metrics.avgSentiment,
      openMaintenanceCount: metrics.openMaintenanceCount,
      recommendations: cachedReport.recommendations,
      riskAlerts: cachedReport.riskAlerts,
    });
    onNotify?.('Brief AI Insight esportato in PDF');
  };

  return (
    <div className="space-y-8 animate-view-enter">
      {/* Header */}
      <header className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500 mb-1">
            Intelligenza decisionale su ricavi, qualità e operatività
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Dashboard AI Insight
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Sintesi strategica generata dai dati live di camere, tariffe, recensioni, manutenzioni e documenti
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
              Esporta Brief PDF
            </button>
          )}
          <button
            type="button"
            onClick={() => handleGenerateInsights()}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <SparklesIcon className="w-3.5 h-3.5" />
            <span>{loading ? 'Elaborazione in corso...' : 'Genera Analisi AI'}</span>
          </button>
        </div>
      </header>

      {/* Live Operational KPI Strip */}
      <section
        aria-label="Indicatori operativi per l'analisi"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5"
      >
        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500">Portafoglio Prenotazioni</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-2">
            {formatCurrency(metrics.activeRevenue)}
          </div>
          <div className="text-xs text-slate-500 mt-2 flex items-center gap-1.5">
            <span className="font-mono tabular-nums font-semibold text-indigo-700">
              {metrics.activeBookingsCount} attive
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {metrics.pendingBookingsCount} in attesa
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Occ. {metrics.decOccupancy}%</span>
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500">Qualità &amp; Sentiment</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-2">
            {metrics.avgSentiment} / 100
          </div>
          <div className="text-xs text-slate-500 mt-2 flex items-center gap-1.5">
            <span className="font-mono tabular-nums font-semibold text-amber-700">
              {metrics.unrepliedReviews} senza risposta
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {metrics.negativeReviews} critiche
            </span>
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500">Presidio Tecnico &amp; Task</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-2">
            {metrics.openMaintenanceCount} ticket
          </div>
          <div className="text-xs text-slate-500 mt-2 flex items-center gap-1.5">
            <span className="font-mono tabular-nums font-semibold text-rose-700">
              {metrics.urgentMaintenanceCount} prioritari
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {metrics.pendingTasks} task aperti
            </span>
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="text-xs font-medium text-slate-500">Conformità &amp; Fedeltà</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-2">
            {metrics.vipLoyaltyCount} ospiti VIP
          </div>
          <div className="text-xs text-slate-500 mt-2 flex items-center gap-1.5">
            <span className="font-mono tabular-nums font-semibold text-slate-700">
              {metrics.pendingDocs} doc. in attesa
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {metrics.expiringDocs} in scadenza
            </span>
          </div>
        </div>
      </section>

      {/* AI Strategy Prompt & Focus Bar */}
      <section
        aria-label="Configurazione analisi AI"
        className="bg-white p-6 rounded-xl border border-slate-200 space-y-5"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Console Strategica AI
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Seleziona l&apos;area di analisi o poni una domanda diretta sullo stato della struttura
            </p>
          </div>

          <div
            role="group"
            aria-label="Focus analisi"
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200/80"
          >
            {FOCUS_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setFocus(option.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  focus === option.id
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleGenerateInsights();
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <input
            type="text"
            value={customQuestion}
            onChange={(e) => setCustomQuestion(e.target.value)}
            placeholder="Es. Come ottimizzare i prezzi per il ponte di dicembre o ridurre le segnalazioni in Suite 201?"
            aria-label="Domanda strategica personalizzata"
            className="flex-1 px-4 py-2.5 text-sm border border-slate-200 rounded-lg bg-slate-50/60 focus:bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
          >
            <TrendingUpIcon className="w-3.5 h-3.5" />
            <span>{loading ? 'Analisi in corso...' : 'Analizza Dati Live'}</span>
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs text-slate-500">Suggerimenti rapidi:</span>
          {QUICK_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading}
              onClick={() => {
                setCustomQuestion(q);
                handleGenerateInsights(q);
              }}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors text-left"
            >
              {q}
            </button>
          ))}
        </div>
      </section>

      {/* Error State */}
      {errorMessage && (
        <section
          role="alert"
          className="bg-rose-50 border border-rose-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div>
            <h4 className="text-sm font-semibold text-rose-900">
              Impossibile completare l&apos;analisi AI
            </h4>
            <p className="text-xs text-rose-800 mt-1">{errorMessage}</p>
          </div>
          <button
            type="button"
            onClick={() => handleGenerateInsights()}
            className="px-4 py-2 text-xs font-semibold text-white bg-rose-700 rounded-lg hover:bg-rose-800 transition-colors whitespace-nowrap shrink-0"
          >
            Riprova Analisi
          </button>
        </section>
      )}

      {/* Loading Skeleton */}
      {loading && (
        <section
          aria-label="Caricamento analisi AI"
          className="bg-white p-6 rounded-xl border border-slate-200 space-y-4 animate-pulse"
        >
          <div className="h-5 w-64 bg-slate-200 rounded" />
          <div className="h-4 w-full bg-slate-100 rounded" />
          <div className="h-4 w-5/6 bg-slate-100 rounded" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
            <div className="h-28 bg-slate-100 rounded-lg" />
            <div className="h-28 bg-slate-100 rounded-lg" />
            <div className="h-28 bg-slate-100 rounded-lg" />
          </div>
        </section>
      )}

      {/* Empty Ready State (before first generation) */}
      {!loading && !cachedReport && !errorMessage && (
        <section className="bg-white p-8 rounded-xl border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="max-w-2xl">
            <h3 className="font-display text-lg font-bold text-slate-900">
              Pronto per l&apos;analisi strategica dei dati della struttura
            </h3>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              Avvia la sintesi AI per incrociare occupazione, performance per camera, recensioni recenti, segnalazioni di manutenzione e documenti in scadenza in un piano d&apos;azione operativo.
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleGenerateInsights()}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0"
          >
            <SparklesIcon className="w-4 h-4" />
            <span>Avvia Prima Analisi</span>
          </button>
        </section>
      )}

      {/* Generated AI Report */}
      {!loading && cachedReport && (
        <section aria-label="Risultati analisi AI" className="space-y-6">
          <article className="bg-white p-6 rounded-xl border border-slate-200 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
              <div className="max-w-3xl">
                <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                  <span>
                    {FOCUS_OPTIONS.find((f) => f.id === cachedReport.focus)?.label ??
                      'Panoramica Generale'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    Aggiornato alle {cachedReport.generatedAt}
                  </span>
                </div>
                <h3 className="font-display text-xl font-bold text-slate-900 text-balance">
                  {cachedReport.headline}
                </h3>
              </div>
              <button
                type="button"
                onClick={handleExportPdf}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <FileTextIcon className="w-3.5 h-3.5" />
                Scarica Brief PDF
              </button>
            </div>

            <p className="text-sm text-slate-700 leading-relaxed max-w-4xl">
              {cachedReport.executiveSummary}
            </p>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
              <div className="pt-4 border-t border-slate-100">
                <h4 className="text-xs font-semibold text-emerald-800 mb-3">
                  Opportunità di Crescita Individuate
                </h4>
                <ul className="space-y-2.5 text-sm text-slate-700">
                  {cachedReport.opportunities.map((opp, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <span className="font-mono text-xs text-emerald-700 mt-0.5 shrink-0">
                        0{i + 1}.
                      </span>
                      <span>{opp}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-4 border-t border-slate-100">
                <h4 className="text-xs font-semibold text-amber-800 mb-3">
                  Rischi e Scadenze da Presidiare
                </h4>
                <ul className="space-y-2.5 text-sm text-slate-700">
                  {cachedReport.riskAlerts.map((risk, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <span className="font-mono text-xs text-amber-700 mt-0.5 shrink-0">
                        !
                      </span>
                      <span>{risk}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </article>

          {/* Recommendations Grid */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Piano d&apos;Azione Prioritario
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Interventi consigliati collegati direttamente ai moduli operativi
                </p>
              </div>
              <span className="font-mono tabular-nums text-xs text-slate-500">
                {cachedReport.recommendations.length} azioni
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {cachedReport.recommendations.map((rec) => {
                const impactColor =
                  rec.impact === 'high'
                    ? 'text-rose-700'
                    : rec.impact === 'medium'
                      ? 'text-amber-700'
                      : 'text-slate-600';

                return (
                  <div
                    key={rec.id}
                    className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="space-y-1.5 max-w-3xl">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={`font-semibold ${impactColor}`}>
                          {IMPACT_LABELS[rec.impact] ?? 'Impatto Medio'}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-slate-600 font-medium">
                          {CATEGORY_LABELS[rec.category] ?? 'Strategia'}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-indigo-700">
                          {rec.metricHighlight}
                        </span>
                      </div>
                      <h4 className="font-display text-base font-bold text-slate-900">
                        {rec.title}
                      </h4>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        {rec.rationale}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onNavigateTab(rec.targetTab)}
                      className="px-4 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start md:self-center"
                    >
                      {rec.actionLabel || 'Apri modulo'} →
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Real-Time Diagnostic Charts */}
      <section
        aria-label="Grafici diagnostici struttura"
        className="grid grid-cols-1 xl:grid-cols-2 gap-6"
      >
        <article className="bg-white p-6 rounded-xl border border-slate-200 flex flex-col">
          <div className="flex items-start justify-between gap-3 mb-5">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Ricavi Correnti vs Potenziale per Camera
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Confronto tra prenotazioni registrate e capacità target mensile (22 notti)
              </p>
            </div>
            <span className="font-mono tabular-nums text-xs font-semibold text-indigo-700">
              ADR base {formatCurrency(metrics.avgBasePrice)}
            </span>
          </div>

          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={metrics.roomBreakdown}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis
                  dataKey="name"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#475569', fontSize: 11 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  tickFormatter={(v: number) => `€${v}`}
                />
                <Tooltip
                  formatter={(value: number | string | undefined, name: string | undefined) => [
                    formatCurrency(Number(value ?? 0)),
                    name === 'revenueEur' ? 'Ricavo Attuale' : 'Potenziale Target',
                  ]}
                />
                <Bar
                  dataKey="revenueEur"
                  name="revenueEur"
                  fill="#4f46e5"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={28}
                />
                <Bar
                  dataKey="potentialEur"
                  name="potentialEur"
                  fill="#cbd5e1"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={28}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="bg-white p-6 rounded-xl border border-slate-200 flex flex-col">
          <div className="flex items-start justify-between gap-3 mb-5">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Punteggio Qualità per Tema (Recensioni)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Aree di forza e criticità emerse dai soggiorni recenti
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('sentiment')}
              className="text-xs font-semibold text-indigo-700 hover:text-indigo-800 whitespace-nowrap shrink-0"
            >
              Vai a Sentiment →
            </button>
          </div>

          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={topicBreakdown}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 8, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f1f5f9" />
                <XAxis
                  type="number"
                  domain={[0, 100]}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                />
                <YAxis
                  type="category"
                  dataKey="topic"
                  width={95}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#334155', fontSize: 12 }}
                />
                <Tooltip
                  formatter={(value: number | string | undefined) => [
                    `${Number(value ?? 0)} / 100`,
                    'Indice Qualità',
                  ]}
                />
                <Bar dataKey="score" radius={[0, 5, 5, 0]} barSize={20}>
                  {topicBreakdown.map((entry) => (
                    <Cell
                      key={entry.topic}
                      fill={
                        entry.score >= 80
                          ? '#059669'
                          : entry.score >= 60
                            ? '#d97706'
                            : '#dc2626'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>
      </section>
    </div>
  );
};

export default AIInsightsDashboard;
