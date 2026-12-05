import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CHANNEL_REVENUE_SHARES } from '../constants';
import {
  computeDailyLiveSeries,
  computeRealtimeMonthlyMetrics,
  computeRealtimeWeeklyBookings,
  DailyLiveMetric,
  DashboardDataMode,
  DashboardPeriodFilter,
  DashboardRoomTypeFilter,
  DashboardYear,
  EnrichedMonthlyMetric,
} from '../services/dashboardAnalyticsService';
import { exportExecutiveDashboardPdf } from '../services/pdfReportService';
import {
  AutomatedTask,
  Booking,
  BookingTaxRecord,
  Guest,
  GuestReview,
  LoyaltyConfig,
  LoyaltyTransaction,
  MaintenanceTicket,
  Room,
  RoomStatus,
  TouristTaxConfig,
} from '../types';
import { DownloadIcon, FileTextIcon, SlidersIcon } from './Icons';
import PdfReportBuilderModal from './PdfReportBuilderModal';

type SelectedYear = DashboardYear;
type PeriodFilter = DashboardPeriodFilter;
type ChartGranularity = 'monthly' | 'daily-live';
type DetailTableView = 'monthly' | 'rooms' | 'channels';

interface DashboardProps {
  rooms: Room[];
  bookings: Booking[];
  guests?: Guest[];
  maintenanceTickets?: MaintenanceTicket[];
  reviews?: GuestReview[];
  automatedTasks?: AutomatedTask[];
  taxConfig?: TouristTaxConfig;
  taxRecords?: Record<string, BookingTaxRecord>;
  loyaltyConfig?: LoyaltyConfig;
  loyaltyTransactions?: LoyaltyTransaction[];
  propertyName?: string;
  onNavigateTab?: (tab: string) => void;
  onNotify?: (message: string) => void;
}

const AVG_OTA_COMMISSION_RATE = CHANNEL_REVENUE_SHARES.reduce(
  (acc, c) => acc + (c.sharePct / 100) * c.commissionRate,
  0
);

const PERIOD_LABELS: Record<PeriodFilter, string> = {
  all: '12 Mesi',
  h1: '1° Semestre (Gen–Giu)',
  h2: '2° Semestre (Lug–Dic)',
  peak: 'Alta Stagione (Mag–Set)',
};

const ROOM_TYPE_LABELS: Record<Room['type'], string> = {
  single: 'Singola',
  double: 'Doppia',
  suite: 'Suite',
  family: 'Family',
};

const ROOM_STATUS_LABELS: Record<RoomStatus, string> = {
  available: 'Libera',
  occupied: 'Occupata',
  cleaning: 'In pulizia',
  maintenance: 'Manutenzione',
};

interface ChartTooltipEntry {
  dataKey?: string;
  name?: string;
  value?: number;
  color?: string;
  payload?: EnrichedMonthlyMetric;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<ChartTooltipEntry>;
}

interface DailyTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: DailyLiveMetric }>;
}

const formatCurrency = (value: number): string =>
  new Intl.NumberFormat('it-IT', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(value);

const formatPercent = (value: number): string =>
  `${value.toFixed(1).replace('.', ',')}%`;

const OccupancyTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  const yoyDelta = row.occupancyRate - row.prevYearOccupancyRate;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-lg text-xs min-w-[215px]">
      <div className="font-semibold text-slate-900 mb-2 pb-1.5 border-b border-slate-100 flex items-center justify-between gap-4">
        <span>{row.fullMonth}</span>
        <span className="font-mono tabular-nums text-slate-500">
          {row.nightsSold}/{row.totalAvailableNights} notti
        </span>
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600">Tasso occupazione</span>
          <span className="font-mono tabular-nums font-semibold text-indigo-700">
            {row.occupancyRate}%
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500">Anno precedente</span>
          <span className="font-mono tabular-nums text-slate-700">
            {row.prevYearOccupancyRate}%
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100">
          <span className="text-slate-500">Variazione annua</span>
          <span
            className={`font-mono tabular-nums font-semibold ${
              yoyDelta >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {yoyDelta >= 0 ? `+${yoyDelta}` : yoyDelta} pt
          </span>
        </div>
      </div>
    </div>
  );
};

const RevenueTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  const remaining = Math.max(0, row.estimatedRevenue - row.confirmedRevenue);

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-lg text-xs min-w-[230px]">
      <div className="font-semibold text-slate-900 mb-2 pb-1.5 border-b border-slate-100 flex items-center justify-between gap-4">
        <span>{row.fullMonth}</span>
        <span className="font-mono tabular-nums text-slate-500">
          RevPAR {formatCurrency(row.revpar ?? 0)}
        </span>
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600">Fatturato stimato</span>
          <span className="font-mono tabular-nums font-semibold text-slate-900">
            {formatCurrency(row.estimatedRevenue)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500">Già confermato</span>
          <span className="font-mono tabular-nums text-indigo-700 font-medium">
            {formatCurrency(row.confirmedRevenue)}
          </span>
        </div>
        {remaining > 0 && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500">Previsione residua</span>
            <span className="font-mono tabular-nums text-amber-700 font-medium">
              {formatCurrency(remaining)}
            </span>
          </div>
        )}
        <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100">
          <span className="text-slate-500">Netto stimato (post OTA)</span>
          <span className="font-mono tabular-nums font-semibold text-emerald-700">
            {formatCurrency(row.netRevenue ?? row.estimatedRevenue)}
          </span>
        </div>
        {row.liveBookingsCount > 0 && (
          <div className="flex items-center justify-between gap-4 text-[11px] text-indigo-700 pt-1">
            <span>Prenotazioni live nel mese</span>
            <span className="font-mono tabular-nums font-semibold">
              {row.liveBookingsCount} ({row.liveNightsCount} notti)
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

const DailyOccupancyTooltip: React.FC<DailyTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-lg text-xs min-w-[205px]">
      <div className="font-semibold text-slate-900 mb-2 pb-1.5 border-b border-slate-100 flex items-center justify-between gap-4">
        <span className="font-mono">{row.dateStr}</span>
        <span className="font-mono tabular-nums text-indigo-700 font-semibold">
          {row.occupancyRate}%
        </span>
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600">Camere occupate</span>
          <span className="font-mono tabular-nums font-semibold text-slate-900">
            {row.occupiedRooms}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500">Camere libere</span>
          <span className="font-mono tabular-nums font-medium text-emerald-700">
            {row.availableRooms}
          </span>
        </div>
      </div>
    </div>
  );
};

const DailyRevenueTooltip: React.FC<DailyTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-lg text-xs min-w-[215px]">
      <div className="font-semibold text-slate-900 mb-2 pb-1.5 border-b border-slate-100 flex items-center justify-between gap-4">
        <span className="font-mono">{row.dateStr}</span>
        <span className="font-mono tabular-nums font-semibold text-slate-900">
          {formatCurrency(row.totalRevenue)}
        </span>
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-600">Ricavi confermati</span>
          <span className="font-mono tabular-nums font-semibold text-indigo-700">
            {formatCurrency(row.confirmedRevenue)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500">In attesa conferma</span>
          <span className="font-mono tabular-nums font-medium text-amber-700">
            {formatCurrency(row.pendingRevenue)}
          </span>
        </div>
      </div>
    </div>
  );
};

const WeeklyTooltip: React.FC<{
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: { name: string; bookings: number; revenue: number } }>;
}> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-lg text-xs min-w-[160px]">
      <div className="font-semibold text-slate-900 mb-1.5">{row.name}</div>
      <div className="flex items-center justify-between gap-4 text-slate-600">
        <span>Prenotazioni</span>
        <span className="font-mono tabular-nums font-semibold text-slate-900">
          {row.bookings}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 text-slate-500 mt-1">
        <span>Valore</span>
        <span className="font-mono tabular-nums font-medium text-indigo-700">
          {formatCurrency(row.revenue)}
        </span>
      </div>
    </div>
  );
};

const RoomTooltip: React.FC<{
  active?: boolean;
  payload?: ReadonlyArray<{
    payload?: {
      shortLabel: string;
      name: string;
      revenue: number;
      nights: number;
      bookingsCount: number;
      basePrice: number;
    };
  }>;
}> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-lg text-xs min-w-[195px]">
      <div className="font-semibold text-slate-900 mb-2 pb-1 border-b border-slate-100">
        {row.shortLabel} · {row.name}
      </div>
      <div className="space-y-1">
        <div className="flex justify-between gap-4">
          <span className="text-slate-500">Ricavi attivi</span>
          <span className="font-mono tabular-nums font-semibold text-indigo-700">
            {formatCurrency(row.revenue)}
          </span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-slate-500">Notti prenotate</span>
          <span className="font-mono tabular-nums text-slate-800">{row.nights}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-slate-500">Prenotazioni</span>
          <span className="font-mono tabular-nums text-slate-800">
            {row.bookingsCount}
          </span>
        </div>
      </div>
    </div>
  );
};

const ChannelTooltip: React.FC<{
  active?: boolean;
  payload?: ReadonlyArray<{
    payload?: { channel: string; gross: number; fees: number; net: number; sharePct: number };
  }>;
}> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-lg text-xs min-w-[205px]">
      <div className="font-semibold text-slate-900 mb-2 pb-1 border-b border-slate-100 flex justify-between gap-3">
        <span>{row.channel}</span>
        <span className="font-mono tabular-nums text-slate-500">{row.sharePct}%</span>
      </div>
      <div className="space-y-1">
        <div className="flex justify-between gap-4">
          <span className="text-slate-500">Lordo</span>
          <span className="font-mono tabular-nums font-semibold text-slate-900">
            {formatCurrency(row.gross)}
          </span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-slate-500">Commissioni OTA</span>
          <span className="font-mono tabular-nums text-amber-700">
            -{formatCurrency(row.fees)}
          </span>
        </div>
        <div className="flex justify-between gap-4 pt-1 border-t border-slate-100">
          <span className="text-slate-700 font-medium">Netto</span>
          <span className="font-mono tabular-nums font-semibold text-emerald-700">
            {formatCurrency(row.net)}
          </span>
        </div>
      </div>
    </div>
  );
};

const calculateBookingNights = (checkIn: string, checkOut: string): number => {
  const s = new Date(checkIn).getTime();
  const e = new Date(checkOut).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return 1;
  return Math.max(1, Math.round((e - s) / (1000 * 60 * 60 * 24)));
};

const Dashboard: React.FC<DashboardProps> = ({
  rooms,
  bookings,
  guests = [],
  maintenanceTickets = [],
  reviews = [],
  automatedTasks = [],
  taxConfig,
  taxRecords,
  loyaltyConfig,
  loyaltyTransactions,
  propertyName,
  onNavigateTab,
  onNotify,
}) => {
  const [selectedYear, setSelectedYear] = useState<SelectedYear>('2026');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('all');
  const [roomTypeFilter, setRoomTypeFilter] =
    useState<DashboardRoomTypeFilter>('all');
  const [dataMode, setDataMode] = useState<DashboardDataMode>('blended');
  const [chartGranularity, setChartGranularity] =
    useState<ChartGranularity>('monthly');
  const [selectedMonthIndex, setSelectedMonthIndex] = useState<number | null>(
    null
  );
  const [showPrevYearComparison, setShowPrevYearComparison] = useState<boolean>(true);
  const [showAdrLine, setShowAdrLine] = useState<boolean>(true);
  const [detailTableView, setDetailTableView] = useState<DetailTableView>('monthly');
  const [pdfBuilderOpen, setPdfBuilderOpen] = useState<boolean>(false);
  const [lastUpdatedTime, setLastUpdatedTime] = useState<string>(() =>
    new Date().toLocaleTimeString('it-IT', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  );

  useEffect(() => {
    setLastUpdatedTime(
      new Date().toLocaleTimeString('it-IT', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    );
  }, [bookings, rooms]);

  const filteredMonthlyData = useMemo(
    () =>
      computeRealtimeMonthlyMetrics({
        year: selectedYear,
        periodFilter,
        roomTypeFilter,
        dataMode,
        rooms,
        bookings,
      }),
    [selectedYear, periodFilter, roomTypeFilter, dataMode, rooms, bookings]
  );

  const dailyLiveSeries = useMemo(
    () =>
      computeDailyLiveSeries({
        year: Number(selectedYear),
        monthIndex: 11, // Dicembre (mese operativo attivo)
        rooms,
        bookings,
        roomTypeFilter,
      }),
    [selectedYear, rooms, bookings, roomTypeFilter]
  );

  const liveWeeklyBookingsData = useMemo(
    () => computeRealtimeWeeklyBookings(bookings),
    [bookings]
  );

  const activeBookingsCount = useMemo(
    () => bookings.filter((b) => b.status !== 'cancelled').length,
    [bookings]
  );

  const inspectedMonth = useMemo(() => {
    if (selectedMonthIndex === null) return null;
    return (
      filteredMonthlyData.find((m) => m.monthIndex === selectedMonthIndex) ??
      null
    );
  }, [filteredMonthlyData, selectedMonthIndex]);

  const inspectedMonthBookings = useMemo(() => {
    if (!inspectedMonth) return [];
    const yr = Number(selectedYear);
    const pad2 = (n: number) => String(n).padStart(2, '0');
    const monthStart = `${yr}-${pad2(inspectedMonth.monthIndex)}-01`;
    const nextMonth = new Date(yr, inspectedMonth.monthIndex, 1);
    const monthEnd = `${nextMonth.getFullYear()}-${pad2(nextMonth.getMonth() + 1)}-01`;
    const allowedRooms = new Set(
      (roomTypeFilter === 'all'
        ? rooms
        : rooms.filter((r) => r.type === roomTypeFilter)
      ).map((r) => r.id)
    );
    return bookings.filter(
      (b) =>
        b.status !== 'cancelled' &&
        allowedRooms.has(b.roomId) &&
        b.checkIn < monthEnd &&
        b.checkOut > monthStart
    );
  }, [inspectedMonth, selectedYear, roomTypeFilter, rooms, bookings]);

  const kpis = useMemo(() => {
    const count = filteredMonthlyData.length || 1;
    const totalNightsSold = filteredMonthlyData.reduce((acc, m) => acc + m.nightsSold, 0);
    const totalAvailableNights = filteredMonthlyData.reduce(
      (acc, m) => acc + m.totalAvailableNights,
      0
    );
    const avgOccupancy =
      totalAvailableNights > 0 ? (totalNightsSold / totalAvailableNights) * 100 : 0;

    const avgPrevOccupancy =
      filteredMonthlyData.reduce((acc, m) => acc + m.prevYearOccupancyRate, 0) / count;
    const occupancyDiff = avgOccupancy - avgPrevOccupancy;

    const totalEstimatedRevenue = filteredMonthlyData.reduce(
      (acc, m) => acc + m.estimatedRevenue,
      0
    );
    const totalConfirmedRevenue = filteredMonthlyData.reduce(
      (acc, m) => acc + m.confirmedRevenue,
      0
    );
    const totalNetRevenue = filteredMonthlyData.reduce(
      (acc, m) => acc + m.netRevenue,
      0
    );
    const weightedAdr =
      totalNightsSold > 0 ? Math.round(totalEstimatedRevenue / totalNightsSold) : 0;
    const avgRevpar =
      totalAvailableNights > 0 ? Math.round(totalEstimatedRevenue / totalAvailableNights) : 0;

    const peakMonth = filteredMonthlyData.reduce(
      (best, cur) => (cur.estimatedRevenue > best.estimatedRevenue ? cur : best),
      filteredMonthlyData[0]
    );

    return {
      avgOccupancy,
      occupancyDiff,
      totalEstimatedRevenue,
      totalConfirmedRevenue,
      totalNetRevenue,
      pendingEstimatedRevenue: Math.max(0, totalEstimatedRevenue - totalConfirmedRevenue),
      weightedAdr,
      avgRevpar,
      totalNightsSold,
      peakMonth,
    };
  }, [filteredMonthlyData]);

  const roomPerformanceData = useMemo(() => {
    const activeBookings = bookings.filter((b) => b.status !== 'cancelled');
    return rooms
      .map((room) => {
        const roomBookings = activeBookings.filter((b) => b.roomId === room.id);
        const nights = roomBookings.reduce(
          (sum, b) => sum + calculateBookingNights(b.checkIn, b.checkOut),
          0
        );
        const revenue = roomBookings.reduce((sum, b) => sum + b.totalPrice, 0);
        const realizedAdr = nights > 0 ? Math.round(revenue / nights) : room.price;
        return {
          id: room.id,
          shortLabel: `${room.id}`,
          name: room.name,
          typeLabel: ROOM_TYPE_LABELS[room.type],
          basePrice: room.price,
          bookingsCount: roomBookings.length,
          nights,
          revenue,
          realizedAdr,
          statusLabel: ROOM_STATUS_LABELS[room.status],
        };
      })
      .sort((a, b) => b.revenue - a.revenue);
  }, [rooms, bookings]);

  const channelAnalyticsData = useMemo(() => {
    return CHANNEL_REVENUE_SHARES.map((ch) => {
      const gross = Math.round(kpis.totalEstimatedRevenue * (ch.sharePct / 100));
      const fees = Math.round(gross * ch.commissionRate);
      return {
        channel: ch.channel,
        sharePct: ch.sharePct,
        commissionPct: Math.round(ch.commissionRate * 100),
        gross,
        fees,
        net: gross - fees,
        color: ch.color,
      };
    });
  }, [kpis.totalEstimatedRevenue]);

  const sentimentRadarData = useMemo(() => {
    const baseTopics = ['Pulizia', 'Colazione', 'Accoglienza', 'Comfort', 'Wi-Fi', 'Silenzio'];
    return baseTopics.map((topic) => {
      let totalWeight = 0;
      let count = 0;
      reviews.forEach((rev) => {
        rev.topics.forEach((t) => {
          if (t.topic.toLowerCase() === topic.toLowerCase()) {
            count += 1;
            totalWeight +=
              t.sentiment === 'positive' ? 95 : t.sentiment === 'neutral' ? 68 : 32;
          }
        });
      });
      const score = count > 0 ? Math.round(totalWeight / count) : 82;
      return { topic, score, mentions: count };
    });
  }, [reviews]);

  const operationalSummary = useMemo(() => {
    const avgSentiment =
      reviews.length > 0
        ? Math.round(reviews.reduce((s, r) => s + r.score, 0) / reviews.length)
        : null;
    const openTickets = maintenanceTickets.filter((t) => t.status !== 'resolved');
    const maintenanceCostTotal = maintenanceTickets.reduce(
      (sum, t) => sum + t.estimatedCost,
      0
    );
    const pendingTasks = automatedTasks.filter((t) => t.status === 'pending').length;
    return {
      avgSentiment,
      openMaintenanceCount: openTickets.length,
      maintenanceCostTotal,
      pendingTasks,
    };
  }, [reviews, maintenanceTickets, automatedTasks]);

  const roomStatusSummary = useMemo(() => {
    const occupied = rooms.filter((r) => r.status === 'occupied').length;
    const available = rooms.filter((r) => r.status === 'available').length;
    const cleaning = rooms.filter((r) => r.status === 'cleaning').length;
    const maintenance = rooms.filter((r) => r.status === 'maintenance').length;
    return [
      { name: 'Occupate', value: occupied, color: '#4f46e5' },
      { name: 'Libere', value: available, color: '#059669' },
      { name: 'In pulizia', value: cleaning, color: '#d97706' },
      ...(maintenance > 0
        ? [{ name: 'Manutenzione', value: maintenance, color: '#e11d48' }]
        : []),
    ];
  }, [rooms]);

  const availableRoomsCount = useMemo(
    () => rooms.filter((r) => r.status === 'available').length,
    [rooms]
  );

  const handleExportCsv = () => {
    const headers = [
      'Anno',
      'Mese',
      'Notti Vendute',
      'Notti Disponibili',
      'Occupazione (%)',
      'Anno Precedente (%)',
      'ADR (EUR)',
      'RevPAR (EUR)',
      'Fatturato Confermato (EUR)',
      'Fatturato Stimato (EUR)',
      'Netto Stimato OTA (EUR)',
    ];
    const rows = filteredMonthlyData.map((row) => [
      selectedYear,
      row.fullMonth,
      row.nightsSold,
      row.totalAvailableNights,
      row.occupancyRate,
      row.prevYearOccupancyRate,
      row.adr,
      row.revpar,
      row.confirmedRevenue,
      row.estimatedRevenue,
      row.netRevenue,
    ]);

    const csvContent = '\uFEFF' + [headers, ...rows].map((r) => r.join(';')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `report-analitico-${selectedYear}-${periodFilter}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify?.(`Report ${selectedYear} esportato in CSV`);
  };

  const handleExportPdf = () => {
    exportExecutiveDashboardPdf({
      year: selectedYear,
      periodLabel: PERIOD_LABELS[periodFilter],
      avgOccupancy: kpis.avgOccupancy,
      occupancyDelta: kpis.occupancyDiff,
      totalEstimatedRevenue: kpis.totalEstimatedRevenue,
      totalConfirmedRevenue: kpis.totalConfirmedRevenue,
      avgRevpar: kpis.avgRevpar,
      weightedAdr: kpis.weightedAdr,
      totalNightsSold: kpis.totalNightsSold,
      avgSentimentScore: operationalSummary.avgSentiment,
      openMaintenanceCount: operationalSummary.openMaintenanceCount,
      maintenanceCostTotal: operationalSummary.maintenanceCostTotal,
      monthlyRows: filteredMonthlyData,
      roomPerformance: roomPerformanceData,
      channelRows: channelAnalyticsData,
    });
    onNotify?.(`Report analitico ${selectedYear} esportato in PDF`);
  };

  const todayFormatted = new Date().toLocaleDateString('it-IT', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div className="space-y-8 animate-view-enter">
      {/* Header & Controls */}
      <header className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500 capitalize mb-1">
            {todayFormatted}
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Dashboard Analitico Avanzato
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Occupazione, RevPAR, redditività per camera e canali, qualità ospiti ed esportazione report
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="Seleziona anno"
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200/80"
          >
            {(['2026', '2025'] as const).map((year) => (
              <button
                key={year}
                type="button"
                onClick={() => setSelectedYear(year)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  selectedYear === year
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {year}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label="Filtra periodo"
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200/80"
          >
            {[
              { id: 'all' as const, label: '12 Mesi' },
              { id: 'h1' as const, label: 'Gen–Giu' },
              { id: 'h2' as const, label: 'Lug–Dic' },
              { id: 'peak' as const, label: 'Alta Stagione' },
            ].map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setPeriodFilter(option.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  periodFilter === option.id
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <DownloadIcon className="w-3.5 h-3.5" />
            Esporta CSV
          </button>

          <button
            type="button"
            onClick={() => setPdfBuilderOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <SlidersIcon className="w-3.5 h-3.5" />
            PDF Personalizzato
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
          >
            <FileTextIcon className="w-3.5 h-3.5" />
            Esporta Report PDF
          </button>
        </div>
      </header>

      {/* Executive KPI Strip */}
      <section aria-label="Indicatori principali" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        <StatCard
          label="Occupazione Media"
          value={formatPercent(kpis.avgOccupancy)}
          detail={`${kpis.occupancyDiff >= 0 ? '+' : ''}${kpis.occupancyDiff
            .toFixed(1)
            .replace('.', ',')} pt vs anno prec. · ${kpis.totalNightsSold} notti`}
          tone={kpis.occupancyDiff >= 0 ? 'positive' : 'negative'}
        />
        <StatCard
          label="Fatturato Stimato"
          value={formatCurrency(kpis.totalEstimatedRevenue)}
          detail={`Netto stimato ${formatCurrency(kpis.totalNetRevenue)} · Confermato ${formatCurrency(kpis.totalConfirmedRevenue)}`}
          tone="neutral"
        />
        <StatCard
          label="RevPAR / Tariffa ADR"
          value={formatCurrency(kpis.avgRevpar)}
          detail={`ADR ${formatCurrency(kpis.weightedAdr)} · Picco ${kpis.peakMonth?.fullMonth ?? '-'}`}
          tone="neutral"
        />
        <StatCard
          label="Qualità & Operatività"
          value={
            operationalSummary.avgSentiment !== null
              ? `${operationalSummary.avgSentiment} / 100`
              : `${availableRoomsCount} / ${rooms.length} libere`
          }
          detail={`${availableRoomsCount}/${rooms.length} camere libere · ${operationalSummary.openMaintenanceCount} manut. · ${operationalSummary.pendingTasks} task`}
          tone="neutral"
        />
      </section>

      {/* Actionable Hospitality Quick-Jump Strip */}
      {onNavigateTab && (
        <section
          aria-label="Accesso rapido operativo"
          className="surface-card rounded-xl px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <button
              type="button"
              onClick={() => onNavigateTab('bookings')}
              className="group inline-flex items-center gap-2 text-slate-600 hover:text-indigo-700 font-medium transition-colors"
            >
              <span>Calendario &amp; Soggiorni</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 group-hover:text-indigo-700">
                {activeBookingsCount}
              </span>
            </button>
            <span className="text-slate-200 hidden sm:inline" aria-hidden="true">|</span>
            <button
              type="button"
              onClick={() => onNavigateTab('rooms')}
              className="group inline-flex items-center gap-2 text-slate-600 hover:text-indigo-700 font-medium transition-colors"
            >
              <span>Camere pronte</span>
              <span className="font-mono tabular-nums font-semibold text-emerald-700">
                {availableRoomsCount}/{rooms.length}
              </span>
            </button>
            <span className="text-slate-200 hidden sm:inline" aria-hidden="true">|</span>
            <button
              type="button"
              onClick={() => onNavigateTab('maintenance')}
              className="group inline-flex items-center gap-2 text-slate-600 hover:text-indigo-700 font-medium transition-colors"
            >
              <span>Manutenzioni aperte</span>
              <span
                className={`font-mono tabular-nums font-semibold ${
                  operationalSummary.openMaintenanceCount > 0
                    ? 'text-amber-700'
                    : 'text-slate-900'
                }`}
              >
                {operationalSummary.openMaintenanceCount}
              </span>
            </button>
            <span className="text-slate-200 hidden sm:inline" aria-hidden="true">|</span>
            <button
              type="button"
              onClick={() => onNavigateTab('automation')}
              className="group inline-flex items-center gap-2 text-slate-600 hover:text-indigo-700 font-medium transition-colors"
            >
              <span>Task in coda</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 group-hover:text-indigo-700">
                {operationalSummary.pendingTasks}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigateTab('advanced-analytics')}
              className="font-semibold text-slate-700 hover:text-indigo-700 transition-colors whitespace-nowrap"
            >
              Analitica Avanzata →
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('occupancy-forecast')}
              className="font-semibold text-indigo-700 hover:text-indigo-800 transition-colors whitespace-nowrap"
            >
              Previsione AI →
            </button>
          </div>
        </section>
      )}

      {/* Real-time Recharts Control Bar */}
      <section
        aria-label="Filtri grafici in tempo reale"
        className="bg-white rounded-xl border border-slate-200 px-5 py-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="Scala temporale grafici"
            className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200/80"
          >
            <button
              type="button"
              onClick={() => setChartGranularity('monthly')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                chartGranularity === 'monthly'
                  ? 'bg-white text-slate-900 shadow-sm font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Andamento Mensile
            </button>
            <button
              type="button"
              onClick={() => setChartGranularity('daily-live')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                chartGranularity === 'daily-live'
                  ? 'bg-white text-slate-900 shadow-sm font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Giornaliero Live (Dic {selectedYear})
            </button>
          </div>

          {chartGranularity === 'monthly' && (
            <div
              role="group"
              aria-label="Origine dati mensili"
              className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200/80"
            >
              <button
                type="button"
                onClick={() => setDataMode('blended')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  dataMode === 'blended'
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Storico + Live
              </button>
              <button
                type="button"
                onClick={() => setDataMode('live-only')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  dataMode === 'live-only'
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Solo Prenotazioni Live
              </button>
            </div>
          )}

          <div
            role="group"
            aria-label="Filtra tipologia camera nei grafici"
            className="inline-flex flex-wrap items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg border border-slate-200/80"
          >
            {(
              [
                { id: 'all', label: 'Tutte le camere' },
                { id: 'single', label: 'Singola' },
                { id: 'double', label: 'Doppia' },
                { id: 'suite', label: 'Suite' },
                { id: 'family', label: 'Family' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRoomTypeFilter(opt.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  roomTypeFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="text-xs text-slate-500 font-mono tabular-nums flex items-center gap-2 shrink-0">
          <span>Sync {lastUpdatedTime}</span>
          <span aria-hidden="true">·</span>
          <span>{activeBookingsCount} prenotazioni attive</span>
        </div>
      </section>

      {/* Primary Synchronized Real-time Recharts */}
      <section aria-label="Grafici occupazione e fatturato" className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <article className="bg-white p-6 rounded-xl border border-slate-200 transition-all duration-200 hover:border-slate-300 hover:shadow-[0_10px_30px_-14px_rgba(15,23,42,0.1)] flex flex-col">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                {chartGranularity === 'monthly'
                  ? 'Tasso di Occupazione Camere Mensile'
                  : `Occupazione Giornaliera Live — Dicembre ${selectedYear}`}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {chartGranularity === 'monthly'
                  ? 'Aggiornato in tempo reale dalle prenotazioni · Clicca un mese per ispezionarlo'
                  : 'Percentuale giornaliera camere occupate calcolata dalle prenotazioni attive'}
              </p>
            </div>
            {chartGranularity === 'monthly' && (
              <button
                type="button"
                onClick={() => setShowPrevYearComparison((prev) => !prev)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  showPrevYearComparison
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {showPrevYearComparison ? 'Confronto anno prec. attivo' : 'Mostra anno prec.'}
              </button>
            )}
          </div>

          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              {chartGranularity === 'monthly' ? (
                <ComposedChart
                  syncId="dashboard-realtime-monthly"
                  data={filteredMonthlyData}
                  margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                  onClick={(state) => {
                    const activeLabel = state?.activeLabel;
                    if (typeof activeLabel === 'string') {
                      const found = filteredMonthlyData.find(
                        (m) => m.month === activeLabel
                      );
                      if (found) {
                        setSelectedMonthIndex((prev) =>
                          prev === found.monthIndex ? null : found.monthIndex
                        );
                      }
                    }
                  }}
                >
                  <defs>
                    <linearGradient id="occupancyGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.01} />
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
                    domain={[0, 100]}
                    ticks={[0, 25, 50, 75, 100]}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748b', fontSize: 12 }}
                    tickFormatter={(val: number) => `${val}%`}
                  />
                  <Tooltip content={<OccupancyTooltip />} />
                  <ReferenceLine
                    y={75}
                    stroke="#059669"
                    strokeDasharray="4 4"
                    strokeOpacity={0.65}
                    label={{
                      value: 'Obiettivo 75%',
                      position: 'insideTopRight',
                      fill: '#059669',
                      fontSize: 11,
                      fontWeight: 600,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="occupancyRate"
                    name="Occupazione"
                    stroke="#4f46e5"
                    strokeWidth={2.5}
                    fill="url(#occupancyGradient)"
                    animationDuration={450}
                    activeDot={{ r: 5, fill: '#4f46e5', stroke: '#ffffff', strokeWidth: 2 }}
                  />
                  {showPrevYearComparison && dataMode === 'blended' && (
                    <Line
                      type="monotone"
                      dataKey="prevYearOccupancyRate"
                      name="Anno precedente"
                      stroke="#94a3b8"
                      strokeWidth={1.75}
                      strokeDasharray="4 4"
                      dot={false}
                      animationDuration={450}
                      activeDot={{ r: 4, fill: '#64748b', stroke: '#ffffff', strokeWidth: 2 }}
                    />
                  )}
                </ComposedChart>
              ) : (
                <ComposedChart
                  syncId="dashboard-realtime-daily"
                  data={dailyLiveSeries}
                  margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="dailyOccGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis
                    dataKey="day"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748b', fontSize: 11 }}
                    interval={2}
                    dy={8}
                  />
                  <YAxis
                    domain={[0, 100]}
                    ticks={[0, 25, 50, 75, 100]}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748b', fontSize: 12 }}
                    tickFormatter={(val: number) => `${val}%`}
                  />
                  <Tooltip content={<DailyOccupancyTooltip />} />
                  <ReferenceLine
                    y={75}
                    stroke="#059669"
                    strokeDasharray="4 4"
                    strokeOpacity={0.65}
                  />
                  <Area
                    type="stepAfter"
                    dataKey="occupancyRate"
                    name="Occupazione giornaliera"
                    stroke="#4f46e5"
                    strokeWidth={2.25}
                    fill="url(#dailyOccGradient)"
                    animationDuration={400}
                    activeDot={{ r: 5, fill: '#4f46e5', stroke: '#ffffff', strokeWidth: 2 }}
                  />
                </ComposedChart>
              )}
            </ResponsiveContainer>
          </div>

          <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-5 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <span className="w-3 h-0.5 bg-indigo-600 inline-block" aria-hidden="true" />
              <span>
                {chartGranularity === 'monthly'
                  ? `Occupazione ${selectedYear} (live)`
                  : 'Occupazione giornaliera live'}
              </span>
            </div>
            {chartGranularity === 'monthly' && showPrevYearComparison && dataMode === 'blended' && (
              <div className="flex items-center gap-2">
                <span
                  className="w-3 h-0.5 border-t-2 border-dashed border-slate-400 inline-block"
                  aria-hidden="true"
                />
                <span>Anno precedente</span>
              </div>
            )}
            <div className="flex items-center gap-2">
              <span
                className="w-3 h-0.5 border-t-2 border-dashed border-emerald-600 inline-block"
                aria-hidden="true"
              />
              <span>Soglia target (75%)</span>
            </div>
          </div>
        </article>

        <article className="bg-white p-6 rounded-xl border border-slate-200 transition-all duration-200 hover:border-slate-300 hover:shadow-[0_10px_30px_-14px_rgba(15,23,42,0.1)] flex flex-col">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                {chartGranularity === 'monthly'
                  ? 'Fatturato Mensile e Tariffa ADR'
                  : `Fatturato Giornaliero Live — Dicembre ${selectedYear}`}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {chartGranularity === 'monthly'
                  ? 'Ricavi confermati, previsione residua e ADR sincronizzati con le prenotazioni'
                  : 'Incassi giornalieri confermati vs soggiorni in attesa di conferma'}
              </p>
            </div>
            {chartGranularity === 'monthly' && (
              <button
                type="button"
                onClick={() => setShowAdrLine((prev) => !prev)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  showAdrLine
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {showAdrLine ? 'Linea ADR attiva' : 'Mostra ADR'}
              </button>
            )}
          </div>

          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              {chartGranularity === 'monthly' ? (
                <ComposedChart
                  syncId="dashboard-realtime-monthly"
                  data={filteredMonthlyData}
                  margin={{ top: 10, right: showAdrLine ? 4 : 12, left: 0, bottom: 0 }}
                  onClick={(state) => {
                    const activeLabel = state?.activeLabel;
                    if (typeof activeLabel === 'string') {
                      const found = filteredMonthlyData.find(
                        (m) => m.month === activeLabel
                      );
                      if (found) {
                        setSelectedMonthIndex((prev) =>
                          prev === found.monthIndex ? null : found.monthIndex
                        );
                      }
                    }
                  }}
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
                    yAxisId="revenue"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748b', fontSize: 12 }}
                    tickFormatter={(val: number) =>
                      val >= 1000 ? `€${(val / 1000).toFixed(0)}k` : `€${val}`
                    }
                  />
                  {showAdrLine && (
                    <YAxis
                      yAxisId="adr"
                      orientation="right"
                      domain={[0, 'auto']}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#0f766e', fontSize: 11 }}
                      tickFormatter={(val: number) => `€${val}`}
                    />
                  )}
                  <Tooltip content={<RevenueTooltip />} />
                  <Bar
                    yAxisId="revenue"
                    dataKey="confirmedRevenue"
                    stackId="rev"
                    name="Confermato"
                    fill="#4f46e5"
                    radius={[0, 0, 0, 0]}
                    maxBarSize={36}
                    animationDuration={450}
                  />
                  <Bar
                    yAxisId="revenue"
                    dataKey="remainingEstimatedRevenue"
                    stackId="rev"
                    name="Stima residua"
                    fill="#f59e0b"
                    radius={[5, 5, 0, 0]}
                    maxBarSize={36}
                    animationDuration={450}
                  />
                  {showAdrLine && (
                    <Line
                      yAxisId="adr"
                      type="monotone"
                      dataKey="adr"
                      name="ADR (€)"
                      stroke="#0f766e"
                      strokeWidth={2}
                      dot={{ r: 2.5, fill: '#0f766e' }}
                      animationDuration={450}
                      activeDot={{ r: 5, fill: '#0f766e', stroke: '#ffffff', strokeWidth: 2 }}
                    />
                  )}
                </ComposedChart>
              ) : (
                <BarChart
                  syncId="dashboard-realtime-daily"
                  data={dailyLiveSeries}
                  margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis
                    dataKey="day"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748b', fontSize: 11 }}
                    interval={2}
                    dy={8}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748b', fontSize: 12 }}
                    tickFormatter={(val: number) => `€${val}`}
                  />
                  <Tooltip content={<DailyRevenueTooltip />} />
                  <Bar
                    dataKey="confirmedRevenue"
                    stackId="dailyRev"
                    name="Confermato"
                    fill="#4f46e5"
                    maxBarSize={18}
                    animationDuration={400}
                  />
                  <Bar
                    dataKey="pendingRevenue"
                    stackId="dailyRev"
                    name="In attesa"
                    fill="#f59e0b"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={18}
                    animationDuration={400}
                  />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>

          <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-5 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-sm bg-indigo-600 inline-block" aria-hidden="true" />
              <span>Fatturato confermato</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block" aria-hidden="true" />
              <span>
                {chartGranularity === 'monthly'
                  ? 'Stima residua / in attesa'
                  : 'In attesa di conferma'}
              </span>
            </div>
            {chartGranularity === 'monthly' && showAdrLine && (
              <div className="flex items-center gap-2">
                <span className="w-3 h-0.5 bg-teal-700 inline-block" aria-hidden="true" />
                <span>Tariffa media (ADR)</span>
              </div>
            )}
          </div>
        </article>
      </section>

      {/* Interactive Clicked-Month Drilldown Bar */}
      {chartGranularity === 'monthly' && inspectedMonth && (
        <section
          aria-label="Dettaglio mese selezionato"
          className="bg-white rounded-xl border border-indigo-200 p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 animate-modal-in"
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-semibold text-indigo-700">
                Focus Mese · {inspectedMonth.fullMonth} {selectedYear}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {inspectedMonth.nightsSold}/{inspectedMonth.totalAvailableNights} notti
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {inspectedMonthBookings.length} prenotazioni attive collegate
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
              <span className="text-slate-700">
                Occupazione:{' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {inspectedMonth.occupancyRate}%
                </strong>
              </span>
              <span className="text-slate-700">
                Fatturato:{' '}
                <strong className="font-mono tabular-nums text-indigo-700">
                  {formatCurrency(inspectedMonth.estimatedRevenue)}
                </strong>
              </span>
              <span className="text-slate-700">
                ADR:{' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {formatCurrency(inspectedMonth.adr)}
                </strong>
              </span>
              <span className="text-slate-700">
                RevPAR:{' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {formatCurrency(inspectedMonth.revpar)}
                </strong>
              </span>
              {inspectedMonth.liveDeltaRevenue !== 0 && (
                <span
                  className={`font-mono tabular-nums text-xs font-semibold ${
                    inspectedMonth.liveDeltaRevenue > 0
                      ? 'text-emerald-700'
                      : 'text-rose-700'
                  }`}
                >
                  Delta live:{' '}
                  {inspectedMonth.liveDeltaRevenue > 0 ? '+' : ''}
                  {formatCurrency(inspectedMonth.liveDeltaRevenue)}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSelectedMonthIndex(null)}
            className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors self-start lg:self-center whitespace-nowrap"
          >
            Chiudi focus
          </button>
        </section>
      )}

      {/* Advanced Analytics: Room Revenue & Channel Profitability */}
      <section aria-label="Analisi camere e canali" className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <article className="bg-white p-6 rounded-xl border border-slate-200 transition-all duration-200 hover:border-slate-300 flex flex-col">
          <div className="flex items-start justify-between gap-3 mb-5">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Performance Ricavi per Camera
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Valore delle prenotazioni attive suddiviso per unità abitativa
              </p>
            </div>
            <span className="font-mono tabular-nums text-xs font-semibold text-indigo-700">
              {formatCurrency(roomPerformanceData.reduce((s, r) => s + r.revenue, 0))}
            </span>
          </div>

          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={roomPerformanceData}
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
                <Tooltip cursor={{ fill: '#f8fafc' }} content={<RoomTooltip />} />
                <Bar
                  dataKey="revenue"
                  name="Ricavi"
                  fill="#4f46e5"
                  radius={[0, 6, 6, 0]}
                  barSize={24}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="bg-white p-6 rounded-xl border border-slate-200 transition-all duration-200 hover:border-slate-300 flex flex-col">
          <div className="flex items-start justify-between gap-3 mb-5">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Marginalità Canali di Acquisizione
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Confronto tra ricavi lordi e ricavi netti al netto delle commissioni OTA
              </p>
            </div>
            <span className="font-mono tabular-nums text-xs font-semibold text-emerald-700">
              38% Diretto
            </span>
          </div>

          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={channelAnalyticsData}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis
                  dataKey="channel"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  tickFormatter={(v: number) =>
                    v >= 1000 ? `€${(v / 1000).toFixed(0)}k` : `€${v}`
                  }
                />
                <Tooltip cursor={{ fill: '#f8fafc' }} content={<ChannelTooltip />} />
                <Bar
                  dataKey="net"
                  stackId="ch"
                  name="Netto"
                  fill="#059669"
                  maxBarSize={40}
                />
                <Bar
                  dataKey="fees"
                  stackId="ch"
                  name="Commissioni OTA"
                  fill="#f59e0b"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={40}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>
      </section>

      {/* Secondary Operational & Quality Charts */}
      <section aria-label="Analisi operativa e qualità" className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <article className="bg-white p-6 rounded-xl border border-slate-200 transition-all duration-200 hover:border-slate-300 flex flex-col">
          <div className="mb-4">
            <h3 className="font-display text-base font-bold text-slate-900">
              Prenotazioni Settimanali
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Ingressi per giorno della settimana corrente
            </p>
          </div>
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={liveWeeklyBookingsData}
                margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis
                  dataKey="name"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 12 }}
                  dy={6}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 12 }}
                />
                <Tooltip cursor={{ fill: '#f8fafc' }} content={<WeeklyTooltip />} />
                <Bar
                  dataKey="bookings"
                  fill="#4f46e5"
                  radius={[6, 6, 0, 0]}
                  barSize={28}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="bg-white p-6 rounded-xl border border-slate-200 transition-all duration-200 hover:border-slate-300 flex flex-col justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">Stato Camere Oggi</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {rooms.length} camere totali in struttura
            </p>
          </div>

          <div className="h-[170px] w-full flex items-center justify-center my-2">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={roomStatusSummary}
                  cx="50%"
                  cy="50%"
                  innerRadius={48}
                  outerRadius={70}
                  paddingAngle={4}
                  dataKey="value"
                >
                  {roomStatusSummary.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="space-y-2 pt-3 border-t border-slate-100">
            {roomStatusSummary.map((item) => (
              <div
                key={item.name}
                className="flex justify-between items-center text-xs"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-sm inline-block shrink-0"
                    style={{ backgroundColor: item.color }}
                    aria-hidden="true"
                  />
                  <span className="text-slate-600">{item.name}</span>
                </div>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {item.value}
                </span>
              </div>
            ))}
          </div>
        </article>

        <article className="bg-white p-6 rounded-xl border border-slate-200 transition-all duration-200 hover:border-slate-300 flex flex-col justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Indice Qualità Ospiti
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Valutazione per area estratta dalle recensioni
            </p>
          </div>

          <div className="h-[225px] w-full mt-2">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart cx="50%" cy="50%" outerRadius="70%" data={sentimentRadarData}>
                <PolarGrid stroke="#e2e8f0" />
                <PolarAngleAxis
                  dataKey="topic"
                  tick={{ fill: '#475569', fontSize: 11 }}
                />
                <PolarRadiusAxis
                  angle={30}
                  domain={[0, 100]}
                  tick={false}
                  axisLine={false}
                />
                <Radar
                  name="Qualità"
                  dataKey="score"
                  stroke="#4f46e5"
                  fill="#4f46e5"
                  fillOpacity={0.22}
                />
                <Tooltip
                  formatter={(value) => [`${value}/100`, 'Indice']}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </article>
      </section>

      {/* Interactive Detailed Performance Table */}
      <section aria-label="Dettaglio analitico" className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              {detailTableView === 'monthly'
                ? `Riepilogo Mensile ${selectedYear}`
                : detailTableView === 'rooms'
                  ? 'Riepilogo Performance per Camera'
                  : 'Dettaglio Canali di Vendita'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {detailTableView === 'monthly'
                ? 'Notti vendute, occupazione, ADR, RevPAR, ricavi confermati e stimati'
                : detailTableView === 'rooms'
                  ? 'Prenotazioni attive, notti, tariffa reale media e stato operativo'
                  : 'Incidenza commissioni OTA e ricavo netto stimato sul periodo'}
            </p>
          </div>

          <div
            role="group"
            aria-label="Seleziona tabella dettagli"
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200/80"
          >
            {[
              { id: 'monthly' as const, label: 'Mesi' },
              { id: 'rooms' as const, label: 'Camere' },
              { id: 'channels' as const, label: 'Canali' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDetailTableView(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  detailTableView === tab.id
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          {detailTableView === 'monthly' && (
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr className="text-xs font-semibold text-slate-600">
                  <th className="px-6 py-3">Mese</th>
                  <th className="px-6 py-3 text-right">Notti Vendute</th>
                  <th className="px-6 py-3 text-right">Occupazione</th>
                  <th className="px-6 py-3 text-right">Var. YoY</th>
                  <th className="px-6 py-3 text-right">ADR</th>
                  <th className="px-6 py-3 text-right">RevPAR</th>
                  <th className="px-6 py-3 text-right">Confermato</th>
                  <th className="px-6 py-3 text-right">Fatturato Stimato</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredMonthlyData.map((row) => {
                  const yoy = row.occupancyRate - row.prevYearOccupancyRate;
                  return (
                    <tr key={row.month} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-6 py-3 font-medium text-slate-900">
                        {row.fullMonth}
                      </td>
                      <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-600">
                        {row.nightsSold} / {row.totalAvailableNights}
                      </td>
                      <td className="px-6 py-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {row.occupancyRate}%
                      </td>
                      <td
                        className={`px-6 py-3 text-right font-mono tabular-nums font-medium ${
                          yoy >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {yoy >= 0 ? `+${yoy}` : yoy} pt
                      </td>
                      <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-700">
                        {formatCurrency(row.adr)}
                      </td>
                      <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-700">
                        {formatCurrency(row.revpar)}
                      </td>
                      <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-700">
                        {formatCurrency(row.confirmedRevenue)}
                      </td>
                      <td className="px-6 py-3 text-right font-mono tabular-nums font-semibold text-indigo-700">
                        {formatCurrency(row.estimatedRevenue)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {detailTableView === 'rooms' && (
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr className="text-xs font-semibold text-slate-600">
                  <th className="px-6 py-3">Camera</th>
                  <th className="px-6 py-3">Tipologia</th>
                  <th className="px-6 py-3 text-right">Tariffa Base</th>
                  <th className="px-6 py-3 text-right">Prenotazioni</th>
                  <th className="px-6 py-3 text-right">Notti</th>
                  <th className="px-6 py-3 text-right">ADR Medio</th>
                  <th className="px-6 py-3 text-right">Ricavi Attivi</th>
                  <th className="px-6 py-3">Stato</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {roomPerformanceData.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-6 py-3 font-medium text-slate-900">
                      <span className="font-mono text-slate-500 mr-2">{r.id}</span>
                      {r.name}
                    </td>
                    <td className="px-6 py-3 text-slate-600">{r.typeLabel}</td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-700">
                      {formatCurrency(r.basePrice)}
                    </td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-700">
                      {r.bookingsCount}
                    </td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-700">
                      {r.nights}
                    </td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-700">
                      {formatCurrency(r.realizedAdr)}
                    </td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums font-semibold text-indigo-700">
                      {formatCurrency(r.revenue)}
                    </td>
                    <td className="px-6 py-3 text-xs font-medium text-slate-700">
                      {r.statusLabel}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {detailTableView === 'channels' && (
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr className="text-xs font-semibold text-slate-600">
                  <th className="px-6 py-3">Canale di Vendita</th>
                  <th className="px-6 py-3 text-right">Quota</th>
                  <th className="px-6 py-3 text-right">Aliquota OTA</th>
                  <th className="px-6 py-3 text-right">Fatturato Lordo</th>
                  <th className="px-6 py-3 text-right">Commissioni</th>
                  <th className="px-6 py-3 text-right">Netto Stimato</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {channelAnalyticsData.map((ch) => (
                  <tr key={ch.channel} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-6 py-3 font-medium text-slate-900">{ch.channel}</td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-700">
                      {ch.sharePct}%
                    </td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-600">
                      {ch.commissionPct}%
                    </td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatCurrency(ch.gross)}
                    </td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums text-amber-700">
                      -{formatCurrency(ch.fees)}
                    </td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      {formatCurrency(ch.net)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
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

interface StatCardProps {
  label: string;
  value: string;
  detail: string;
  tone: 'positive' | 'negative' | 'neutral';
}

const StatCard: React.FC<StatCardProps> = ({ label, value, detail, tone }) => {
  const detailColor =
    tone === 'positive'
      ? 'text-emerald-700'
      : tone === 'negative'
        ? 'text-rose-700'
        : 'text-slate-500';

  return (
    <div className="surface-card surface-card-interactive p-5 rounded-xl">
      <div className="text-xs font-medium text-slate-500 mb-2">{label}</div>
      <div className="text-2xl sm:text-[26px] font-bold text-slate-900 font-mono tabular-nums tracking-tight leading-none mb-2">
        {value}
      </div>
      <div className={`text-xs font-medium leading-relaxed ${detailColor}`}>{detail}</div>
    </div>
  );
};

export default Dashboard;
