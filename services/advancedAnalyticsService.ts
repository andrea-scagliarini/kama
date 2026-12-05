import { MONTHLY_METRICS_BY_YEAR } from '../constants';
import { Booking, Guest, GuestReview, MaintenanceTicket, Room } from '../types';
import { calculateBookingNights } from './calendarExportService';

export type AnalyticsPeriodFilter = 'full' | 'q1' | 'q2' | 'q3' | 'q4' | 'h1' | 'h2';

export interface MonthlyAdvancedPoint {
  month: string;
  fullMonth: string;
  monthIndex: number;
  occupancyRate: number;
  prevYearOccupancyRate: number;
  occupancyDeltaPts: number;
  adr: number;
  revpar: number;
  prevYearRevpar: number;
  grossRevenue: number;
  prevYearGrossRevenue: number;
  otaFees: number;
  netRevenue: number;
  nightsSold: number;
  totalAvailableNights: number;
  seasonTag: 'Bassa' | 'Media' | 'Alta' | 'Picco';
}

export interface RoomProfitabilityRow {
  roomId: string;
  roomName: string;
  type: Room['type'];
  typeLabel: string;
  basePrice: number;
  bookingsCount: number;
  nightsSold: number;
  grossRevenue: number;
  maintenanceCost: number;
  estimatedOtaFees: number;
  netContribution: number;
  realizedAdr: number;
  revenueSharePct: number;
  avgSentiment: number | null;
  status: Room['status'];
}

export interface StayLengthBucket {
  label: string;
  bookingsCount: number;
  revenueEur: number;
  sharePct: number;
}

export interface ChannelMixItem {
  source: string;
  reviewsCount: number;
  avgRating: number;
  avgSentiment: number;
}

export interface AdvancedAnalyticsSummary {
  year: string;
  periodLabel: string;
  avgOccupancyPct: number;
  prevAvgOccupancyPct: number;
  occupancyYoyDeltaPts: number;
  weightedAdr: number;
  avgRevpar: number;
  prevAvgRevpar: number;
  revparYoyDeltaPct: number;
  totalGrossRevenue: number;
  totalOtaFees: number;
  totalMaintenanceCost: number;
  totalNetYield: number;
  trevpar: number;
  totalNightsSold: number;
  totalAvailableNights: number;
  alosNights: number;
  repeatGuestRatePct: number;
  avgSentimentScore: number | null;
  monthlySeries: MonthlyAdvancedPoint[];
  roomProfitability: RoomProfitabilityRow[];
  stayLengthBuckets: StayLengthBucket[];
  channelMix: ChannelMixItem[];
}

const ROOM_TYPE_LABELS: Record<Room['type'], string> = {
  single: 'Singola',
  double: 'Doppia',
  suite: 'Suite',
  family: 'Family',
};

const PERIOD_RANGES: Record<AnalyticsPeriodFilter, { label: string; months: number[] }> = {
  full: { label: 'Anno intero (Gen–Dic)', months: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
  h1: { label: '1° Semestre (Gen–Giu)', months: [0, 1, 2, 3, 4, 5] },
  h2: { label: '2° Semestre (Lug–Dic)', months: [6, 7, 8, 9, 10, 11] },
  q1: { label: 'Q1 (Gen–Mar)', months: [0, 1, 2] },
  q2: { label: 'Q2 (Apr–Giu)', months: [3, 4, 5] },
  q3: { label: 'Q3 (Lug–Set)', months: [6, 7, 8] },
  q4: { label: 'Q4 (Ott–Dic)', months: [9, 10, 11] },
};

const getSeasonTag = (occ: number): 'Bassa' | 'Media' | 'Alta' | 'Picco' => {
  if (occ >= 85) return 'Picco';
  if (occ >= 65) return 'Alta';
  if (occ >= 45) return 'Media';
  return 'Bassa';
};

export const computeAdvancedAnalytics = (params: {
  year: '2025' | '2026';
  period: AnalyticsPeriodFilter;
  roomTypeFilter: 'all' | Room['type'];
  otaCommissionPct: number;
  directSharePct: number;
  rooms: Room[];
  bookings: Booking[];
  guests: Guest[];
  reviews: GuestReview[];
  maintenanceTickets: MaintenanceTicket[];
}): AdvancedAnalyticsSummary => {
  const {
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
  } = params;

  const filteredRooms =
    roomTypeFilter === 'all'
      ? rooms
      : rooms.filter((r) => r.type === roomTypeFilter);
  const filteredRoomIds = new Set(filteredRooms.map((r) => r.id));
  const roomScale =
    rooms.length > 0 ? filteredRooms.length / rooms.length : 1;

  // Weight revenue slightly by selected room types' avg price vs total avg price
  const allAvgPrice =
    rooms.length > 0
      ? rooms.reduce((s, r) => s + r.price, 0) / rooms.length
      : 100;
  const selAvgPrice =
    filteredRooms.length > 0
      ? filteredRooms.reduce((s, r) => s + r.price, 0) / filteredRooms.length
      : allAvgPrice;
  const priceRatio = allAvgPrice > 0 ? selAvgPrice / allAvgPrice : 1;

  const yearRows = MONTHLY_METRICS_BY_YEAR[year] ?? MONTHLY_METRICS_BY_YEAR['2026'];
  const prevYearRows = MONTHLY_METRICS_BY_YEAR['2025'] ?? yearRows;
  const periodMeta = PERIOD_RANGES[period];
  const otaShare = Math.max(0, Math.min(1, (100 - directSharePct) / 100));
  const effectiveOtaRate = (otaCommissionPct / 100) * otaShare;

  const activeBookings = bookings.filter(
    (b) => b.status !== 'cancelled' && filteredRoomIds.has(b.roomId)
  );

  // Compute live December boost if year is 2026
  const liveDecRevenue = activeBookings
    .filter((b) => b.checkIn.startsWith(`${year}-12`) || b.checkOut.startsWith(`${year}-12`))
    .reduce((sum, b) => sum + b.totalPrice, 0);

  const monthlySeries: MonthlyAdvancedPoint[] = periodMeta.months.map((mIdx) => {
    const base = yearRows[mIdx] ?? yearRows[0];
    const prev = prevYearRows[mIdx] ?? base;

    const scaledAvail = Math.max(1, Math.round(base.totalAvailableNights * roomScale));
    const scaledNights = Math.round(base.nightsSold * roomScale);
    const scaledAdr = Math.round(base.adr * priceRatio);
    const rawGross = Math.round(
      (base.confirmedRevenue + base.estimatedRevenue) * roomScale * priceRatio
    );
    const grossRevenue =
      mIdx === 11 && year === '2026' && liveDecRevenue > 0
        ? Math.max(rawGross, liveDecRevenue)
        : rawGross;

    const prevRawGross = Math.round(
      (prev.confirmedRevenue + prev.estimatedRevenue) * roomScale * priceRatio
    );
    const prevAvail = Math.max(1, Math.round(prev.totalAvailableNights * roomScale));
    const revpar = Math.round(grossRevenue / scaledAvail);
    const prevYearRevpar = Math.round(prevRawGross / prevAvail);
    const otaFees = Math.round(grossRevenue * effectiveOtaRate);
    const netRevenue = Math.max(0, grossRevenue - otaFees);

    return {
      month: base.month,
      fullMonth: base.fullMonth,
      monthIndex: base.monthIndex,
      occupancyRate: base.occupancyRate,
      prevYearOccupancyRate: base.prevYearOccupancyRate,
      occupancyDeltaPts: base.occupancyRate - base.prevYearOccupancyRate,
      adr: scaledAdr,
      revpar,
      prevYearRevpar,
      grossRevenue,
      prevYearGrossRevenue: prevRawGross,
      otaFees,
      netRevenue,
      nightsSold: scaledNights,
      totalAvailableNights: scaledAvail,
      seasonTag: getSeasonTag(base.occupancyRate),
    };
  });

  const totalGrossRevenue = monthlySeries.reduce((s, m) => s + m.grossRevenue, 0);
  const totalOtaFees = monthlySeries.reduce((s, m) => s + m.otaFees, 0);
  const totalNightsSold = monthlySeries.reduce((s, m) => s + m.nightsSold, 0);
  const totalAvailableNights = monthlySeries.reduce(
    (s, m) => s + m.totalAvailableNights,
    0
  );

  const relevantMaintTickets = maintenanceTickets.filter(
    (t) => t.roomId === 'common' || filteredRoomIds.has(t.roomId)
  );
  const totalMaintenanceCost = relevantMaintTickets.reduce(
    (s, t) => s + t.estimatedCost,
    0
  );
  const totalNetYield = Math.max(
    0,
    totalGrossRevenue - totalOtaFees - totalMaintenanceCost
  );

  const avgOccupancyPct =
    monthlySeries.length > 0
      ? Math.round(
          monthlySeries.reduce((s, m) => s + m.occupancyRate, 0) /
            monthlySeries.length
        )
      : 0;
  const prevAvgOccupancyPct =
    monthlySeries.length > 0
      ? Math.round(
          monthlySeries.reduce((s, m) => s + m.prevYearOccupancyRate, 0) /
            monthlySeries.length
        )
      : 0;

  const weightedAdr =
    totalNightsSold > 0 ? Math.round(totalGrossRevenue / totalNightsSold) : 0;
  const avgRevpar =
    totalAvailableNights > 0
      ? Math.round(totalGrossRevenue / totalAvailableNights)
      : 0;
  const prevTotalGross = monthlySeries.reduce(
    (s, m) => s + m.prevYearGrossRevenue,
    0
  );
  const prevAvgRevpar =
    totalAvailableNights > 0
      ? Math.round(prevTotalGross / totalAvailableNights)
      : 0;
  const revparYoyDeltaPct =
    prevAvgRevpar > 0
      ? Math.round(((avgRevpar - prevAvgRevpar) / prevAvgRevpar) * 100)
      : 0;
  const trevpar =
    totalAvailableNights > 0
      ? Math.round(totalNetYield / totalAvailableNights)
      : 0;

  // ALOS (Average Length of Stay) from active bookings
  const totalLiveNights = activeBookings.reduce(
    (sum, b) => sum + calculateBookingNights(b.checkIn, b.checkOut),
    0
  );
  const alosNights =
    activeBookings.length > 0
      ? Number((totalLiveNights / activeBookings.length).toFixed(1))
      : 2.5;

  // Repeat guest rate
  const repeatGuestsCount = guests.filter((g) => {
    const liveCount = bookings.filter(
      (b) => b.guestId === g.id && b.status !== 'cancelled'
    ).length;
    return (g.totalStays ?? 0) > 1 || liveCount > 1;
  }).length;
  const repeatGuestRatePct =
    guests.length > 0 ? Math.round((repeatGuestsCount / guests.length) * 100) : 0;

  // Sentiment filtered by rooms
  const relevantReviews = reviews.filter((r) => filteredRoomIds.has(r.roomId));
  const avgSentimentScore =
    relevantReviews.length > 0
      ? Math.round(
          relevantReviews.reduce((s, r) => s + r.score, 0) / relevantReviews.length
        )
      : null;

  // Room Profitability Breakdown
  const totalRoomLiveRev = activeBookings.reduce((s, b) => s + b.totalPrice, 0);
  const roomProfitability: RoomProfitabilityRow[] = filteredRooms
    .map((room) => {
      const rBookings = activeBookings.filter((b) => b.roomId === room.id);
      const nightsSold = rBookings.reduce(
        (s, b) => s + calculateBookingNights(b.checkIn, b.checkOut),
        0
      );
      const grossRevenue = rBookings.reduce((s, b) => s + b.totalPrice, 0);
      const maintenanceCost = maintenanceTickets
        .filter((t) => t.roomId === room.id)
        .reduce((s, t) => s + t.estimatedCost, 0);
      const estimatedOtaFees = Math.round(grossRevenue * effectiveOtaRate);
      const netContribution = Math.max(
        0,
        grossRevenue - estimatedOtaFees - maintenanceCost
      );
      const realizedAdr =
        nightsSold > 0 ? Math.round(grossRevenue / nightsSold) : room.price;
      const revenueSharePct =
        totalRoomLiveRev > 0
          ? Math.round((grossRevenue / totalRoomLiveRev) * 100)
          : 0;
      const roomReviews = reviews.filter((r) => r.roomId === room.id);
      const avgSentiment =
        roomReviews.length > 0
          ? Math.round(
              roomReviews.reduce((s, r) => s + r.score, 0) / roomReviews.length
            )
          : null;

      return {
        roomId: room.id,
        roomName: room.name,
        type: room.type,
        typeLabel: ROOM_TYPE_LABELS[room.type],
        basePrice: room.price,
        bookingsCount: rBookings.length,
        nightsSold,
        grossRevenue,
        maintenanceCost,
        estimatedOtaFees,
        netContribution,
        realizedAdr,
        revenueSharePct,
        avgSentiment,
        status: room.status,
      };
    })
    .sort((a, b) => b.grossRevenue - a.grossRevenue);

  // Stay length buckets
  const bucketDefs = [
    { label: '1 notte', test: (n: number) => n === 1 },
    { label: '2–3 notti', test: (n: number) => n >= 2 && n <= 3 },
    { label: '4–5 notti', test: (n: number) => n >= 4 && n <= 5 },
    { label: '6+ notti', test: (n: number) => n >= 6 },
  ];
  const stayLengthBuckets: StayLengthBucket[] = bucketDefs.map((def) => {
    const matched = activeBookings.filter((b) =>
      def.test(calculateBookingNights(b.checkIn, b.checkOut))
    );
    return {
      label: def.label,
      bookingsCount: matched.length,
      revenueEur: matched.reduce((s, b) => s + b.totalPrice, 0),
      sharePct:
        activeBookings.length > 0
          ? Math.round((matched.length / activeBookings.length) * 100)
          : 0,
    };
  });

  // Channel / Source Quality Mix from Reviews
  const sources = ['Booking.com', 'Airbnb', 'Diretta', 'Google'] as const;
  const channelMix: ChannelMixItem[] = sources
    .map((src): ChannelMixItem | null => {
      const list = relevantReviews.filter((r) => r.source === src);
      if (list.length === 0) return null;
      return {
        source: src,
        reviewsCount: list.length,
        avgRating: Number(
          (list.reduce((s, r) => s + r.rating, 0) / list.length).toFixed(1)
        ),
        avgSentiment: Math.round(
          list.reduce((s, r) => s + r.score, 0) / list.length
        ),
      };
    })
    .filter((item): item is ChannelMixItem => item !== null);

  return {
    year,
    periodLabel: periodMeta.label,
    avgOccupancyPct,
    prevAvgOccupancyPct,
    occupancyYoyDeltaPts: avgOccupancyPct - prevAvgOccupancyPct,
    weightedAdr,
    avgRevpar,
    prevAvgRevpar,
    revparYoyDeltaPct,
    totalGrossRevenue,
    totalOtaFees,
    totalMaintenanceCost,
    totalNetYield,
    trevpar,
    totalNightsSold,
    totalAvailableNights,
    alosNights,
    repeatGuestRatePct,
    avgSentimentScore,
    monthlySeries,
    roomProfitability,
    stayLengthBuckets,
    channelMix,
  };
};

export const exportAdvancedAnalyticsCsv = (summary: AdvancedAnalyticsSummary): void => {
  const headers = [
    'Mese',
    'Stagione',
    'Occupazione (%)',
    'Anno Precedente (%)',
    'Delta YoY (pt)',
    'ADR (EUR)',
    'RevPAR (EUR)',
    'Notti Vendute',
    'Ricavi Lordi (EUR)',
    'Commissioni OTA (EUR)',
    'Ricavi Netti (EUR)',
  ];
  const rows = summary.monthlySeries.map((m) => [
    m.fullMonth,
    m.seasonTag,
    m.occupancyRate,
    m.prevYearOccupancyRate,
    m.occupancyDeltaPts,
    m.adr,
    m.revpar,
    m.nightsSold,
    m.grossRevenue,
    m.otaFees,
    m.netRevenue,
  ]);
  const csv =
    '\uFEFF' + [headers, ...rows].map((r) => r.join(';')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `analitica-avanzata-${summary.year}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};
