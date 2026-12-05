import {
  Booking,
  Guest,
  GuestExportColumns,
  LoyaltyConfig,
  LoyaltyReward,
  LoyaltyTierId,
  LoyaltyTransaction,
} from '../types';
import { exportGuestDirectoryPdf } from './pdfReportService';

export interface LoyaltyTierMeta {
  id: LoyaltyTierId;
  label: string;
  accentColor: string;
  textColor: string;
  discountPct: number;
  minPoints: number;
  perkSummary: string;
}

export interface GuestLoyaltyProfile {
  guest: Guest;
  staysCount: number;
  totalSpend: number;
  earnedFromStays: number;
  manualBonusPoints: number;
  redeemedPoints: number;
  pointsBalance: number;
  lifetimePoints: number;
  tier: LoyaltyTierMeta;
  nextTier: LoyaltyTierMeta | null;
  pointsToNextTier: number;
  progressPct: number;
  promoCode: string;
}

export const DEFAULT_LOYALTY_CONFIG: LoyaltyConfig = {
  pointsPerEuro: 1,
  bonusPerStay: 60,
  bonusDirectBooking: 40,
  silverThreshold: 400,
  goldThreshold: 900,
  platinumThreshold: 1600,
  silverDiscountPct: 5,
  goldDiscountPct: 10,
  platinumDiscountPct: 15,
};

export const DEFAULT_LOYALTY_REWARDS: LoyaltyReward[] = [
  {
    id: 'rw-breakfast',
    title: 'Colazione Gourmet in Terrazza',
    description: 'Servizio colazione artigianale servito in camera o terrazza per 2 ospiti.',
    pointsCost: 150,
    category: 'experience',
  },
  {
    id: 'rw-late-checkout',
    title: 'Late Check-out ore 13:00',
    description: 'Posticipo della partenza fino alle 13:00 soggetto a disponibilità.',
    pointsCost: 250,
    category: 'upgrade',
  },
  {
    id: 'rw-wine',
    title: 'Degustazione Vini & Prodotti Tipici',
    description: 'Bottiglia locale di benvenuto e selezione gastronomica del territorio.',
    pointsCost: 400,
    category: 'experience',
  },
  {
    id: 'rw-suite-upgrade',
    title: 'Upgrade Gratuito in Suite',
    description: 'Passaggio alla Suite Vento del Sud per un soggiorno prenotato.',
    pointsCost: 650,
    category: 'upgrade',
  },
  {
    id: 'rw-free-night',
    title: '1 Notte Omaggio (Bassa/Media Stagione)',
    description: 'Pernottamento gratuito per 2 persone in camera doppia Alba Marina.',
    pointsCost: 1200,
    category: 'stay',
  },
];

export const INITIAL_LOYALTY_TRANSACTIONS: LoyaltyTransaction[] = [
  {
    id: 'lt-1',
    guestId: 'g4',
    type: 'bonus',
    points: 200,
    description: 'Bonus fedeltà ospite abituale (4° soggiorno diretto)',
    createdAt: '01 Dic 2026',
  },
  {
    id: 'lt-2',
    guestId: 'g1',
    type: 'redeem',
    points: -150,
    description: 'Riscatto: Colazione Gourmet in Terrazza',
    voucherCode: 'BB-COL481',
    createdAt: '03 Dic 2026',
  },
  {
    id: 'lt-3',
    guestId: 'g2',
    type: 'bonus',
    points: 100,
    description: 'Bonus recensione verificata 5 stelle',
    createdAt: '29 Nov 2026',
  },
];

export function getTierCatalog(config: LoyaltyConfig): LoyaltyTierMeta[] {
  return [
    {
      id: 'bronze',
      label: 'Bronze',
      accentColor: '#b45309',
      textColor: 'text-amber-800',
      discountPct: 0,
      minPoints: 0,
      perkSummary: 'Accesso tariffe dirette e benvenuto digitale',
    },
    {
      id: 'silver',
      label: 'Silver',
      accentColor: '#475569',
      textColor: 'text-slate-700',
      discountPct: config.silverDiscountPct,
      minPoints: config.silverThreshold,
      perkSummary: `${config.silverDiscountPct}% sconto diretto + check-in prioritario`,
    },
    {
      id: 'gold',
      label: 'Gold',
      accentColor: '#d97706',
      textColor: 'text-amber-700',
      discountPct: config.goldDiscountPct,
      minPoints: config.goldThreshold,
      perkSummary: `${config.goldDiscountPct}% sconto diretto + late check-out incluso`,
    },
    {
      id: 'platinum',
      label: 'Platinum',
      accentColor: '#4f46e5',
      textColor: 'text-indigo-700',
      discountPct: config.platinumDiscountPct,
      minPoints: config.platinumThreshold,
      perkSummary: `${config.platinumDiscountPct}% sconto diretto + upgrade prioritario`,
    },
  ];
}

export function computeGuestLoyaltyProfiles(
  guests: Guest[],
  bookings: Booking[],
  config: LoyaltyConfig,
  transactions: LoyaltyTransaction[]
): GuestLoyaltyProfile[] {
  const tiers = getTierCatalog(config);

  return guests.map((guest) => {
    const guestBookings = bookings.filter(
      (b) => b.guestId === guest.id && b.status !== 'cancelled'
    );
    const activeSpend = guestBookings.reduce((sum, b) => sum + b.totalPrice, 0);
    // Include baseline historical stays from guest.totalStays when exceeding active mock bookings
    const historicalExtraStays = Math.max(
      0,
      (guest.totalStays ?? guestBookings.length) - guestBookings.length
    );
    const historicalSpend = historicalExtraStays * 220;
    const totalSpend = activeSpend + historicalSpend;
    const staysCount = Math.max(guestBookings.length, guest.totalStays ?? 1);

    const earnedFromStays = Math.round(
      totalSpend * config.pointsPerEuro + staysCount * config.bonusPerStay
    );

    const guestTx = transactions.filter((t) => t.guestId === guest.id);
    const manualBonusPoints = guestTx
      .filter((t) => t.type !== 'redeem' && t.points > 0)
      .reduce((sum, t) => sum + t.points, 0);
    const redeemedPoints = guestTx
      .filter((t) => t.type === 'redeem' || t.points < 0)
      .reduce((sum, t) => sum + Math.abs(t.points), 0);

    const lifetimePoints = earnedFromStays + manualBonusPoints;
    const pointsBalance = Math.max(0, lifetimePoints - redeemedPoints);

    let tierIdx = 0;
    for (let i = tiers.length - 1; i >= 0; i--) {
      if (lifetimePoints >= tiers[i].minPoints) {
        tierIdx = i;
        break;
      }
    }

    const tier = tiers[tierIdx];
    const nextTier = tierIdx < tiers.length - 1 ? tiers[tierIdx + 1] : null;
    const pointsToNextTier = nextTier
      ? Math.max(0, nextTier.minPoints - lifetimePoints)
      : 0;
    const progressPct = nextTier
      ? Math.min(
          100,
          Math.round(
            ((lifetimePoints - tier.minPoints) /
              Math.max(1, nextTier.minPoints - tier.minPoints)) *
              100
          )
        )
      : 100;

    const cleanLast = guest.lastName
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6);
    const promoCode = `${cleanLast || 'OSPITE'}-${tier.label.toUpperCase()}`;

    return {
      guest,
      staysCount,
      totalSpend,
      earnedFromStays,
      manualBonusPoints,
      redeemedPoints,
      pointsBalance,
      lifetimePoints,
      tier,
      nextTier,
      pointsToNextTier,
      progressPct,
      promoCode,
    };
  });
}

export function exportGuestsCsv(
  profiles: GuestLoyaltyProfile[],
  columns: GuestExportColumns
): void {
  const headers: string[] = [];
  if (columns.identity) headers.push('ID', 'Nome', 'Cognome', 'Città');
  if (columns.contact) headers.push('Email', 'Telefono');
  if (columns.document) headers.push('Documento ID');
  if (columns.staysAndSpend) headers.push('Soggiorni Totali', 'Spesa Stimata (EUR)');
  if (columns.loyalty) {
    headers.push('Livello Fedeltà', 'Saldo Punti', 'Punti Totali Storici', 'Codice Promo');
  }
  if (columns.notes) headers.push('Note e Preferenze');

  const rows = profiles.map((p) => {
    const row: string[] = [];
    if (columns.identity) {
      row.push(p.guest.id, p.guest.firstName, p.guest.lastName, p.guest.city || 'Italia');
    }
    if (columns.contact) {
      row.push(p.guest.email, p.guest.phone);
    }
    if (columns.document) {
      row.push(p.guest.documentId || 'In attesa');
    }
    if (columns.staysAndSpend) {
      row.push(String(p.staysCount), p.totalSpend.toFixed(2));
    }
    if (columns.loyalty) {
      row.push(
        p.tier.label,
        String(p.pointsBalance),
        String(p.lifetimePoints),
        p.promoCode
      );
    }
    if (columns.notes) {
      row.push(p.guest.notes || '');
    }
    return row;
  });

  const csv =
    '\uFEFF' +
    [headers, ...rows]
      .map((line) =>
        line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(';')
      )
      .join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `esportazione-ospiti-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportGuestsJson(
  profiles: GuestLoyaltyProfile[],
  columns: GuestExportColumns
): void {
  const payload = profiles.map((p) => {
    const entry: Record<string, unknown> = {};
    if (columns.identity) {
      entry.id = p.guest.id;
      entry.firstName = p.guest.firstName;
      entry.lastName = p.guest.lastName;
      entry.city = p.guest.city || 'Italia';
    }
    if (columns.contact) {
      entry.email = p.guest.email;
      entry.phone = p.guest.phone;
    }
    if (columns.document) {
      entry.documentId = p.guest.documentId || null;
    }
    if (columns.staysAndSpend) {
      entry.staysCount = p.staysCount;
      entry.totalSpendEur = p.totalSpend;
    }
    if (columns.loyalty) {
      entry.loyalty = {
        tier: p.tier.label,
        pointsBalance: p.pointsBalance,
        lifetimePoints: p.lifetimePoints,
        directDiscountPct: p.tier.discountPct,
        promoCode: p.promoCode,
      };
    }
    if (columns.notes) {
      entry.notes = p.guest.notes || '';
    }
    return entry;
  });

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `esportazione-ospiti-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportGuestsPdfReport(
  profiles: GuestLoyaltyProfile[],
  columns: GuestExportColumns,
  scopeLabel: string
): void {
  const totalSpend = profiles.reduce((acc, p) => acc + p.totalSpend, 0);
  const totalPoints = profiles.reduce((acc, p) => acc + p.pointsBalance, 0);
  const vipCount = profiles.filter(
    (p) => p.tier.id === 'gold' || p.tier.id === 'platinum'
  ).length;

  exportGuestDirectoryPdf({
    scopeLabel,
    guestsCount: profiles.length,
    vipCount,
    totalPointsBalance: totalPoints,
    totalSpend,
    columns,
    rows: profiles.map((p) => ({
      fullName: `${p.guest.firstName} ${p.guest.lastName}`,
      city: p.guest.city || 'Italia',
      email: p.guest.email,
      phone: p.guest.phone,
      documentId: p.guest.documentId || 'In attesa',
      staysCount: p.staysCount,
      totalSpend: p.totalSpend,
      tierLabel: p.tier.label,
      pointsBalance: p.pointsBalance,
      promoCode: p.promoCode,
      notes: p.guest.notes || '-',
    })),
  });
}
