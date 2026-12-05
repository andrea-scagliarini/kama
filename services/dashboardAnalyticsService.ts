import {
  CHANNEL_REVENUE_SHARES,
  MOCK_BOOKINGS,
  MONTHLY_METRICS_BY_YEAR,
  WEEKLY_BOOKINGS_DATA,
} from '../constants';
import { Booking, MonthlyMetrics, Room, WeeklyBookingMetric } from '../types';

export type DashboardYear = '2026' | '2025';
export type DashboardPeriodFilter = 'all' | 'h1' | 'h2' | 'peak';
export type DashboardRoomTypeFilter = 'all' | Room['type'];
export type DashboardDataMode = 'blended' | 'live-only';

export interface EnrichedMonthlyMetric extends MonthlyMetrics {
  remainingEstimatedRevenue: number;
  netRevenue: number;
  revpar: number;
  liveNightsCount: number;
  liveBookingsCount: number;
  liveDeltaRevenue: number;
}

export interface DailyLiveMetric {
  day: string;
  dateStr: string;
  occupiedRooms: number;
  availableRooms: number;
  occupancyRate: number;
  confirmedRevenue: number;
  pendingRevenue: number;
  totalRevenue: number;
}

export const AVG_OTA_COMMISSION_RATE = CHANNEL_REVENUE_SHARES.reduce(
  (acc, c) => acc + (c.sharePct / 100) * c.commissionRate,
  0
);

const pad2 = (n: number): string => String(n).padStart(2, '0');

const parseIsoDate = (dateStr: string): Date => {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

const getBookingNights = (checkIn: string, checkOut: string): number => {
  const s = parseIsoDate(checkIn).getTime();
  const e = parseIsoDate(checkOut).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return 1;
  return Math.max(1, Math.round((e - s) / (1000 * 60 * 60 * 24)));
};

interface MonthLiveBucket {
  nights: number;
  confirmedRevenue: number;
  pendingRevenue: number;
  bookingIds: Set<string>;
}

const aggregateBookingsByMonth = (
  bookings: Booking[],
  yearNum: number,
  allowedRoomIds: Set<string>
): MonthLiveBucket[] => {
  const buckets: MonthLiveBucket[] = Array.from({ length: 12 }, () => ({
    nights: 0,
    confirmedRevenue: 0,
    pendingRevenue: 0,
    bookingIds: new Set<string>(),
  }));

  bookings.forEach((booking) => {
    if (booking.status === 'cancelled') return;
    if (!allowedRoomIds.has(booking.roomId)) return;

    const totalNights = getBookingNights(booking.checkIn, booking.checkOut);
    const nightlyRate = booking.totalPrice / totalNights;
    const isPending = booking.status === 'pending';
    const start = parseIsoDate(booking.checkIn);

    for (let i = 0; i < totalNights; i++) {
      const current = new Date(
        start.getFullYear(),
        start.getMonth(),
        start.getDate() + i
      );
      if (current.getFullYear() !== yearNum) continue;
      const monthIdx = current.getMonth();
      const bucket = buckets[monthIdx];
      bucket.nights += 1;
      bucket.bookingIds.add(booking.id);
      if (isPending) {
        bucket.pendingRevenue += nightlyRate;
      } else {
        bucket.confirmedRevenue += nightlyRate;
      }
    }
  });

  return buckets;
};

export const computeRealtimeMonthlyMetrics = (params: {
  year: DashboardYear;
  periodFilter: DashboardPeriodFilter;
  roomTypeFilter: DashboardRoomTypeFilter;
  dataMode: DashboardDataMode;
  rooms: Room[];
  bookings: Booking[];
}): EnrichedMonthlyMetric[] => {
  const { year, periodFilter, roomTypeFilter, dataMode, rooms, bookings } = params;
  const yearNum = Number(year);
  const filteredRooms =
    roomTypeFilter === 'all'
      ? rooms
      : rooms.filter((r) => r.type === roomTypeFilter);
  const allowedRoomIds = new Set(filteredRooms.map((r) => r.id));
  const roomScale =
    rooms.length > 0 ? filteredRooms.length / rooms.length : 1;

  const liveBuckets = aggregateBookingsByMonth(bookings, yearNum, allowedRoomIds);
  const baselineBuckets = aggregateBookingsByMonth(
    MOCK_BOOKINGS,
    yearNum,
    allowedRoomIds
  );

  const baseYearData = MONTHLY_METRICS_BY_YEAR[year];
  const subset =
    periodFilter === 'h1'
      ? baseYearData.filter((m) => m.monthIndex <= 6)
      : periodFilter === 'h2'
        ? baseYearData.filter((m) => m.monthIndex >= 7)
        : periodFilter === 'peak'
          ? baseYearData.filter((m) => m.monthIndex >= 5 && m.monthIndex <= 9)
          : baseYearData;

  return subset.map((item) => {
    const idx = item.monthIndex - 1;
    const daysInMonth = new Date(yearNum, item.monthIndex, 0).getDate();
    const totalAvailableNights = Math.max(
      1,
      filteredRooms.length * daysInMonth
    );

    const live = liveBuckets[idx];
    const baseLive = baselineBuckets[idx];

    const deltaNights = live.nights - baseLive.nights;
    const deltaConfirmed = Math.round(
      live.confirmedRevenue - baseLive.confirmedRevenue
    );
    const deltaTotalRev = Math.round(
      live.confirmedRevenue +
        live.pendingRevenue -
        (baseLive.confirmedRevenue + baseLive.pendingRevenue)
    );

    let nightsSold: number;
    let confirmedRevenue: number;
    let estimatedRevenue: number;

    if (dataMode === 'live-only') {
      nightsSold = Math.min(totalAvailableNights, live.nights);
      confirmedRevenue = Math.max(0, Math.round(live.confirmedRevenue));
      estimatedRevenue = Math.max(
        confirmedRevenue,
        Math.round(live.confirmedRevenue + live.pendingRevenue)
      );
    } else {
      const scaledBaseNights = Math.round(item.nightsSold * roomScale);
      const scaledBaseConfirmed = Math.round(item.confirmedRevenue * roomScale);
      const scaledBaseEstimated = Math.round(item.estimatedRevenue * roomScale);

      nightsSold = Math.max(
        0,
        Math.min(totalAvailableNights, scaledBaseNights + deltaNights)
      );
      confirmedRevenue = Math.max(0, scaledBaseConfirmed + deltaConfirmed);
      estimatedRevenue = Math.max(
        confirmedRevenue,
        scaledBaseEstimated + deltaTotalRev
      );
    }

    const occupancyRate =
      totalAvailableNights > 0
        ? Math.min(100, Math.round((nightsSold / totalAvailableNights) * 100))
        : 0;
    const adr = nightsSold > 0 ? Math.round(estimatedRevenue / nightsSold) : 0;
    const revpar =
      totalAvailableNights > 0
        ? Math.round(estimatedRevenue / totalAvailableNights)
        : 0;
    const netRevenue = Math.round(
      estimatedRevenue * (1 - AVG_OTA_COMMISSION_RATE)
    );

    return {
      ...item,
      nightsSold,
      totalAvailableNights,
      occupancyRate,
      confirmedRevenue,
      estimatedRevenue,
      remainingEstimatedRevenue: Math.max(
        0,
        estimatedRevenue - confirmedRevenue
      ),
      adr,
      revpar,
      netRevenue,
      liveNightsCount: live.nights,
      liveBookingsCount: live.bookingIds.size,
      liveDeltaRevenue: deltaTotalRev,
    };
  });
};

export const computeDailyLiveSeries = (params: {
  year: number;
  monthIndex: number; // 0-indexed (11 = Dicembre)
  rooms: Room[];
  bookings: Booking[];
  roomTypeFilter: DashboardRoomTypeFilter;
}): DailyLiveMetric[] => {
  const { year, monthIndex, rooms, bookings, roomTypeFilter } = params;
  const filteredRooms =
    roomTypeFilter === 'all'
      ? rooms
      : rooms.filter((r) => r.type === roomTypeFilter);
  const allowedRoomIds = new Set(filteredRooms.map((r) => r.id));
  const activeBookings = bookings.filter(
    (b) => b.status !== 'cancelled' && allowedRoomIds.has(b.roomId)
  );

  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const totalRooms = Math.max(1, filteredRooms.length);

  return Array.from({ length: daysInMonth }, (_, i) => {
    const dayNum = i + 1;
    const dateStr = `${year}-${pad2(monthIndex + 1)}-${pad2(dayNum)}`;
    const occupiedSet = new Set<string>();
    let confirmedRev = 0;
    let pendingRev = 0;

    activeBookings.forEach((b) => {
      if (dateStr >= b.checkIn && dateStr < b.checkOut) {
        occupiedSet.add(b.roomId);
        const nights = getBookingNights(b.checkIn, b.checkOut);
        const nightly = b.totalPrice / nights;
        if (b.status === 'pending') {
          pendingRev += nightly;
        } else {
          confirmedRev += nightly;
        }
      }
    });

    const occupiedRooms = occupiedSet.size;
    const availableRooms = Math.max(0, filteredRooms.length - occupiedRooms);
    const occupancyRate =
      filteredRooms.length > 0
        ? Math.round((occupiedRooms / totalRooms) * 100)
        : 0;
    const confirmedRounded = Math.round(confirmedRev);
    const pendingRounded = Math.round(pendingRev);

    return {
      day: pad2(dayNum),
      dateStr,
      occupiedRooms,
      availableRooms,
      occupancyRate,
      confirmedRevenue: confirmedRounded,
      pendingRevenue: pendingRounded,
      totalRevenue: confirmedRounded + pendingRounded,
    };
  });
};

export const computeRealtimeWeeklyBookings = (
  bookings: Booking[]
): WeeklyBookingMetric[] => {
  const dayIndexToLabelIdx = [6, 0, 1, 2, 3, 4, 5]; // JS Sun=0..Sat=6 -> Mon=0..Sun=6
  const baseIds = new Set(MOCK_BOOKINGS.map((b) => b.id));
  const extraCounts = Array(7).fill(0);
  const extraRevenue = Array(7).fill(0);

  bookings.forEach((b) => {
    if (b.status === 'cancelled') return;
    if (!baseIds.has(b.id)) {
      const jsDay = parseIsoDate(b.checkIn).getDay();
      const idx = dayIndexToLabelIdx[jsDay];
      extraCounts[idx] += 1;
      extraRevenue[idx] += b.totalPrice;
    }
  });

  return WEEKLY_BOOKINGS_DATA.map((item, idx) => ({
    ...item,
    bookings: item.bookings + extraCounts[idx],
    revenue: item.revenue + extraRevenue[idx],
  }));
};
